import { Hono } from "hono";
import { Pool } from "pg";
import { attachDatabasePool } from "@neon/functions";
import { and, asc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { resolveUser, isUuid, corsMiddleware } from "../utils";
import type { Tx } from "../../src";
import type { Assignment, NewAssignment } from "../../src/db/schema";
import {
    assignmentReadingLinks,
    assignments,
    courses,
    enrollments,
    topics,
} from "../../src/db/schema";
import type { AssignmentDto, Role } from "@shared/model";
import { optionsEqual, validateOptions } from "@shared/reminders";
import { replaceReminders } from "../scheduling";
import { parseFields, reminderOptions, REMINDER_KEYS } from "./parse-fields";

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
attachDatabasePool(pool);
const db = drizzle({ client: pool });
const app = new Hono();
app.use("*", corsMiddleware());

function toPublic(row: Assignment, topicId: string | null, readingIds: string[]): AssignmentDto {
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
        topicId,
        readingIds,
    };
}

async function readingIdsByAssignment(ids: bigint[]): Promise<Map<bigint, string[]>> {
    const grouped = new Map<bigint, string[]>();
    if (!ids.length) return grouped;

    const rows = await db
        .select({
            assignmentInternalId: assignmentReadingLinks.assignmentInternalId,
            readingId: assignments.id,
        })
        .from(assignmentReadingLinks)
        .innerJoin(assignments, eq(assignments.internalId, assignmentReadingLinks.readingInternalId))
        .where(inArray(assignmentReadingLinks.assignmentInternalId, ids));

    for (const row of rows) {
        const current = grouped.get(row.assignmentInternalId) ?? [];
        current.push(row.readingId);
        grouped.set(row.assignmentInternalId, current);
    }
    return grouped;
}

async function topicPublicId(topicInternalId: bigint | null): Promise<string | null> {
    if (topicInternalId === null) return null;
    const [row] = await db
        .select({ id: topics.id })
        .from(topics)
        .where(eq(topics.internalId, topicInternalId));
    return row?.id ?? null;
}

async function toAssignmentDto(row: Assignment): Promise<AssignmentDto> {
    const [topicId, readings] = await Promise.all([
        topicPublicId(row.topicInternalId),
        readingIdsByAssignment([row.internalId]),
    ]);
    return toPublic(row, topicId, readings.get(row.internalId) ?? []);
}

async function findTopicInternalId(courseInternalId: bigint, topicId: string): Promise<bigint | null> {
    const [row] = await db
        .select({ internalId: topics.internalId })
        .from(topics)
        .where(and(eq(topics.id, topicId), eq(topics.courseInternalId, courseInternalId)));
    return row?.internalId ?? null;
}

// Returns null when any id is missing, from another course, not a reading, or
// points at the assignment itself.
async function resolveReadingInternalIds(
    courseInternalId: bigint,
    sourceInternalId: bigint | null,
    readingIds: string[],
): Promise<bigint[] | null> {
    if (!readingIds.length) return [];

    const rows = await db
        .select({ internalId: assignments.internalId, kind: assignments.kind })
        .from(assignments)
        .where(and(
            eq(assignments.courseInternalId, courseInternalId),
            inArray(assignments.id, readingIds),
        ));

    if (rows.length !== readingIds.length) return null;
    if (rows.some((row) => row.kind !== "reading" || row.internalId === sourceInternalId)) return null;
    return rows.map((row) => row.internalId);
}

async function replaceReadingLinks(
    tx: Tx,
    assignmentInternalId: bigint,
    readingInternalIds: bigint[],
): Promise<void> {
    await tx.delete(assignmentReadingLinks).where(
        eq(assignmentReadingLinks.assignmentInternalId, assignmentInternalId),
    );
    if (!readingInternalIds.length) return;
    await tx.insert(assignmentReadingLinks).values(
        readingInternalIds.map((readingInternalId) => ({
            assignmentInternalId,
            readingInternalId,
        })),
    );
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

// List assignments in a course
app.get("/courses/:courseId/assignments", async (c) => {
    const courseId = c.req.param("courseId");
    if (!isUuid(courseId)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, courseId);
    if (!course) return c.json({ error: "not found" }, 404);

    const rows = await db
        .select({ assignment: assignments, topicId: topics.id })
        .from(assignments)
        .leftJoin(topics, eq(topics.internalId, assignments.topicInternalId))
        .where(eq(assignments.courseInternalId, course.internalId))
        .orderBy(asc(assignments.dueDate), asc(assignments.title));
    const readingIds = await readingIdsByAssignment(rows.map((row) => row.assignment.internalId));
    return c.json({
        assignments: rows.map((row) =>
            toPublic(
                row.assignment,
                row.topicId,
                readingIds.get(row.assignment.internalId) ?? [],
            )),
    });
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
    const { fields, topicId, readingIds = [] } = parsed;
    if (!fields.title) return c.json({ error: "bad title" }, 400);
    if (!fields.kind) return c.json({ error: "bad kind" }, 400);
    if (fields.kind === "reading" && readingIds.length) {
        return c.json({ error: "readings cannot link to readings" }, 400);
    }

    let topicInternalId: bigint | null = null;
    if (topicId) {
        const found = await findTopicInternalId(course.internalId, topicId);
        if (found === null) return c.json({ error: "bad topicId" }, 400);
        topicInternalId = found;
    }

    const readingInternalIds = await resolveReadingInternalIds(course.internalId, null, readingIds);
    if (readingInternalIds === null) return c.json({ error: "bad readingIds" }, 400);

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
                topicInternalId,
                remindAtStart: options.remindAtStart,
                remindBefore: options.remindBefore,
            })
            .returning();
        await replaceReadingLinks(tx, assignment.internalId, readingInternalIds);
        await replaceReminders(tx, assignment, new Date());
        return assignment;
    });

    return c.json(await toAssignmentDto(created), 201);
});

// Get one assignment
app.get("/assignments/:id", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const found = await loadAssignmentForUser(userInternalId, id);
    if (!found) return c.json({ error: "not found" }, 404);

    return c.json(await toAssignmentDto(found.assignment));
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
    const { fields, topicId, readingIds } = parsed;
    const nextKind = fields.kind ?? found.assignment.kind;
    if (readingIds?.length && nextKind === "reading") {
        return c.json({ error: "readings cannot link to readings" }, 400);
    }

    const dbFields: Partial<NewAssignment> = { ...fields };
    if (topicId !== undefined) {
        if (topicId === null) {
            dbFields.topicInternalId = null;
        } else {
            const foundTopic = await findTopicInternalId(found.assignment.courseInternalId, topicId);
            if (foundTopic === null) return c.json({ error: "bad topicId" }, 400);
            dbFields.topicInternalId = foundTopic;
        }
    }

    if (!Object.keys(dbFields).length && readingIds === undefined) {
        return c.json({ error: "no fields to update" }, 400);
    }

    const readingInternalIds = readingIds === undefined
        ? undefined
        : await resolveReadingInternalIds(
            found.assignment.courseInternalId,
            found.assignment.internalId,
            readingIds,
        );
    if (readingInternalIds === null) return c.json({ error: "bad readingIds" }, 400);

    // Validate the merged result, and reschedule only if something really changed.
    let touchesReminders = false;
    if (REMINDER_KEYS.some((k) => fields[k] !== undefined)) {
        const merged = reminderOptions(fields, found.assignment);
        const invalid = validateOptions(merged);
        if (invalid) return c.json({ error: invalid }, 400);
        touchesReminders = !optionsEqual(merged, found.assignment);
    }

    const updated = await db.transaction(async (tx) => {
        const [assignment] = Object.keys(dbFields).length
            ? await tx
                .update(assignments)
                .set(dbFields)
                .where(eq(assignments.internalId, found.assignment.internalId))
                .returning()
            : [found.assignment];

        if (readingInternalIds !== undefined) {
            await replaceReadingLinks(tx, assignment.internalId, readingInternalIds);
        } else if (assignment.kind === "reading") {
            await replaceReadingLinks(tx, assignment.internalId, []);
        }
        if (touchesReminders) await replaceReminders(tx, assignment, new Date());
        return assignment;
    });

    return c.json(await toAssignmentDto(updated));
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
