import { z } from "zod";
import {
  ASSIGNMENT_KINDS,
  PARENT_KINDS,
  PROGRESS_STATES,
  REMINDER_BEFORE_VALUES,
  ROLES,
} from "./model";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const usernameSchema = z.string().trim().min(1);
export const uuidSchema = z.string().regex(UUID_RE);
export const assignmentKindSchema = z.enum(ASSIGNMENT_KINDS);
export const parentKindSchema = z.enum(PARENT_KINDS);
export const progressStateSchema = z.enum(PROGRESS_STATES);
export const reminderBeforeSchema = z.enum(REMINDER_BEFORE_VALUES);

export const reminderBeforeListSchema = z
  .array(reminderBeforeSchema)
  .transform((values) => [...new Set(values)]);

export const uuidListSchema = z
  .array(uuidSchema)
  .transform((values) => [...new Set(values)]);

export const roleSchema = z.enum(ROLES);
export const courseDetailsSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
});
export const courseDtoSchema = courseDetailsSchema.extend({
  roles: z.array(roleSchema),
});
export const coursePreviewSchema = z.object({
  id: z.string(),
  title: z.string(),
  teachers: z.array(z.string()),
  enrolled: z.boolean(),
});
export const unitSchema = z.object({
  id: z.string(),
  title: z.string(),
  position: z.number().int(),
});
export const assignmentResourceSchema = z.object({
  label: z.string(),
  url: z.string(),
});
export const assignmentDtoSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  // Optional for compatibility with older function deployments that predate
  // assignment resources; the client fills the default locally.
  resources: z.array(assignmentResourceSchema).optional().default([]),
  kind: assignmentKindSchema,
  startDate: z.string().nullable(),
  dueDate: z.string().nullable(),
  remindAtStart: z.boolean(),
  remindBefore: z.array(reminderBeforeSchema),
  // Optional for compatibility with older function deployments.
  hidden: z.boolean().optional().default(false),
  // Optional for compatibility with older function deployments.
  extra: z.boolean().optional().default(false),
  // Optional for compatibility with older function deployments.
  position: z.number().int().optional().default(0),
  unitId: z.string().nullable(),
  // Optional for compatibility with older function deployments.
  unitIds: z.array(z.string()).optional().default([]),
  lectureIds: z.array(z.string()).optional().default([]),
  readingIds: z.array(z.string()),
  state: progressStateSchema.nullable(),
});
export const assignmentProgressSchema = z.object({
  id: z.string(),
  state: progressStateSchema,
});
