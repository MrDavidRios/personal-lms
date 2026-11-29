import { Hono } from "hono";
import { Pool } from "pg";
import { attachDatabasePool } from "@neon/functions";
import { resolveUser, isUuid } from "../utils";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Course, PublicCourse } from '../../src/db/schema'
import { courses, enrollments } from '../../src/db/schema'


const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
attachDatabasePool(pool);
const db = drizzle({ client: pool });
const app = new Hono();

type AuthorizedCourse = Course & { role: "teacher" | "student" };

function toPublic(row: Course): PublicCourse {
    return { id: row.id, title: row.title, description: row.description };
}

// Load a course and confirm the user is enrolled in it, in one query.
// Returns null if the course doesn't exist or the user isn't enrolled.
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
		    AND e.state = 'active'`,
        [id, userInternalId],
    );
    return rows[0] ?? null;
}

// List courses the user is enrolled in
app.get("/courses", async (c) => {
    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const { rows } = await pool.query<PublicCourse>(
        `SELECT c.id, c.title, c.description
		   FROM courses c
		   JOIN enrollments e ON e.course_internal_id = c.internal_id
		  WHERE e.user_internal_id = $1 AND e.state = 'active'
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

    return c.json(toPublic(course));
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
		 RETURNING internal_id, id, title, descrip  tion`,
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

app.onError((err, c) => {
    console.error("courses function failed", err);
    return c.json({ error: "internal error" }, 500);
});

export default app;
