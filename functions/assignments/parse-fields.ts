import type { NewAssignment } from "../../src/db/schema";
import { parseRemindBefore, type ReminderOptions } from "@shared/reminders";
import { ASSIGNMENT_KINDS } from "@shared/model";

export type AssignmentFieldUpdates = Partial<
  Pick<NewAssignment, "title" | "kind" | "description" | "link" | "startDate" | "dueDate" | "remindAtStart" | "remindBefore">
>;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T|$)/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Undefined = invalid, null = explicit null, Date = parsed ISO-8601 string.
export function parseDate(value: unknown): Date | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string" || !ISO_DATE.test(value)) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  // Postgres timestamptz rejects what falls outside this range.
  const year = date.getUTCFullYear();
  return year < 1970 || year > 9999 ? undefined : date;
}

// Parses the fields present in body; absent fields are left out of the result.
export type ParsedAssignmentFields = {
  fields: AssignmentFieldUpdates;
  topicId?: string | null;
  readingIds?: string[];
};

export function parseFields(body: any): ParsedAssignmentFields | { error: string } {
  const fields: AssignmentFieldUpdates = {};
  let topicId: string | null | undefined;
  let readingIds: string[] | undefined;

  if (body?.title !== undefined) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) return { error: "bad title" };
    fields.title = title;
  }
  if (body?.kind !== undefined) {
    if (!ASSIGNMENT_KINDS.includes(body.kind)) return { error: "bad kind" };
    fields.kind = body.kind;
  }
  for (const key of ["description", "link"] as const) {
    if (body?.[key] === undefined) continue;
    if (body[key] !== null && typeof body[key] !== "string") return { error: `bad ${key}` };
    fields[key] = body[key];
  }
  for (const key of ["startDate", "dueDate"] as const) {
    if (body?.[key] === undefined) continue;
    const date = parseDate(body[key]);
    if (date === undefined) return { error: `bad ${key}` };
    fields[key] = date;
  }
  if (body?.remindAtStart !== undefined) {
    if (typeof body.remindAtStart !== "boolean") return { error: "bad remindAtStart" };
    fields.remindAtStart = body.remindAtStart;
  }
  if (body?.remindBefore !== undefined) {
    const remindBefore = parseRemindBefore(body.remindBefore);
    if (!remindBefore) return { error: "bad remindBefore" };
    fields.remindBefore = remindBefore;
  }
  if (body?.topicId !== undefined) {
    if (body.topicId !== null && (typeof body.topicId !== "string" || !UUID.test(body.topicId))) {
      return { error: "bad topicId" };
    }
    topicId = body.topicId;
  }
  if (body?.readingIds !== undefined) {
    if (
      !Array.isArray(body.readingIds) ||
      !body.readingIds.every((id: unknown) => typeof id === "string" && UUID.test(id))
    ) {
      return { error: "bad readingIds" };
    }
    readingIds = [...new Set(body.readingIds as string[])];
  }
  return { fields, topicId, readingIds };
}

export function reminderOptions(
  fields: AssignmentFieldUpdates,
  base?: ReminderOptions,
): ReminderOptions {
  return {
    startDate: fields.startDate !== undefined ? fields.startDate : base?.startDate ?? null,
    dueDate: fields.dueDate !== undefined ? fields.dueDate : base?.dueDate ?? null,
    remindAtStart: fields.remindAtStart ?? base?.remindAtStart ?? false,
    remindBefore: fields.remindBefore ?? base?.remindBefore ?? [],
  };
}

export const REMINDER_KEYS = ["startDate", "dueDate", "remindAtStart", "remindBefore"] as const;
