import { and, eq, gt } from "drizzle-orm";
import type { Tx } from "../src";
import type { Assignment, Enrollment } from "../src/db/schema";
import { assignments, enrollments, reminders } from "../src/db/schema";
import { computeFireTimes } from "@shared/reminders";

export async function cancelFutureReminders(
    tx: Tx,
    assignmentInternalId: Assignment["internalId"],
    now: Date,
): Promise<void> {
    await tx
        .update(reminders)
        .set({ status: "cancelled" })
        .where(and(
            eq(reminders.assignmentInternalId, assignmentInternalId),
            eq(reminders.status, "pending"),
            gt(reminders.fireAt, now),
        ));
}

export async function scheduleStudentReminders(
    tx: Tx,
    assignment: Assignment,
    now: Date,
): Promise<void> {
    if (assignment.extra) return;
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

    await tx
        .insert(reminders)
        .values(
            students.flatMap((student) =>
                fireTimes.map((fireAt) => ({
                    userInternalId: student.userInternalId,
                    assignmentInternalId: assignment.internalId,
                    fireAt,
                })),
            ),
        )
        .onConflictDoNothing();
}

export async function replaceReminders(
    tx: Tx,
    assignment: Assignment,
    now: Date,
): Promise<void> {
    await cancelFutureReminders(tx, assignment.internalId, now);
    await scheduleStudentReminders(tx, assignment, now);
}

export async function scheduleCourseRemindersForStudent(
    tx: Tx,
    courseInternalId: Assignment["courseInternalId"],
    userInternalId: Enrollment["userInternalId"],
    now: Date,
): Promise<number> {
    const courseAssignments = await tx
        .select()
        .from(assignments)
        .where(and(
            eq(assignments.courseInternalId, courseInternalId),
            eq(assignments.extra, false),
        ));

    const values = courseAssignments.flatMap((assignment) =>
        computeFireTimes(assignment, now).map((fireAt) => ({
            userInternalId,
            assignmentInternalId: assignment.internalId,
            fireAt,
        })),
    );
    if (!values.length) return 0;

    const inserted = await tx
        .insert(reminders)
        .values(values)
        .onConflictDoNothing()
        .returning({ id: reminders.id });
    return inserted.length;
}
