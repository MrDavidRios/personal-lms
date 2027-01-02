import { z } from "zod";
import type { NewAssignment } from "../../src/db/schema";
import { parseRemindBefore, type ReminderOptions } from "@shared/reminders";
import { assignmentKindSchema, uuidListSchema, uuidSchema } from "@shared/schemas";

export type AssignmentFieldUpdates = Partial<
  Pick<NewAssignment, "title" | "kind" | "description" | "resources" | "startDate" | "dueDate" | "remindAtStart" | "remindBefore" | "hidden" | "extra" | "position">
>;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T|$)/;
const UUID = uuidSchema;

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

const dateSchema = z.unknown().transform((value, ctx) => {
  const date = parseDate(value);
  if (date === undefined) {
    ctx.addIssue({ code: "custom", message: "bad date" });
    return z.NEVER;
  }
  return date;
});

const isHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

const resourceSchema = z.object({
  label: z.string().trim().min(1).max(100),
  url: z.string().trim().min(1).max(2000).refine(isHttpUrl),
});

const remindBeforeSchema = z.unknown().transform((value, ctx) => {
  const parsed = parseRemindBefore(value);
  if (!parsed) {
    ctx.addIssue({ code: "custom", message: "bad remindBefore" });
    return z.NEVER;
  }
  return parsed;
});

// Parses the fields present in body; absent fields are left out of the result.
export type ParsedAssignmentFields = {
  fields: AssignmentFieldUpdates;
  unitId?: string | null;
  unitIds?: string[];
  lectureIds?: string[];
  readingIds?: string[];
};

const AssignmentFieldsSchema = z.object({
  title: z.string().trim().min(1, "bad title").optional(),
  kind: assignmentKindSchema.optional(),
  description: z.string().nullable().optional(),
  resources: z.array(resourceSchema).max(20).optional(),
  startDate: dateSchema.optional(),
  dueDate: dateSchema.optional(),
  remindAtStart: z.boolean({ error: "bad remindAtStart" }).optional(),
  remindBefore: remindBeforeSchema.optional(),
  hidden: z.boolean({ error: "bad hidden" }).optional(),
  extra: z.boolean({ error: "bad extra" }).optional(),
  position: z.number().int().min(0).optional(),
  unitId: UUID.nullable().optional(),
  unitIds: uuidListSchema.optional(),
  lectureIds: uuidListSchema.optional(),
  readingIds: uuidListSchema.optional(),
});

const ASSIGNMENT_FIELD_KEYS = new Set<string>([
  "title",
  "kind",
  "description",
  "resources",
  "startDate",
  "dueDate",
  "remindAtStart",
  "remindBefore",
  "hidden",
  "extra",
  "position",
  "unitId",
  "unitIds",
  "lectureIds",
  "readingIds",
]);

function errorMessage(issues: z.core.$ZodIssue[]): string {
  const issue = issues[0];
  if (!issue) return "bad body";
  const key = typeof issue.path[0] === "string" ? issue.path[0] : "";
  return key ? `bad ${key}` : "bad body";
}

export function parseFields(body: unknown): ParsedAssignmentFields | { error: string } {
  const record = z.record(z.string(), z.unknown()).safeParse(body);
  if (!record.success) return { fields: {} };

  const input: Record<string, unknown> = {};
  for (const key of ASSIGNMENT_FIELD_KEYS) {
    if (record.data[key] !== undefined) input[key] = record.data[key];
  }

  const parsed = AssignmentFieldsSchema.safeParse(input);
  if (!parsed.success) return { error: errorMessage(parsed.error.issues) };

  const { unitId, unitIds, lectureIds, readingIds, ...data } = parsed.data;
  const fields: AssignmentFieldUpdates = {};
  if (data.title !== undefined) fields.title = data.title;
  if (data.kind !== undefined) fields.kind = data.kind;
  if (data.description !== undefined) fields.description = data.description;
  if (data.resources !== undefined) fields.resources = data.resources;
  if (data.startDate !== undefined) fields.startDate = data.startDate;
  if (data.dueDate !== undefined) fields.dueDate = data.dueDate;
  if (data.remindAtStart !== undefined) fields.remindAtStart = data.remindAtStart;
  if (data.remindBefore !== undefined) fields.remindBefore = data.remindBefore;
  if (data.hidden !== undefined) fields.hidden = data.hidden;
  if (data.extra !== undefined) fields.extra = data.extra;
  if (data.position !== undefined) fields.position = data.position;
  const result: ParsedAssignmentFields = { fields };
  if (unitId !== undefined) result.unitId = unitId;
  if (unitIds !== undefined) result.unitIds = unitIds;
  if (lectureIds !== undefined) result.lectureIds = lectureIds;
  if (readingIds !== undefined) result.readingIds = readingIds;
  return result;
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

export const REMINDER_KEYS = [
  "startDate",
  "dueDate",
  "remindAtStart",
  "remindBefore",
] as const satisfies readonly (keyof AssignmentFieldUpdates)[];
