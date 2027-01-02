import { Hono } from "hono";
import { Pool } from "pg";
import { attachDatabasePool } from "@neon/functions";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { alias } from "drizzle-orm/pg-core";
import { resolveUser, isUuid, corsMiddleware, asRecord } from "../utils";
import type { Tx } from "../../src";
import type { Assignment, NewAssignment } from "../../src/db/schema";
import {
    assignmentLectureLinks,
    assignmentProgress,
    assignmentReadingLinks,
    assignmentUnitLinks,
    assignments,
    courses,
    enrollments,
    units,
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
    unitId: string | null,
    unitIds: string[],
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
        extra: row.extra,
        position: row.position,
        unitId,
        unitIds,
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


async function unitIdsByAssignment(ids: bigint[]): Promise<Map<bigint, string[]>> {
    const grouped = new Map<bigint, string[]>();
    if (!ids.length) return grouped;

    const rows = await db
        .select({
            assignmentInternalId: assignmentUnitLinks.assignmentInternalId,
            unitId: units.id,
        })
        .from(assignmentUnitLinks)
        .innerJoin(units, eq(units.internalId, assignmentUnitLinks.unitInternalId))
        .where(inArray(assignmentUnitLinks.assignmentInternalId, ids))
        .orderBy(asc(units.position), asc(units.title));

    for (const row of rows) {
        const current = grouped.get(row.assignmentInternalId) ?? [];
        current.push(row.unitId);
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

async function nextAssignmentPosition(courseInternalId: bigint): Promise<number> {
    const [last] = await db
        .select({ position: assignments.position })
        .from(assignments)
        .where(eq(assignments.courseInternalId, courseInternalId))
        .orderBy(desc(assignments.position))
        .limit(1);
    return (last?.position ?? -1) + 1;
}

async function unitPublicId(unitInternalId: bigint | null): Promise<string | null> {
    if (unitInternalId === null) return null;
    const [row] = await db
        .select({ id: units.id })
        .from(units)
        .where(eq(units.internalId, unitInternalId));
    return row?.id ?? null;
}

async function toAssignmentDto(row: Assignment, userInternalId: bigint): Promise<AssignmentDto> {
    const [unitId, unitIds, lectureIds, readings, progress] = await Promise.all([
        unitPublicId(row.unitInternalId),
        unitIdsByAssignment([row.internalId]),
        lectureIdsByAssignment([row.internalId]),
        readingIdsByAssignment([row.internalId]),
        progressByAssignment(userInternalId, [row.internalId]),
    ]);
    return toPublic(
        row,
        unitId,
        unitIds.get(row.internalId) ?? [],
        lectureIds.get(row.internalId) ?? [],
        readings.get(row.internalId) ?? [],
        progress.get(row.internalId) ?? null,
    );
}

async function findUnitInternalId(courseInternalId: bigint, unitId: string): Promise<bigint | null> {
    const [row] = await db
        .select({ internalId: units.internalId })
        .from(units)
        .where(and(eq(units.id, unitId), eq(units.courseInternalId, courseInternalId)));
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


async function resolveUnitInternalIds(
    courseInternalId: bigint,
    unitIds: string[],
): Promise<bigint[] | null> {
    if (!unitIds.length) return [];

    const rows = await db
        .select({ internalId: units.internalId })
        .from(units)
        .where(and(
            eq(units.courseInternalId, courseInternalId),
            inArray(units.id, unitIds),
        ));

    if (rows.length !== unitIds.length) return null;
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

async function replaceUnitLinks(
    tx: Tx,
    assignmentInternalId: bigint,
    unitInternalIds: bigint[],
): Promise<void> {
    await tx.delete(assignmentUnitLinks).where(
        eq(assignmentUnitLinks.assignmentInternalId, assignmentInternalId),
    );
    if (!unitInternalIds.length) return;
    await tx.insert(assignmentUnitLinks).values(
        unitInternalIds.map((unitInternalId) => ({
            assignmentInternalId,
            unitInternalId,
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
        .select({ assignment: assignments, unitId: units.id })
        .from(assignments)
        .leftJoin(units, eq(units.internalId, assignments.unitInternalId))
        .where(eq(assignments.courseInternalId, course.internalId))
        .orderBy(asc(assignments.position), asc(assignments.title));
    const rows = course.role === "teacher"
        ? allRows
        : allRows.filter((row) => isVisibleToRole(row.assignment, course.role));
    const internalIds = rows.map((row) => row.assignment.internalId);
    const [unitIds, lectureIds, readingIds, progress] = await Promise.all([
        unitIdsByAssignment(internalIds),
        lectureIdsByAssignment(internalIds),
        readingIdsByAssignment(internalIds),
        progressByAssignment(userInternalId, internalIds),
    ]);
    return c.json({
        assignments: rows.map((row) =>
            toPublic(
                row.assignment,
                row.unitId,
                unitIds.get(row.assignment.internalId) ?? [],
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
    const { fields, unitId, unitIds = [], lectureIds = [], readingIds = [] } = parsed;
    const title = fields.title;
    const kind = fields.kind;
    if (title === undefined) return c.json({ error: "bad title" }, 400);
    if (kind === undefined) return c.json({ error: "bad kind" }, 400);
    if (kind === "reading" && readingIds.length) {
        return c.json({ error: "readings cannot link readings" }, 400);
    }
    if (kind !== "exam" && (unitIds.length || lectureIds.length)) {
        return c.json({ error: "only exams can link units and lectures" }, 400);
    }

    let unitInternalId: bigint | null = null;
    if (unitId && kind !== "reading") {
        const found = await findUnitInternalId(course.internalId, unitId);
        if (found === null) return c.json({ error: "bad unitId" }, 400);
        unitInternalId = found;
    }

    // Readings are informational children: they have no schedule, reminders,
    // progress of their own, or unit.
    if (kind === "reading") {
        fields.startDate = null;
        fields.dueDate = null;
        fields.remindAtStart = false;
        fields.remindBefore = [];
        fields.hidden = false;
        fields.extra = false;
    }

    const readingInternalIds = await resolveReadingInternalIds(course.internalId, null, readingIds);
    if (readingInternalIds === null) return c.json({ error: "bad readingIds" }, 400);
    const unitInternalIds = kind === "exam"
        ? await resolveUnitInternalIds(course.internalId, unitIds)
        : [];
    if (unitInternalIds === null) return c.json({ error: "bad unitIds" }, 400);
    const lectureInternalIds = kind === "exam"
        ? await resolveLectureInternalIds(course.internalId, null, lectureIds)
        : [];
    if (lectureInternalIds === null) return c.json({ error: "bad lectureIds" }, 400);

    // Default: remind 24h before the due date, if there is one.
    const options = reminderOptions(fields);
    if (fields.remindBefore === undefined && options.dueDate) options.remindBefore = ["24h"];

    const invalid = validateOptions(options);
    if (invalid) return c.json({ error: invalid }, 400);
    const position = fields.position ?? (await nextAssignmentPosition(course.internalId));

    const created = await db.transaction(async (tx) => {
        const [assignment] = await tx
            .insert(assignments)
            .values({
                ...fields,
                title,
                kind,
                position,
                courseInternalId: course.internalId,
                unitInternalId,
                remindAtStart: options.remindAtStart,
                remindBefore: options.remindBefore,
            })
            .returning();
        if (!assignment) throw new Error("assignment insert returned no row");
        await replaceReadingLinks(tx, assignment.internalId, readingInternalIds);
        await replaceUnitLinks(tx, assignment.internalId, unitInternalIds);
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
    const { fields, unitId, unitIds, lectureIds, readingIds } = parsed;
    const nextKind = fields.kind ?? found.assignment.kind;
    if (readingIds?.length && nextKind === "reading") {
        return c.json({ error: "readings cannot link readings" }, 400);
    }
    if (nextKind !== "exam" && ((unitIds?.length ?? 0) > 0 || (lectureIds?.length ?? 0) > 0)) {
        return c.json({ error: "only exams can link units and lectures" }, 400);
    }

    const dbFields: Partial<NewAssignment> = { ...fields };
    if (nextKind === "reading") {
        dbFields.unitInternalId = null;
        dbFields.startDate = null;
        dbFields.dueDate = null;
        dbFields.remindAtStart = false;
        dbFields.remindBefore = [];
        dbFields.hidden = false;
        dbFields.extra = false;
    } else if (unitId !== undefined) {
        if (unitId === null) {
            dbFields.unitInternalId = null;
        } else {
            const foundUnit = await findUnitInternalId(found.assignment.courseInternalId, unitId);
            if (foundUnit === null) return c.json({ error: "bad unitId" }, 400);
            dbFields.unitInternalId = foundUnit;
        }
    }

    if (
        !Object.keys(dbFields).length &&
        readingIds === undefined &&
        unitIds === undefined &&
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
    const unitInternalIds = unitIds === undefined
        ? undefined
        : await resolveUnitInternalIds(found.assignment.courseInternalId, unitIds);
    if (unitInternalIds === null) return c.json({ error: "bad unitIds" }, 400);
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
        if (unitInternalIds !== undefined) {
            await replaceUnitLinks(tx, assignment.internalId, unitInternalIds);
        } else if (assignment.kind !== "exam") {
            await replaceUnitLinks(tx, assignment.internalId, []);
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
