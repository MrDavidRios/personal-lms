import { sql } from "drizzle-orm";
import {
    bigint, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";
import {
    ASSIGNMENT_KINDS,
    ROLES,
    type AssignmentResource,
    type ReminderBefore,
} from "@shared/model";

// BIGINT GENERATED ALWAYS AS IDENTITY — bigint mode infers `bigint`,
// number mode infers `number` [^edb3f0#118-146]; identity via
// `.generatedAlwaysAsIdentity()` [^edb3f0#937-971]
const internalId = () =>
    bigint("internal_id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity();

// uuid with DEFAULT gen_random_uuid() [^edb3f0#549-573]
const publicId = () => uuid("id").defaultRandom().notNull().unique();

export const users = pgTable("users", {
    internalId: internalId(),
    id: publicId(),
    username: text("username").notNull().unique(),
    timeZone: text("time_zone").notNull().default("UTC"),
});

export const deviceTokens = pgTable("device_tokens", {
    internalId: internalId(),
    id: publicId(),
    userInternalId: bigint("user_internal_id", { mode: "bigint" })
        .notNull().references(() => users.internalId, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    // text({ enum }) infers a TS union; it does NOT validate runtime values [^edb3f0#285-304]
    environment: text("environment", { enum: ["sandbox", "production"] }).notNull(),
    // timestamptz + DEFAULT now() [^edb3f0#605-642]
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    invalidatedAt: timestamp("invalidated_at", { withTimezone: true }),
}, (t) => [
    index("device_tokens_user_idx").on(t.userInternalId),
]);

export const courses = pgTable("courses", {
    internalId: internalId(),
    id: publicId(),
    title: text("title").notNull(),
    description: text("description"),
    sourceUrl: text("source_url"),
    thumbnailUrl: text("thumbnail_url"),
});

export const topics = pgTable("topics", {
    internalId: internalId(),
    id: publicId(),
    courseInternalId: bigint("course_internal_id", { mode: "bigint" })
        .notNull().references(() => courses.internalId, { onDelete: "cascade" }),
    title: text("title").notNull(),
    position: integer("position").notNull().default(0),
}, (t) => [
    index("topics_course_position_idx").on(t.courseInternalId, t.position),
    uniqueIndex("topics_course_title_key").on(t.courseInternalId, sql`lower(${t.title})`),
]);

export const enrollments = pgTable("enrollments", {
    internalId: internalId(),
    id: publicId(),
    userInternalId: bigint("user_internal_id", { mode: "bigint" })
        .notNull().references(() => users.internalId, { onDelete: "cascade" }),
    courseInternalId: bigint("course_internal_id", { mode: "bigint" })
        .notNull().references(() => courses.internalId, { onDelete: "cascade" }),
    role: text("role", { enum: ROLES }).notNull(),
    state: text("state", { enum: ["active", "complete"] }).notNull(),
}, (t) => [
    unique("enrollments_user_course_role_key").on(t.userInternalId, t.courseInternalId, t.role),
    index("enrollments_course_idx").on(t.courseInternalId),
]);

export const assignments = pgTable("assignments", {
    internalId: internalId(),
    id: publicId(),
    courseInternalId: bigint("course_internal_id", { mode: "bigint" })
        .notNull().references(() => courses.internalId, { onDelete: "cascade" }),
    topicInternalId: bigint("topic_internal_id", { mode: "bigint" })
        .references(() => topics.internalId, { onDelete: "set null" }),
    title: text("title").notNull(),
    description: text("description"),
    // Labeled links such as Notes and Video for lectures.
    resources: jsonb("resources").$type<AssignmentResource[]>()
        .notNull().default(sql`'[]'::jsonb`),
    kind: text("kind", { enum: ASSIGNMENT_KINDS }).notNull(),
    startDate: timestamp("start_date", { withTimezone: true }),
    dueDate: timestamp("due_date", { withTimezone: true }),
    remindAtStart: boolean("remind_at_start").notNull().default(false),
    remindBefore: text("remind_before").$type<ReminderBefore>().array()
        .notNull().default(sql`'{24h}'`),
    // Hidden assignments stay visible to teachers but not students.
    hidden: boolean("hidden").notNull().default(false),
    // Course order for lists that have no due date (imported courses).
    position: integer("position").notNull().default(0),
}, (t) => [
    index("assignments_course_idx").on(t.courseInternalId),
    index("assignments_topic_idx").on(t.topicInternalId),
]);

export const assignmentTopicLinks = pgTable("assignment_topic_links", {
    assignmentInternalId: bigint("assignment_internal_id", { mode: "bigint" })
        .notNull().references(() => assignments.internalId, { onDelete: "cascade" }),
    topicInternalId: bigint("topic_internal_id", { mode: "bigint" })
        .notNull().references(() => topics.internalId, { onDelete: "cascade" }),
}, (t) => [
    primaryKey({ columns: [t.assignmentInternalId, t.topicInternalId] }),
    index("assignment_topic_links_topic_idx").on(t.topicInternalId),
]);

export const assignmentLectureLinks = pgTable("assignment_lecture_links", {
    assignmentInternalId: bigint("assignment_internal_id", { mode: "bigint" })
        .notNull().references(() => assignments.internalId, { onDelete: "cascade" }),
    lectureInternalId: bigint("lecture_internal_id", { mode: "bigint" })
        .notNull().references(() => assignments.internalId, { onDelete: "cascade" }),
}, (t) => [
    primaryKey({ columns: [t.assignmentInternalId, t.lectureInternalId] }),
    index("assignment_lecture_links_lecture_idx").on(t.lectureInternalId),
]);

export const assignmentReadingLinks = pgTable("assignment_reading_links", {
    assignmentInternalId: bigint("assignment_internal_id", { mode: "bigint" })
        .notNull().references(() => assignments.internalId, { onDelete: "cascade" }),
    readingInternalId: bigint("reading_internal_id", { mode: "bigint" })
        .notNull().references(() => assignments.internalId, { onDelete: "cascade" }),
}, (t) => [
    primaryKey({ columns: [t.assignmentInternalId, t.readingInternalId] }),
    index("assignment_reading_links_reading_idx").on(t.readingInternalId),
]);

export const assignmentProgress = pgTable("assignment_progress", {
    internalId: internalId(),
    id: publicId(),
    userInternalId: bigint("user_internal_id", { mode: "bigint" })
        .notNull().references(() => users.internalId, { onDelete: "cascade" }),
    assignmentInternalId: bigint("assignment_internal_id", { mode: "bigint" })
        .notNull().references(() => assignments.internalId, { onDelete: "cascade" }),
    state: text("state", { enum: ["incomplete", "complete"] }).notNull().default("incomplete"),
}, (t) => [
    unique("assignment_progress_user_assignment_key").on(t.userInternalId, t.assignmentInternalId),
]);

export const reminders = pgTable("reminders", {
    internalId: internalId(),
    id: publicId(),
    userInternalId: bigint("user_internal_id", { mode: "bigint" })
        .notNull().references(() => users.internalId, { onDelete: "cascade" }),
    assignmentInternalId: bigint("assignment_internal_id", { mode: "bigint" })
        .notNull().references(() => assignments.internalId, { onDelete: "cascade" }),
    fireAt: timestamp("fire_at", { withTimezone: true }).notNull(),
    status: text("status", { enum: ["pending", "sent", "cancelled"] }).notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
}, (t) => [
    index("reminders_fire_at_idx").on(t.fireAt),
    index("reminders_assignment_idx").on(t.assignmentInternalId),
    uniqueIndex("reminders_pending_user_assignment_fire_at_key")
        .on(t.userInternalId, t.assignmentInternalId, t.fireAt)
        .where(sql`${t.status} = 'pending'`),
]);

export const schema = {
    users, deviceTokens, courses, topics, enrollments, assignments, assignmentTopicLinks,
    assignmentLectureLinks, assignmentReadingLinks, assignmentProgress, reminders,
};


// ── Select types (rows coming back from the DB) ──────────────────────────
export type User = typeof users.$inferSelect;
export type DeviceToken = typeof deviceTokens.$inferSelect;
export type Course = typeof courses.$inferSelect;
export type Topic = typeof topics.$inferSelect;
export type Enrollment = typeof enrollments.$inferSelect;
export type Assignment = typeof assignments.$inferSelect;
export type AssignmentProgress = typeof assignmentProgress.$inferSelect;
export type Reminder = typeof reminders.$inferSelect;

// ── Insert types (what you may pass to .values(...)) ─────────────────────
// Generated columns like internalId/id and columns with defaults are
// optional here, and unknown keys are rejected.
export type NewUser = typeof users.$inferInsert;
export type NewDeviceToken = typeof deviceTokens.$inferInsert;
export type NewCourse = typeof courses.$inferInsert;
export type NewTopic = typeof topics.$inferInsert;
export type NewEnrollment = typeof enrollments.$inferInsert;
export type NewAssignment = typeof assignments.$inferInsert;
export type NewAssignmentProgress = typeof assignmentProgress.$inferInsert;
export type NewReminder = typeof reminders.$inferInsert;

// ── Convenience unions (derived, so they can't drift from the schema) ────
export type APNsEnvironment = DeviceToken["environment"]; // "sandbox" | "production"
export type EnrollmentRole = Enrollment["role"];          // "teacher" | "student"
export type EnrollmentState = Enrollment["state"];        // "active" | "complete"
export type AssignmentKind = Assignment["kind"];          // "lecture" | "reading" | "homework" | "project" | "exam"
export type ProgressState = AssignmentProgress["state"];  // "incomplete" | "complete"
export type ReminderStatus = Reminder["status"];          // "pending" | "sent" | "cancelled"

// HTTP DTOs live in shared/model.ts; database rows and wire formats stay separate.