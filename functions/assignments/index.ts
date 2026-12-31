import { Hono } from "hono";
import { Pool } from "pg";
import { attachDatabasePool } from "@neon/functions";
import { and, asc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { alias } from "drizzle-orm/pg-core";
import { resolveUser, isUuid, corsMiddleware, asRecord } from "../utils";
import type { Tx } from "../../src";
import type { Assignment, NewAssignment } from "../../src/db/schema";
import {
    assignmentLectureLinks,
    assignmentProgress,
    assignmentReadingLinks,
    assignmentTopicLinks,
    assignments,
    courses,
    enrollments,
    topics,
} from "../../src/db/schema";
import type { AssignmentDto, ProgressState, Role } from "@shared/model";
import { progressStateSchema } from "@shared/schemas";
import { optionsEqual, validateOptions } from "@shared/reminders";
import { replaceReminders } from "../scheduling";
import { parseFields, reminderOptions, REMINDER_KEYS } from "./parse-fields";

const pool = new Pool({ connectionString: process.env["DATABASE_URL"], max: 5 });
attachDatabasePool(pool);
const db = drizzle({ client: pool });
const app = new Hono();
app.use("*", corsMiddleware());

function toPublic(
    row: Assignment,
    topicId: string | null,
    topicIds: string[],
    lectureIds: string[],
    readingIds: string[],
    state: ProgressState | null,
): AssignmentDto {
    return {
        id: row.id,
        title: row.title,
        description: row.description,
        resources: row.resources,
        kind: row.kind,
        startDate: row.startDate?.toISOString() ?? null,
        dueDate: row.dueDate?.toISOString() ?? null,
        remindAtStart: row.remindAtStart,
        remindBefore: row.remindBefore,
        hidden: row.hidden,
        topicId,
        topicIds,
        lectureIds,
        readingIds,
        state,
    };
}

async function progressByAssignment(
    userInternalId: bigint,
    ids: bigint[],
): Promise<Map<bigint, ProgressState>> {
    const grouped = new Map<bigint, ProgressState>();
    if (!ids.length) return grouped;

    const rows = await db
        .select({
            assignmentInternalId: assignmentProgress.assignmentInternalId,
            state: assignmentProgress.state,
        })
        .from(assignmentProgress)
        .where(and(
            eq(assignmentProgress.userInternalId, userInternalId),
            inArray(assignmentProgress.assignmentInternalId, ids),
        ));

    for (const row of rows) grouped.set(row.assignmentInternalId, row.state);
    return grouped;
}


async function topicIdsByAssignment(ids: bigint[]): Promise<Map<bigint, string[]>> {
    const grouped = new Map<bigint, string[]>();
    if (!ids.length) return grouped;

    const rows = await db
        .select({
            assignmentInternalId: assignmentTopicLinks.assignmentInternalId,
            topicId: topics.id,
        })
        .from(assignmentTopicLinks)
        .innerJoin(topics, eq(topics.internalId, assignmentTopicLinks.topicInternalId))
        .where(inArray(assignmentTopicLinks.assignmentInternalId, ids))
        .orderBy(asc(topics.position), asc(topics.title));

    for (const row of rows) {
        const current = grouped.get(row.assignmentInternalId) ?? [];
        current.push(row.topicId);
        grouped.set(row.assignmentInternalId, current);
    }
    return grouped;
}

async function lectureIdsByAssignment(ids: bigint[]): Promise<Map<bigint, string[]>> {
    const grouped = new Map<bigint, string[]>();
    if (!ids.length) return grouped;

    const lecture = alias(assignments, "lecture_assignment");
    const rows = await db
        .select({
            assignmentInternalId: assignmentLectureLinks.assignmentInternalId,
            lectureId: lecture.id,
        })
        .from(assignmentLectureLinks)
        .innerJoin(lecture, eq(lecture.internalId, assignmentLectureLinks.lectureInternalId))
        .where(inArray(assignmentLectureLinks.assignmentInternalId, ids))
        .orderBy(asc(lecture.position), asc(lecture.title));

    for (const row of rows) {
        const current = grouped.get(row.assignmentInternalId) ?? [];
        current.push(row.lectureId);
        grouped.set(row.assignmentInternalId, current);
    }
    return grouped;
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

async function toAssignmentDto(row: Assignment, userInternalId: bigint): Promise<AssignmentDto> {
    const [topicId, topicIds, lectureIds, readings, progress] = await Promise.all([
        topicPublicId(row.topicInternalId),
        topicIdsByAssignment([row.internalId]),
        lectureIdsByAssignment([row.internalId]),
        readingIdsByAssignment([row.internalId]),
        progressByAssignment(userInternalId, [row.internalId]),
    ]);
    return toPublic(
        row,
        topicId,
        topicIds.get(row.internalId) ?? [],
        lectureIds.get(row.internalId) ?? [],
        readings.get(row.internalId) ?? [],
        progress.get(row.internalId) ?? null,
    );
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


async function resolveTopicInternalIds(
    courseInternalId: bigint,
    topicIds: string[],
): Promise<bigint[] | null> {
    if (!topicIds.length) return [];

    const rows = await db
        .select({ internalId: topics.internalId })
        .from(topics)
        .where(and(
            eq(topics.courseInternalId, courseInternalId),
            inArray(topics.id, topicIds),
        ));

    if (rows.length !== topicIds.length) return null;
    return rows.map((row) => row.internalId);
}

// Returns null when any id is missing, from another course, not a lecture, or
// points at the assignment itself.
async function resolveLectureInternalIds(
    courseInternalId: bigint,
    sourceInternalId: bigint | null,
    lectureIds: string[],
): Promise<bigint[] | null> {
    if (!lectureIds.length) return [];

    const rows = await db
        .select({ internalId: assignments.internalId, kind: assignments.kind })
        .from(assignments)
        .where(and(
            eq(assignments.courseInternalId, courseInternalId),
            inArray(assignments.id, lectureIds),
        ));

    if (rows.length !== lectureIds.length) return null;
    if (rows.some((row) => row.kind !== "lecture" || row.internalId === sourceInternalId)) return null;
    return rows.map((row) => row.internalId);
}

async function replaceTopicLinks(
    tx: Tx,
    assignmentInternalId: bigint,
    topicInternalIds: bigint[],
): Promise<void> {
    await tx.delete(assignmentTopicLinks).where(
        eq(assignmentTopicLinks.assignmentInternalId, assignmentInternalId),
    );
    if (!topicInternalIds.length) return;
    await tx.insert(assignmentTopicLinks).values(
        topicInternalIds.map((topicInternalId) => ({
            assignmentInternalId,
            topicInternalId,
        })),
    );
}

async function replaceLectureLinks(
    tx: Tx,
    assignmentInternalId: bigint,
    lectureInternalIds: bigint[],
): Promise<void> {
    await tx.delete(assignmentLectureLinks).where(
        eq(assignmentLectureLinks.assignmentInternalId, assignmentInternalId),
    );
    if (!lectureInternalIds.length) return;
    await tx.insert(assignmentLectureLinks).values(
        lectureInternalIds.map((lectureInternalId) => ({
            assignmentInternalId,
            lectureInternalId,
        })),
    );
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

function isVisibleToRole(assignment: Assignment, role: Role): boolean {
    return !assignment.hidden || role === "teacher";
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

    const allRows = await db
        .select({ assignment: assignments, topicId: topics.id })
        .from(assignments)
        .leftJoin(topics, eq(topics.internalId, assignments.topicInternalId))
        .where(eq(assignments.courseInternalId, course.internalId))
        .orderBy(asc(assignments.dueDate), asc(assignments.position), asc(assignments.title));
    const rows = course.role === "teacher"
        ? allRows
        : allRows.filter((row) => isVisibleToRole(row.assignment, course.role));
    const internalIds = rows.map((row) => row.assignment.internalId);
    const [topicIds, lectureIds, readingIds, progress] = await Promise.all([
        topicIdsByAssignment(internalIds),
        lectureIdsByAssignment(internalIds),
        readingIdsByAssignment(internalIds),
        progressByAssignment(userInternalId, internalIds),
    ]);
    return c.json({
        assignments: rows.map((row) =>
            toPublic(
                row.assignment,
                row.topicId,
                topicIds.get(row.assignment.internalId) ?? [],
                lectureIds.get(row.assignment.internalId) ?? [],
                readingIds.get(row.assignment.internalId) ?? [],
                progress.get(row.assignment.internalId) ?? null,
            )),
    });
});

// Create an assignment (teacher only) and schedule student reminders, atomically
app.post("/courses/:courseId/assignments", async (c) => {
    const courseId = c.req.param("courseId");
    if (!isUuid(courseId)) return c.json({ error: "bad id" }, 400);

    const body = asRecord(await c.req.json().catch(() => null));

    const userInternalId = await resolveUser(db, body["username"]);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const course = await loadCourseForUser(userInternalId, courseId);
    if (!course) return c.json({ error: "not found" }, 404);
    if (course.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    const parsed = parseFields(body);
    if ("error" in parsed) return c.json({ error: parsed.error }, 400);
    const { fields, topicId, topicIds = [], lectureIds = [], readingIds = [] } = parsed;
    const title = fields.title;
    const kind = fields.kind;
    if (title === undefined) return c.json({ error: "bad title" }, 400);
    if (kind === undefined) return c.json({ error: "bad kind" }, 400);
    if (kind === "reading" && readingIds.length) {
        return c.json({ error: "readings cannot link readings" }, 400);
    }
    if (kind !== "exam" && (topicIds.length || lectureIds.length)) {
        return c.json({ error: "only exams can link topics and lectures" }, 400);
    }

    let topicInternalId: bigint | null = null;
    if (topicId && kind !== "reading") {
        const found = await findTopicInternalId(course.internalId, topicId);
        if (found === null) return c.json({ error: "bad topicId" }, 400);
        topicInternalId = found;
    }

    // Readings are informational children: they have no schedule, reminders,
    // progress of their own, or topic.
    if (kind === "reading") {
        fields.startDate = null;
        fields.dueDate = null;
        fields.remindAtStart = false;
        fields.remindBefore = [];
        fields.hidden = false;
    }

    const readingInternalIds = await resolveReadingInternalIds(course.internalId, null, readingIds);
    if (readingInternalIds === null) return c.json({ error: "bad readingIds" }, 400);
    const topicInternalIds = kind === "exam"
        ? await resolveTopicInternalIds(course.internalId, topicIds)
        : [];
    if (topicInternalIds === null) return c.json({ error: "bad topicIds" }, 400);
    const lectureInternalIds = kind === "exam"
        ? await resolveLectureInternalIds(course.internalId, null, lectureIds)
        : [];
    if (lectureInternalIds === null) return c.json({ error: "bad lectureIds" }, 400);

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
                title,
                kind,
                courseInternalId: course.internalId,
                topicInternalId,
                remindAtStart: options.remindAtStart,
                remindBefore: options.remindBefore,
            })
            .returning();
        if (!assignment) throw new Error("assignment insert returned no row");
        await replaceReadingLinks(tx, assignment.internalId, readingInternalIds);
        await replaceTopicLinks(tx, assignment.internalId, topicInternalIds);
        await replaceLectureLinks(tx, assignment.internalId, lectureInternalIds);
        await replaceReminders(tx, assignment, new Date());
        return assignment;
    });

    return c.json(await toAssignmentDto(created, userInternalId), 201);
});

// Get one assignment
app.get("/assignments/:id", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const found = await loadAssignmentForUser(userInternalId, id);
    if (!found || !isVisibleToRole(found.assignment, found.role)) {
        return c.json({ error: "not found" }, 404);
    }

    return c.json(await toAssignmentDto(found.assignment, userInternalId));
});

// Edit an assignment (teacher only). Partial update; reminders are rescheduled
// only when a date or reminder option changes.
app.patch("/assignments/:id", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const body = asRecord(await c.req.json().catch(() => null));

    const userInternalId = await resolveUser(db, body["username"]);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const found = await loadAssignmentForUser(userInternalId, id);
    if (!found || !isVisibleToRole(found.assignment, found.role)) {
        return c.json({ error: "not found" }, 404);
    }
    if (found.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    const parsed = parseFields(body);
    if ("error" in parsed) return c.json({ error: parsed.error }, 400);
    const { fields, topicId, topicIds, lectureIds, readingIds } = parsed;
    const nextKind = fields.kind ?? found.assignment.kind;
    if (readingIds?.length && nextKind === "reading") {
        return c.json({ error: "readings cannot link readings" }, 400);
    }
    if (nextKind !== "exam" && ((topicIds?.length ?? 0) > 0 || (lectureIds?.length ?? 0) > 0)) {
        return c.json({ error: "only exams can link topics and lectures" }, 400);
    }

    const dbFields: Partial<NewAssignment> = { ...fields };
    if (nextKind === "reading") {
        dbFields.topicInternalId = null;
        dbFields.startDate = null;
        dbFields.dueDate = null;
        dbFields.remindAtStart = false;
        dbFields.remindBefore = [];
        dbFields.hidden = false;
    } else if (topicId !== undefined) {
        if (topicId === null) {
            dbFields.topicInternalId = null;
        } else {
            const foundTopic = await findTopicInternalId(found.assignment.courseInternalId, topicId);
            if (foundTopic === null) return c.json({ error: "bad topicId" }, 400);
            dbFields.topicInternalId = foundTopic;
        }
    }

    if (
        !Object.keys(dbFields).length &&
        readingIds === undefined &&
        topicIds === undefined &&
        lectureIds === undefined
    ) {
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
    const topicInternalIds = topicIds === undefined
        ? undefined
        : await resolveTopicInternalIds(found.assignment.courseInternalId, topicIds);
    if (topicInternalIds === null) return c.json({ error: "bad topicIds" }, 400);
    const lectureInternalIds = lectureIds === undefined
        ? undefined
        : await resolveLectureInternalIds(
            found.assignment.courseInternalId,
            found.assignment.internalId,
            lectureIds,
        );
    if (lectureInternalIds === null) return c.json({ error: "bad lectureIds" }, 400);

    // Validate the merged result, and reschedule only if something really changed.
    let touchesReminders = false;
    if (nextKind === "reading") {
        touchesReminders =
            REMINDER_KEYS.some((k) => fields[k] !== undefined) ||
            found.assignment.startDate !== null ||
            found.assignment.dueDate !== null ||
            found.assignment.remindAtStart ||
            found.assignment.remindBefore.length > 0;
    } else if (REMINDER_KEYS.some((k) => fields[k] !== undefined)) {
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
        if (!assignment) throw new Error("assignment update returned no row");

        if (readingInternalIds !== undefined) {
            await replaceReadingLinks(tx, assignment.internalId, readingInternalIds);
        } else if (assignment.kind === "reading") {
            await replaceReadingLinks(tx, assignment.internalId, []);
        }
        if (topicInternalIds !== undefined) {
            await replaceTopicLinks(tx, assignment.internalId, topicInternalIds);
        } else if (assignment.kind !== "exam") {
            await replaceTopicLinks(tx, assignment.internalId, []);
        }
        if (lectureInternalIds !== undefined) {
            await replaceLectureLinks(tx, assignment.internalId, lectureInternalIds);
        } else if (assignment.kind !== "exam") {
            await replaceLectureLinks(tx, assignment.internalId, []);
        }
        if (touchesReminders) await replaceReminders(tx, assignment, new Date());
        return assignment;
    });

    return c.json(await toAssignmentDto(updated, userInternalId));
});

// Set the caller's own progress on an assignment. Any active member can track,
// teacher or student, and re-marking is an upsert on the per-user row.
app.put("/assignments/:id/progress", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const body = asRecord(await c.req.json().catch(() => null));

    const userInternalId = await resolveUser(db, body["username"]);
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const parsedState = progressStateSchema.safeParse(body["state"]);
    if (!parsedState.success) return c.json({ error: "bad state" }, 400);
    const state: ProgressState = parsedState.data;

    const found = await loadAssignmentForUser(userInternalId, id);
    if (!found || !isVisibleToRole(found.assignment, found.role)) {
        return c.json({ error: "not found" }, 404);
    }
    if (found.assignment.kind === "reading") {
        return c.json({ error: "reading progress follows its parent" }, 400);
    }

    const [row] = await db
        .insert(assignmentProgress)
        .values({ userInternalId, assignmentInternalId: found.assignment.internalId, state })
        .onConflictDoUpdate({
            target: [assignmentProgress.userInternalId, assignmentProgress.assignmentInternalId],
            set: { state },
        })
        .returning({ state: assignmentProgress.state });
    if (!row) throw new Error("progress upsert returned no row");

    return c.json({ id, state: row.state });
});

// Remove an assignment (teacher only). Reminders cascade.
app.delete("/assignments/:id", async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "bad id" }, 400);

    const userInternalId = await resolveUser(db, c.req.query("username"));
    if (!userInternalId) return c.json({ error: "unknown user" }, 404);

    const found = await loadAssignmentForUser(userInternalId, id);
    if (!found || !isVisibleToRole(found.assignment, found.role)) {
        return c.json({ error: "not found" }, 404);
    }
    if (found.role !== "teacher") return c.json({ error: "forbidden" }, 403);

    await db.delete(assignments).where(eq(assignments.internalId, found.assignment.internalId));
    return c.body(null, 204);
});

app.onError((err, c) => {
    console.error("assignments function failed", err);
    return c.json({ error: "internal error" }, 500);
});

export default app;
