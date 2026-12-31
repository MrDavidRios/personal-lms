import { Hono } from "hono";
import { z } from "zod";
import { Pool } from "pg";
import { attachDatabasePool } from "@neon/functions";
import { resolveUser, isUuid, corsMiddleware, asRecord } from "../utils";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { Course, Topic } from "../../src/db/schema";
import { assignmentReadingLinks, assignments, courses, enrollments, topics } from "../../src/db/schema";
import { scheduleCourseRemindersForStudent } from "../scheduling";
import { parseImportManifest } from "./import-manifest";
import { orderedRoles } from "./roles";
import type { CourseDetailsDto, CourseDto, CoursePreviewDto, Role, TopicDto } from "@shared/model";


const pool = new Pool({ connectionString: process.env["DATABASE_URL"], max: 5 });
attachDatabasePool(pool);
const db = drizzle({ client: pool });
const app = new Hono();
app.use("*", corsMiddleware());

type AuthorizedCourse = Course & { role: Role; roles: Role[] };

const titleSchema = z.string().trim().min(1);
const positionSchema = z.number().int().min(0);

function badField(value: unknown, schema: z.ZodType<string>): string | null {
    const parsed = schema.safeParse(value);
    return parsed.success ? parsed.data : null;
}

function toPublic(
    row: Pick<Course, "id" | "title" | "description" | "sourceUrl" | "thumbnailUrl">,
): CourseDetailsDto {
    return {
        id: row.id,
        title: row.title,
        description: row.description,
        sourceUrl: row.sourceUrl,
        thumbnailUrl: row.thumbnailUrl,
    };
}

// Load a course and confirm the user is enrolled in it, in one query.
// Returns null if the course doesn't exist or the user isn't enrolled.
// A person can hold both roles (a teacher who also joined as a student), so the
// rows are aggregated and the teacher role stays the one authorization uses.
async function loadCourseForUser(
    userInternalId: bigint,
    id: string,
): Promise<AuthorizedCourse | null> {
    const { rows } = await pool.query<Course & { roles: Role[] }>(
        // pg returns snake_case here; alias internal_id so callers get internalId.
        `SELECT c.internal_id AS "internalId", c.id, c.title, c.description, c.source_url AS "sourceUrl",
		        c.thumbnail_url AS "thumbnailUrl",
		        array_agg(e.role ORDER BY (e.role = 'teacher') DESC) AS roles
		   FROM courses c
		   JOIN enrollments e ON e.course_internal_id = c.internal_id
		  WHERE c.id = $1
		    AND e.user_internal_id = $2
		    AND e.state = 'active'
		  GROUP BY c.internal_id`,
        [id, userInternalId],
    );
    const row = rows[0];
    if (!row) return null;
    const roles = orderedRoles(row.roles);
    return { ...row, roles, role: roles.includes("teacher") ? "teacher" : "student" };
}

// The roles a user holds in one course, teacher first.
async function rolesForUser(courseInternalId: bigint, userInternalId: bigint): Promise<Role[]> {
    const rows = await db
        .select({ role: enrollments.role })
        .from(enrollments)
        .where(and(
            eq(enrollments.courseInternalId, courseInternalId),
            eq(enrollments.userInternalId, userInternalId),
            eq(enrollments.state, "active"),
        ));
    return orderedRoles(rows.map((row) => row.role));
}

// List courses the user is enrolled in
app.get("/courses", async (c) => {
    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    // A user can hold both roles in a course; the teacher role comes first.
    const { rows } = await pool.query<CourseDto>(
        `SELECT c.id, c.title, c.description, c.source_url AS "sourceUrl",
		        c.thumbnail_url AS "thumbnailUrl",
		        array_agg(e.role ORDER BY (e.role = 'teacher') DESC) AS roles
		   FROM courses c
		   JOIN enrollments e ON e.course_internal_id = c.internal_id
		  WHERE e.user_internal_id = $1 AND e.state = 'active'
		  GROUP BY c.internal_id
		  ORDER BY c.title ASC`,
        [userInternalId],
    );
    return c.json({ courses: rows.map((row) => ({ ...row, roles: orderedRoles(row.roles) })) });
});

// Create a course; creator becomes teacher, atomically
app.post("/courses", async (c) => {
    const body = asRecord(await c.req.json().catch(() => null));

    const userInternalId = await resolveUser(db, body["username"]);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const title = badField(body["title"], titleSchema);
    if (title === null) return c.json({ error: "bad title" }, 400);

    let description: string | null = null;
    if (body["description"] !== undefined && body["description"] !== null) {
        const parsedDescription = z.string().safeParse(body["description"]);
        if (!parsedDescription.success) {
            return c.json({ error: "bad description" }, 400);
        }
        description = parsedDescription.data;
    }

    const created = await db.transaction(async (tx) => {
        const [course] = await tx
            .insert(courses)
            .values({ title, description })
            .returning(); // must return ALL columns, including internalId
        if (!course) throw new Error("course insert returned no row");

        await tx
            .insert(enrollments)
            .values({
                userInternalId,                  // bigint, from resolveUser
                courseInternalId: course.internalId, // <-- NOT course.id, NOT course.internal_id
                role: "teacher",
                state: "active",
            })
            .onConflictDoNothing();

        return course;
    });

    return c.json(
        toPublic(created),
        201,
    );
});

// Import a whole course from an MIT OpenCourseWare ZIP manifest. The browser
// has already parsed the ZIP (the import is too big to fetch server-side), so
// this stores the prepared outline in one transaction: course, topics, ordered
// assignments, and a dual teacher+student enrollment for the importer.
app.post("/courses/import", async (c) => {
    const body = asRecord(await c.req.json().catch(() => null));

    const userInternalId = await resolveUser(db, body["username"]);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const parsed = parseImportManifest(body["manifest"]);
    if ("error" in parsed) return c.json({ error: parsed.error }, 400);

    const created = await db.transaction(async (tx) => {
        const [course] = await tx
            .insert(courses)
            .values({
                title: parsed.title,
                description: parsed.description,
                sourceUrl: parsed.sourceUrl,
                thumbnailUrl: parsed.thumbnailUrl,
            })
            .returning();
        if (!course) throw new Error("course insert returned no row");

        // Topics and assignments keep the manifest order in `position`.
        const topicInternalIds: bigint[] = [];
        if (parsed.topics.length) {
            const rows = await tx
                .insert(topics)
                .values(parsed.topics.map((topic, index) => ({
                    courseInternalId: course.internalId,
                    title: topic.title,
                    position: index,
                })))
                .returning({ internalId: topics.internalId, position: topics.position });
            const byPosition = new Map(rows.map((row) => [row.position, row.internalId]));
            for (let index = 0; index < parsed.topics.length; index++) {
                const topicInternalId = byPosition.get(index);
                if (topicInternalId === undefined) throw new Error("topic position missing");
                topicInternalIds.push(topicInternalId);
            }
        }

        const assignmentOffset = parsed.assignments.length;
        if (parsed.assignments.length || parsed.readings.length) {
            const rows = await tx
                .insert(assignments)
                .values([
                    ...parsed.assignments.map((assignment, index) => ({
                        courseInternalId: course.internalId,
                        topicInternalId: assignment.topicIndex === null
                            ? null
                            : topicInternalIds[assignment.topicIndex],
                        title: assignment.title,
                        description: assignment.description,
                        resources: assignment.resources,
                        kind: assignment.kind,
                        position: index,
                        // Imported items have no dates, so there is nothing to remind about.
                        remindBefore: [],
                    })),
                    ...parsed.readings.map((reading, index) => ({
                        courseInternalId: course.internalId,
                        topicInternalId: null,
                        title: reading.title,
                        description: reading.description,
                        resources: reading.resources,
                        kind: "reading" as const,
                        position: assignmentOffset + index,
                        remindBefore: [],
                    })),
                ])
                .returning({ internalId: assignments.internalId, position: assignments.position });

            const byPosition = new Map(rows.map((row) => [row.position, row.internalId]));
            const links = parsed.assignments.flatMap((assignment, index) => {
                const assignmentInternalId = byPosition.get(index);
                if (assignmentInternalId === undefined) throw new Error("assignment position missing");
                return assignment.readingIndexes.map((readingIndex) => {
                    const readingInternalId = byPosition.get(assignmentOffset + readingIndex);
                    if (readingInternalId === undefined) throw new Error("reading position missing");
                    return { assignmentInternalId, readingInternalId };
                });
            });
            if (links.length) {
                await tx
                    .insert(assignmentReadingLinks)
                    .values(links)
                    .onConflictDoNothing();
            }
        }

        await tx
            .insert(enrollments)
            .values([
                { userInternalId, courseInternalId: course.internalId, role: "teacher", state: "active" },
                { userInternalId, courseInternalId: course.internalId, role: "student", state: "active" },
            ])
            .onConflictDoNothing();

        return course;
    });

    return c.json(toPublic(created), 201);
});


// Get one course
app.get("/courses/:id", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, id);
    if (!course) return c.json({ error: "not found" }, 404);

    return c.json({ ...toPublic(course), roles: course.roles });
});

// Edit a course (teacher only). Partial update: send only fields to change.
app.patch("/courses/:id", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const body = asRecord(await c.req.json().catch(() => null));

    const userInternalId = await resolveUser(db, body["username"]);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, id);
    if (!course) return c.json({ error: "not found" }, 404);
    if (course.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    const sets: string[] = [];
    const values: unknown[] = [];

    const rawTitle = body["title"];
    if (rawTitle !== undefined) {
        const title = badField(rawTitle, titleSchema);
        if (title === null) return c.json({ error: "bad title" }, 400);
        sets.push(`title = $${values.length + 1}`);
        values.push(title);
    }

    // `description: null` clears it; omitting it leaves it unchanged.
    if ("description" in body) {
        const rawDescription = body["description"];
        if (rawDescription !== null && typeof rawDescription !== "string") {
            return c.json({ error: "bad description" }, 400);
        }
        sets.push(`description = $${values.length + 1}`);
        values.push(rawDescription);
    }

    // `thumbnailUrl: null` clears it; omitting it leaves it unchanged.
    if ("thumbnailUrl" in body) {
        const rawThumbnailUrl = body["thumbnailUrl"];
        if (rawThumbnailUrl !== null && typeof rawThumbnailUrl !== "string") {
            return c.json({ error: "bad thumbnailUrl" }, 400);
        }
        const thumbnailUrl = typeof rawThumbnailUrl === "string" ? rawThumbnailUrl.trim() : null;
        if (thumbnailUrl !== null) {
            try {
                const url = new URL(thumbnailUrl);
                if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
            } catch {
                return c.json({ error: "bad thumbnailUrl" }, 400);
            }
            if (thumbnailUrl.length > 2000) return c.json({ error: "bad thumbnailUrl" }, 400);
        }
        sets.push(`thumbnail_url = $${values.length + 1}`);
        values.push(thumbnailUrl || null);
    }

    if (!sets.length) return c.json({ error: "no fields to update" }, 400);

    values.push(id);
    const { rows } = await pool.query<Course>(
        `UPDATE courses SET ${sets.join(", ")} WHERE id = $${values.length}
		 RETURNING internal_id AS "internalId", id, title, description, source_url AS "sourceUrl",
		           thumbnail_url AS "thumbnailUrl"`,
        values,
    );
    const row = rows[0];
    if (!row) return c.json({ error: "not found" }, 404);
    return c.json(toPublic(row));
});

// Remove a course (teacher only). Cascades to enrollments,
// assignments, progress, and reminders per your schema.
app.delete("/courses/:id", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, id);
    if (!course) return c.json({ error: "not found" }, 404);
    if (course.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    await pool.query(`DELETE FROM courses WHERE id = $1`, [id]);
    return c.body(null, 204);
});

// Give a user the student role. A teacher can hold both roles, so an existing
// enrollment no longer blocks the insert: the unique key is per role, and the
// student row is what earns reminders. Returns every role they now hold.
type Enrolled = { created: boolean; roles: Role[] };

async function enrollStudent(
    courseInternalId: bigint,
    userInternalId: bigint,
): Promise<Enrolled> {
    const created = await db.transaction(async (tx) => {
        const inserted = await tx
            .insert(enrollments)
            .values({ userInternalId, courseInternalId, role: "student", state: "active" })
            .onConflictDoNothing()
            .returning({ id: enrollments.id });

        if (inserted.length > 0) {
            await scheduleCourseRemindersForStudent(tx, courseInternalId, userInternalId, new Date());
        }

        return inserted.length > 0;
    });

    return { created, roles: await rolesForUser(courseInternalId, userInternalId) };
}

async function findCourseInternalId(id: string): Promise<bigint | null> {
    const [row] = await db
        .select({ internalId: courses.internalId })
        .from(courses)
        .where(eq(courses.id, id));
    return row?.internalId ?? null;
}

// What a join link shows before joining: title and teachers only.
// Open to any known user; the course id in the link is the only key needed.
app.get("/courses/:id/preview", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const { rows } = await pool.query<CoursePreviewDto>(
        `SELECT c.id, c.title,
		        COALESCE(array_agg(u.username ORDER BY u.username)
		                 FILTER (WHERE e.role = 'teacher' AND e.state = 'active'), '{}') AS teachers,
		        COALESCE(bool_or(e.user_internal_id = $2 AND e.state = 'active'), false) AS enrolled
		   FROM courses c
		   LEFT JOIN enrollments e ON e.course_internal_id = c.internal_id
		   LEFT JOIN users u ON u.internal_id = e.user_internal_id
		  WHERE c.id = $1
		  GROUP BY c.internal_id`,
        [id, userInternalId],
    );
    if (!rows[0]) return c.json({ error: "not found" }, 404);
    return c.json(rows[0]);
});

// Join a course as a student, via its link.
app.post("/courses/:id/join", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const body = asRecord(await c.req.json().catch(() => null));

    const userInternalId = await resolveUser(db, body["username"]);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const courseInternalId = await findCourseInternalId(id);
    if (!courseInternalId) return c.json({ error: "not found" }, 404);

    const result = await enrollStudent(courseInternalId, userInternalId);
    return c.json({ id, joined: result.created, roles: result.roles }, result.created ? 201 : 200);
});

// Teacher enrolls a student by username. `username` is the acting teacher.
app.post("/courses/:id/students", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const body = asRecord(await c.req.json().catch(() => null));

    const userInternalId = await resolveUser(db, body["username"]);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, id);
    if (!course) return c.json({ error: "not found" }, 404);
    if (course.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    const studentInternalId = await resolveUser(db, body["studentUsername"]);
    if (!studentInternalId) return c.json({ error: "unknown student" }, 404);

    const courseInternalId = await findCourseInternalId(id);
    if (!courseInternalId) return c.json({ error: "not found" }, 404);

    const result = await enrollStudent(courseInternalId, studentInternalId);
    return c.json({ id, enrolled: result.created, roles: result.roles }, result.created ? 201 : 200);
});

function toTopicPublic(row: Topic): TopicDto {
    return { id: row.id, title: row.title, position: row.position };
}

async function topicTitleTaken(
    courseInternalId: bigint,
    title: string,
    exceptTopicId?: string,
): Promise<boolean> {
    const [row] = await db
        .select({ id: topics.id })
        .from(topics)
        .where(and(
            eq(topics.courseInternalId, courseInternalId),
            eq(sql`lower(${topics.title})`, title.toLowerCase()),
            exceptTopicId ? ne(topics.id, exceptTopicId) : undefined,
        ))
        .limit(1);
    return Boolean(row);
}

// Any active member can read the course outline.
app.get("/courses/:courseId/topics", async (c) => {
    const courseId = c.req.param("courseId");
    if (!isUuid(courseId)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, courseId);
    if (!course) return c.json({ error: "not found" }, 404);

    const rows = await db
        .select()
        .from(topics)
        .where(eq(topics.courseInternalId, course.internalId))
        .orderBy(asc(topics.position), asc(topics.title));
    return c.json({ topics: rows.map(toTopicPublic) });
});

// Create a topic (teacher only). New topics append after the current last one.
app.post("/courses/:courseId/topics", async (c) => {
    const courseId = c.req.param("courseId");
    if (!isUuid(courseId)) return c.json({ error: "bad id" }, 400);

    const body = asRecord(await c.req.json().catch(() => null));

    const userInternalId = await resolveUser(db, body["username"]);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, courseId);
    if (!course) return c.json({ error: "not found" }, 404);
    if (course.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    const title = badField(body["title"], titleSchema);
    if (title === null) return c.json({ error: "bad title" }, 400);
    if (await topicTitleTaken(course.internalId, title)) {
        return c.json({ error: "a topic with that name already exists" }, 409);
    }

    let position: number;
    const rawPosition = body["position"];
    if (rawPosition === undefined) {
        const [last] = await db
            .select({ position: topics.position })
            .from(topics)
            .where(eq(topics.courseInternalId, course.internalId))
            .orderBy(desc(topics.position))
            .limit(1);
        position = (last?.position ?? -1) + 1;
    } else {
        const parsedPosition = positionSchema.safeParse(rawPosition);
        if (!parsedPosition.success) {
            return c.json({ error: "bad position" }, 400);
        }
        position = parsedPosition.data;
    }

    const [created] = await db
        .insert(topics)
        .values({ courseInternalId: course.internalId, title, position })
        .returning();
    if (!created) throw new Error("topic insert returned no row");
    return c.json(toTopicPublic(created), 201);
});

// Rename or reposition a topic (teacher only).
app.patch("/courses/:courseId/topics/:topicId", async (c) => {
    const courseId = c.req.param("courseId");
    const topicId = c.req.param("topicId");
    if (!isUuid(courseId) || !isUuid(topicId)) return c.json({ error: "bad id" }, 400);

    const body = asRecord(await c.req.json().catch(() => null));

    const userInternalId = await resolveUser(db, body["username"]);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, courseId);
    if (!course) return c.json({ error: "not found" }, 404);
    if (course.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    const [existing] = await db
        .select()
        .from(topics)
        .where(and(eq(topics.id, topicId), eq(topics.courseInternalId, course.internalId)));
    if (!existing) return c.json({ error: "not found" }, 404);

    const fields: Partial<Pick<Topic, "title" | "position">> = {};
    const rawTitle = body["title"];
    if (rawTitle !== undefined) {
        const title = badField(rawTitle, titleSchema);
        if (title === null) return c.json({ error: "bad title" }, 400);
        if (await topicTitleTaken(course.internalId, title, topicId)) {
            return c.json({ error: "a topic with that name already exists" }, 409);
        }
        fields.title = title;
    }
    const rawPosition = body["position"];
    if (rawPosition !== undefined) {
        const parsedPosition = positionSchema.safeParse(rawPosition);
        if (!parsedPosition.success) {
            return c.json({ error: "bad position" }, 400);
        }
        fields.position = parsedPosition.data;
    }
    if (!Object.keys(fields).length) return c.json({ error: "no fields to update" }, 400);

    const [updated] = await db
        .update(topics)
        .set(fields)
        .where(and(eq(topics.id, topicId), eq(topics.courseInternalId, course.internalId)))
        .returning();
    if (!updated) return c.json({ error: "not found" }, 404);
    return c.json(toTopicPublic(updated));
});

// Delete a topic (teacher only). Its assignments become uncategorized.
app.delete("/courses/:courseId/topics/:topicId", async (c) => {
    const courseId = c.req.param("courseId");
    const topicId = c.req.param("topicId");
    if (!isUuid(courseId) || !isUuid(topicId)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, courseId);
    if (!course) return c.json({ error: "not found" }, 404);
    if (course.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    const deleted = await db
        .delete(topics)
        .where(and(eq(topics.id, topicId), eq(topics.courseInternalId, course.internalId)))
        .returning({ id: topics.id });
    if (!deleted.length) return c.json({ error: "not found" }, 404);
    return c.body(null, 204);
});

app.onError((err, c) => {
    console.error("courses function failed", err);
    return c.json({ error: "internal error" }, 500);
});

export default app;
