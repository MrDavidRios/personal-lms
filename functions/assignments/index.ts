import { Hono } from "hono";
import { Pool } from "pg";
import { attachDatabasePool } from "@neon/functions";
import { and, asc, eq, gt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { resolveUser, isUuid, corsMiddleware } from "../utils";
import type { Tx } from "../../src";
import type { Assignment } from "../../src/db/schema";
import { assignments, courses, enrollments, reminders } from "../../src/db/schema";
import type { AssignmentDto, Role } from "@shared/model";
import { computeFireTimes, optionsEqual, validateOptions } from "@shared/reminders";
import { parseFields, reminderOptions, REMINDER_KEYS } from "./parse-fields";

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
attachDatabasePool(pool);
const db = drizzle({ client: pool });
const app = new Hono();
app.use("*", corsMiddleware());

function toPublic(row: Assignment): AssignmentDto {
    return {
        id: row.id,
        title: row.title,
        description: row.description,
        link: row.link,
        kind: row.kind,
        startDate: row.startDate?.toISOString() ?? null,
        dueDate: row.dueDate?.toISOString() ?? null,
        remindAtStart: row.remindAtStart,
        remindBefore: row.remindBefore,
    };
}

// A user can hold both roles in a course; the teacher role wins.
function strongestRole<T extends { role: Role }>(rows: T[]): T | null {
    return rows.find((r) => r.role === "teacher") ?? rows[0] ?? null;
}

async function loadCourseForUser(userInternalId: bigint, courseId: string) {
    const rows = await db
        .select({ internalId: courses.internalId, role: enrollments.role })
        .from(courses)
        .innerJoin(enrollments, eq(enrollments.courseInternalId, courses.internalId))
        .where(and(
            eq(courses.id, courseId),
            eq(enrollments.userInternalId, userInternalId),
            eq(enrollments.state, "active"),
        ));
    return strongestRole(rows);
}

async function loadAssignmentForUser(userInternalId: bigint, id: string) {
    const rows = await db
        .select({ assignment: assignments, role: enrollments.role })
        .from(assignments)
        .innerJoin(enrollments, eq(enrollments.courseInternalId, assignments.courseInternalId))
        .where(and(
            eq(assignments.id, id),
            eq(enrollments.userInternalId, userInternalId),
            eq(enrollments.state, "active"),
        ));
    return strongestRole(rows);
}

// Cancel upcoming pending reminders and schedule fresh ones for every active
// student. Reminders already due (awaiting the next sweep or a retry) are kept.
async function replaceReminders(tx: Tx, assignment: Assignment, now: Date): Promise<void> {
    await tx
        .update(reminders)
        .set({ status: "cancelled" })
        .where(and(
            eq(reminders.assignmentInternalId, assignment.internalId),
            eq(reminders.status, "pending"),
            gt(reminders.fireAt, now),
        ));

    const fireTimes = computeFireTimes(assignment, now);
    if (!fireTimes.length) return;

    const students = await tx
        .select({ userInternalId: enrollments.userInternalId })
        .from(enrollments)
        .where(and(
            eq(enrollments.courseInternalId, assignment.courseInternalId),
            eq(enrollments.role, "student"),
            eq(enrollments.state, "active"),
        ));
    if (!students.length) return;

    await tx.insert(reminders).values(
        students.flatMap((s) =>
            fireTimes.map((fireAt) => ({
                userInternalId: s.userInternalId,
                assignmentInternalId: assignment.internalId,
                fireAt,
            })),
        ),
    );
}

// List assignments in a course
app.get("/courses/:courseId/assignments", async (c) => {
    const courseId = c.req.param("courseId");
    if (!isUuid(courseId)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, courseId);
    if (!course) return c.json({ error: "not found" }, 404);

    const rows = await db
        .select()
        .from(assignments)
        .where(eq(assignments.courseInternalId, course.internalId))
        .orderBy(asc(assignments.dueDate), asc(assignments.title));
    return c.json({ assignments: rows.map(toPublic) });
});

// Create an assignment (teacher only) and schedule student reminders, atomically
app.post("/courses/:courseId/assignments", async (c) => {
    const courseId = c.req.param("courseId");
    if (!isUuid(courseId)) return c.json({ error: "bad id" }, 400);

    const body = await c.req.json().catch(() => null);

    const userInternalId = await resolveUser(db, body?.username);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, courseId);
    if (!course) return c.json({ error: "not found" }, 404);
    if (course.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    const parsed = parseFields(body);
    if ("error" in parsed) return c.json({ error: parsed.error }, 400);
    const { fields } = parsed;
    if (!fields.title) return c.json({ error: "bad title" }, 400);
    if (!fields.kind) return c.json({ error: "bad kind" }, 400);

    // Default: remind 24h before the due date, if there is one.
    const options = reminderOptions(fields);
    if (fields.remindBefore === undefined && options.dueDate) options.remindBefore = ["24h"];

    const invalid = validateOptions(options);
    if (invalid) return c.json({ error: invalid }, 400);

    const created = await db.transaction(async (tx) => {
        const [assignment] = await tx
            .insert(assignments)
            .values({
                ...fields,
                title: fields.title!,
                kind: fields.kind!,
                courseInternalId: course.internalId,
                remindAtStart: options.remindAtStart,
                remindBefore: options.remindBefore,
            })
            .returning();
        await replaceReminders(tx, assignment, new Date());
        return assignment;
    });

    return c.json(toPublic(created), 201);
});

// Get one assignment
app.get("/assignments/:id", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const found = await loadAssignmentForUser(userInternalId, id);
    if (!found) return c.json({ error: "not found" }, 404);

    return c.json(toPublic(found.assignment));
});

// Edit an assignment (teacher only). Partial update; reminders are rescheduled
// only when a date or reminder option changes.
app.patch("/assignments/:id", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const body = await c.req.json().catch(() => null);

    const userInternalId = await resolveUser(db, body?.username);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const found = await loadAssignmentForUser(userInternalId, id);
    if (!found) return c.json({ error: "not found" }, 404);
    if (found.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    const parsed = parseFields(body);
    if ("error" in parsed) return c.json({ error: parsed.error }, 400);
    const { fields } = parsed;
    if (!Object.keys(fields).length) return c.json({ error: "no fields to update" }, 400);

    // Validate the merged result, and reschedule only if something really changed.
    let touchesReminders = false;
    if (REMINDER_KEYS.some((k) => fields[k] !== undefined)) {
        const merged = reminderOptions(fields, found.assignment);
        const invalid = validateOptions(merged);
        if (invalid) return c.json({ error: invalid }, 400);
        touchesReminders = !optionsEqual(merged, found.assignment);
    }

    const updated = await db.transaction(async (tx) => {
        const [assignment] = await tx
            .update(assignments)
            .set(fields)
            .where(eq(assignments.internalId, found.assignment.internalId))
            .returning();
        if (touchesReminders) await replaceReminders(tx, assignment, new Date());
        return assignment;
    });

    return c.json(toPublic(updated));
});

// Remove an assignment (teacher only). Reminders cascade.
app.delete("/assignments/:id", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const found = await loadAssignmentForUser(userInternalId, id);
    if (!found) return c.json({ error: "not found" }, 404);
    if (found.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    await db.delete(assignments).where(eq(assignments.internalId, found.assignment.internalId));
    return c.body(null, 204);
});

app.onError((err, c) => {
    console.error("assignments function failed", err);
    return c.json({ error: "internal error" }, 500);
});

export default app;
