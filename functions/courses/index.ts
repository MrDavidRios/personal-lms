import { Hono } from "hono";
import { Pool } from "pg";
import { attachDatabasePool } from "@neon/functions";
import { resolveUser, isUuid, corsMiddleware } from "../utils";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq } from "drizzle-orm";
import type { Course, EnrollmentRole, PublicCourse } from '../../src/db/schema'
import { courses, enrollments } from '../../src/db/schema'


const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
attachDatabasePool(pool);
const db = drizzle({ client: pool });
const app = new Hono();
app.use("*", corsMiddleware());

type AuthorizedCourse = Course & { role: "teacher" | "student" };

function toPublic(row: Course): PublicCourse {
    return { id: row.id, title: row.title, description: row.description };
}

// Load a course and confirm the user is enrolled in it, in one query.
// Returns null if the course doesn't exist or the user isn't enrolled.
// A person can hold both roles (e.g. a teacher who was also added as a
// student), so the teacher role wins explicitly instead of taking rows[0].
async function loadCourseForUser(
    userInternalId: bigint,
    id: string,
): Promise<AuthorizedCourse | null> {
    const { rows } = await pool.query<AuthorizedCourse>(
        `SELECT c.internal_id, c.id, c.title, c.description, e.role
		   FROM courses c
		   JOIN enrollments e ON e.course_internal_id = c.internal_id
		  WHERE c.id = $1
		    AND e.user_internal_id = $2
		    AND e.state = 'active'
		  ORDER BY (e.role = 'teacher') DESC
		  LIMIT 1`,
        [id, userInternalId],
    );
    return rows[0] ?? null;
}

// List courses the user is enrolled in
app.get("/courses", async (c) => {
    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    // A user holding both roles in a course is reported as its teacher.
    const { rows } = await pool.query<PublicCourse & { role: "teacher" | "student" }>(
        `SELECT c.id, c.title, c.description,
		        CASE WHEN bool_or(e.role = 'teacher') THEN 'teacher' ELSE 'student' END AS role
		   FROM courses c
		   JOIN enrollments e ON e.course_internal_id = c.internal_id
		  WHERE e.user_internal_id = $1 AND e.state = 'active'
		  GROUP BY c.internal_id
		  ORDER BY c.title ASC`,
        [userInternalId],
    );
    return c.json({ courses: rows });
});

// Create a course; creator becomes teacher, atomically
app.post("/courses", async (c) => {
    const body = await c.req.json().catch(() => null);

    const userInternalId = await resolveUser(db, body?.username);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const title = typeof body?.title === "string" ? body.title.trim() : "";
    if (!title) return c.json({ error: "bad title" }, 400);

    let description: string | null = null;
    if (body?.description !== undefined && body?.description !== null) {
        if (typeof body.description !== "string") {
            return c.json({ error: "bad description" }, 400);
        }
        description = body.description;
    }

    const created = await db.transaction(async (tx) => {
        const [course] = await tx
            .insert(courses)
            .values({ title, description })
            .returning(); // must return ALL columns, including internalId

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
        { id: created.id, title: created.title, description: created.description },
        201,
    );
});


// Get one course
app.get("/courses/:id", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, id);
    if (!course) return c.json({ error: "not found" }, 404);

    return c.json({ ...toPublic(course), role: course.role });
});

// Edit a course (teacher only). Partial update: send only fields to change.
app.patch("/courses/:id", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const body = await c.req.json().catch(() => null);

    const userInternalId = await resolveUser(db, body?.username);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, id);
    if (!course) return c.json({ error: "not found" }, 404);
    if (course.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    const sets: string[] = [];
    const values: unknown[] = [];

    if (body?.title !== undefined) {
        const title = typeof body.title === "string" ? body.title.trim() : "";
        if (!title) return c.json({ error: "bad title" }, 400);
        sets.push(`title = $${values.length + 1}`);
        values.push(title);
    }

    // `description: null` clears it; omitting it leaves it unchanged.
    if ("description" in (body ?? {})) {
        if (body.description !== null && typeof body.description !== "string") {
            return c.json({ error: "bad description" }, 400);
        }
        sets.push(`description = $${values.length + 1}`);
        values.push(body.description);
    }

    if (!sets.length) return c.json({ error: "no fields to update" }, 400);

    values.push(id);
    const { rows } = await pool.query<Course>(
        `UPDATE courses SET ${sets.join(", ")} WHERE id = $${values.length}
		 RETURNING internal_id, id, title, description`,
        values,
    );
    return c.json(toPublic(rows[0]));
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

// Enroll a user as an active student, unless they are already in the course.
// Never adds a second enrollment: a teacher re-added as a student would make
// their role depend on row order (the unique key is per role, so both rows are
// valid). Returns the role they ended up with.
type Enrolled = { created: boolean; role: EnrollmentRole };

async function enrollStudent(
    courseInternalId: bigint,
    userInternalId: bigint,
): Promise<Enrolled> {
    const existing = await db
        .select({ role: enrollments.role })
        .from(enrollments)
        .where(and(
            eq(enrollments.courseInternalId, courseInternalId),
            eq(enrollments.userInternalId, userInternalId),
            eq(enrollments.state, "active"),
        ));

    if (existing.length > 0) {
        const role = existing.some((e) => e.role === "teacher") ? "teacher" : "student";
        return { created: false, role };
    }

    const inserted = await db
        .insert(enrollments)
        .values({ userInternalId, courseInternalId, role: "student", state: "active" })
        .onConflictDoNothing()
        .returning({ id: enrollments.id });

    return { created: inserted.length > 0, role: "student" };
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

    const { rows } = await pool.query<{ id: string; title: string; teachers: string[]; enrolled: boolean }>(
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

    const body = await c.req.json().catch(() => null);

    const userInternalId = await resolveUser(db, body?.username);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const courseInternalId = await findCourseInternalId(id);
    if (!courseInternalId) return c.json({ error: "not found" }, 404);

    const result = await enrollStudent(courseInternalId, userInternalId);
    return c.json({ id, joined: result.created, role: result.role }, result.created ? 201 : 200);
});

// Teacher enrolls a student by username. `username` is the acting teacher.
app.post("/courses/:id/students", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const body = await c.req.json().catch(() => null);

    const userInternalId = await resolveUser(db, body?.username);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, id);
    if (!course) return c.json({ error: "not found" }, 404);
    if (course.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    const studentInternalId = await resolveUser(db, body?.studentUsername);
    if (!studentInternalId) return c.json({ error: "unknown student" }, 404);

    const courseInternalId = await findCourseInternalId(id);
    if (!courseInternalId) return c.json({ error: "not found" }, 404);

    const result = await enrollStudent(courseInternalId, studentInternalId);
    return c.json({ id, enrolled: result.created, role: result.role }, result.created ? 201 : 200);
});

app.onError((err, c) => {
    console.error("courses function failed", err);
    return c.json({ error: "internal error" }, 500);
});

export default app;
