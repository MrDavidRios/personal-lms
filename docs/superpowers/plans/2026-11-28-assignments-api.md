# Assignments API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an assignments CRUD function whose create/edit paths schedule student push reminders chosen by the teacher.

**Architecture:** A new Hono function `functions/assignments/index.ts` mirrors `functions/courses/index.ts`. Reminder scheduling lives in a pure module (`functions/assignments/reminders.ts`) so it can be unit-tested without a database; the function calls it inside the same transaction that writes the assignment. The existing 30-minute sweep sends the rows unchanged.

**Tech Stack:** Bun, Hono, drizzle-orm (node-postgres) + raw `pg` queries, Neon Functions, `bun test`.

**Spec:** `docs/superpowers/specs/2026-11-28-assignments-api-design.md`

## Global Constraints

- Reminder options for `remind_before`: exactly `1w`, `3d`, `24h`, `1h` (7d, 3d, 24h, 1h before `due_date`).
- `start_date` is optional on every `kind` (`reading`, `homework`, `project`).
- `remindAtStart: true` requires `startDate`; any `remindBefore` entry requires `dueDate`; violations are 400.
- Omitted `remindBefore` on create defaults to `["24h"]`; explicit `[]` means none; no `dueDate` with the default produces no reminders (not an error).
- Reminders go to enrollments with `role = 'student'` and `state = 'active'` only. Fire times in the past are skipped.
- Request/response fields are camelCase; errors are `{ error: string }` with the same strings as courses where they overlap (`unknown user` 404, `bad id` 400, `not found` 404, `forbidden` 403).
- Follow `functions/courses/index.ts` conventions: `resolveUser`, `isUuid`, `app.onError`, `export default app`.

## Review Focus

- `dueDate` already in the past on create: assignment is created, zero reminders, 201 (not an error).
- `remindBefore` containing duplicates or unknown values (`["24h","24h"]`, `["2d"]`): duplicates collapse to one reminder; unknown values are 400.
- Unparseable date strings (`"tomorrow"`): 400, never a thrown 500.
- PATCH that clears `dueDate` while `remindBefore` is non-empty (or clears `startDate` while `remindAtStart` is true): validated against the merged result, so it is 400, not a silently dropped reminder.
- PATCH that changes only the title: pending reminders are left untouched (no cancel-and-recreate churn).
- A student in a course (or a `complete` enrollment) trying to write: 403 / 404 respectively, and a course with zero students: assignment created with zero reminders.

---

### Task 1: Fix course PATCH `RETURNING` typo

**Files:**
- Modify: `functions/courses/index.ts` (the `RETURNING internal_id, id, title, descrip  tion` line in `PATCH /courses/:id`)

**Interfaces:**
- Produces: nothing new.

- [ ] **Step 1: Change `descrip  tion` to `description` in the `RETURNING` clause.**
- [ ] **Step 2: Verify** with `grep -n "descrip  tion" functions/courses/index.ts`; expected: no output.
- [ ] **Step 3: Commit** — `fix: courses PATCH RETURNING typo`

### Task 2: Migration and schema for start date and reminder options

**Files:**
- Create: `src/db/migrations/0003_assignment_reminder_options.sql`
- Modify: `src/db/schema.ts` (`assignments` table, `PublicAssignment` type, `ReminderBefore` union)

**Interfaces:**
- Produces, in `src/db/schema.ts`:
  - columns `assignments.startDate: timestamp | null`, `assignments.remindAtStart: boolean` (default false), `assignments.remindBefore: ("1w"|"3d"|"24h"|"1h")[]` (default `{24h}`)
  - `export type ReminderBefore = "1w" | "3d" | "24h" | "1h"`
  - `export type PublicAssignment = Pick<Assignment, "id" | "title" | "description" | "link" | "kind" | "startDate" | "dueDate" | "remindAtStart" | "remindBefore">`

- [ ] **Step 1: Write the migration** in the style of `0002` (BEGIN/COMMIT, `ALTER TABLE assignments ADD COLUMN ...`): `start_date timestamptz`, `remind_at_start boolean NOT NULL DEFAULT false`, `remind_before text[] NOT NULL DEFAULT '{24h}'` with a CHECK that it is contained in `ARRAY['1w','3d','24h','1h']`.
- [ ] **Step 2: Mirror the columns in `src/db/schema.ts`.** Use `text("remind_before").array().$type<ReminderBefore[]>().notNull().default(sql\`'{24h}'\`)`; add `ReminderBefore` and `PublicAssignment` next to the other derived types.
- [ ] **Step 3: Verify** with `bunx tsc --noEmit -p .`; expected: exits 0.
- [ ] **Step 4: Commit** — `feat: assignment start date and reminder option columns`

### Task 3: Pure reminder scheduling and validation module

**Files:**
- Create: `functions/assignments/reminders.ts`
- Test: `functions/assignments/reminders.test.ts`

**Interfaces:**
- Consumes: `ReminderBefore` from Task 2.
- Produces, in `functions/assignments/reminders.ts`:
  - `export const REMINDER_OFFSETS_MS: Record<ReminderBefore, number>`
  - `export type ReminderOptions = { startDate: Date | null; dueDate: Date | null; remindAtStart: boolean; remindBefore: ReminderBefore[] }`
  - `export function parseDate(value: unknown): Date | null | undefined` — `undefined` for invalid input, `null` for explicit `null`, `Date` otherwise (ISO-8601 strings only)
  - `export function parseRemindBefore(value: unknown): ReminderBefore[] | undefined` — `undefined` if not an array of known values; de-duplicated
  - `export function validateOptions(o: ReminderOptions): string | null` — returns the error message (`"remindAtStart requires startDate"` / `"remindBefore requires dueDate"`) or null
  - `export function computeFireTimes(o: ReminderOptions, now: Date): Date[]` — sorted ascending, de-duplicated, past times removed

- [ ] **Step 1: Write failing tests** in `reminders.test.ts` (`bun:test`):
  - `computeFireTimes` with due in 10 days and `["1w","3d","24h","1h"]` returns four times at exactly due−7d, −3d, −24h, −1h.
  - With due in 2 days and `["1w","3d","24h"]` returns only the due−24h time (past ones dropped).
  - `remindAtStart` with a future `startDate` adds that time; with a past `startDate` adds nothing.
  - `remindBefore: ["24h","24h"]` through `parseRemindBefore` yields `["24h"]`; `["2d"]` yields `undefined`.
  - `parseDate("tomorrow")` is `undefined`; `parseDate(null)` is `null`; `parseDate("2026-12-01T10:00:00Z")` is that `Date`.
  - `validateOptions` returns the exact messages above for `remindAtStart` without `startDate` and for non-empty `remindBefore` without `dueDate`, and `null` for `remindBefore: []` without `dueDate`.
- [ ] **Step 2: Run** `bun test functions/assignments/reminders.test.ts`; expected: FAIL (module not found).
- [ ] **Step 3: Implement the exports above.** `REMINDER_OFFSETS_MS` values: `1w` 7·24h, `3d` 3·24h, `24h` 24h, `1h` 1h in milliseconds. `parseDate` rejects non-strings and `Invalid Date`.
- [ ] **Step 4: Run** the same command; expected: PASS.
- [ ] **Step 5: Commit** — `feat: pure reminder scheduling for assignments`

### Task 4: Assignments function and registration

**Files:**
- Create: `functions/assignments/index.ts`
- Modify: `neon.ts` (add `assignments: { name: "Assignments", source: "./functions/assignments/index.ts" }` after `courses`)

**Interfaces:**
- Consumes: `resolveUser`, `isUuid` from `functions/utils.ts`; `assignments`, `enrollments`, `reminders`, `PublicAssignment` from `src/db/schema.ts`; everything exported from `reminders.ts` in Task 3.
- Produces: HTTP routes per the spec; internal helpers in the same file:
  - `toPublic(row: Assignment): PublicAssignment`
  - `loadCourseForUser(userInternalId: bigint, courseId: string)` → course row plus `role`, or null (same query shape as courses, `state = 'active'`)
  - `loadAssignmentForUser(userInternalId: bigint, id: string)` → assignment plus `role`, or null
  - `replaceReminders(tx: Tx, assignment: Assignment, now: Date): Promise<void>` — cancels the assignment's `pending` reminders (`status = 'cancelled'`), then inserts one `pending` reminder per fire time per active student

- [ ] **Step 1: Implement routes.**
  - `POST /courses/:courseId/assignments`: body `{ username, title, kind, description?, link?, startDate?, dueDate?, remindAtStart?, remindBefore? }`. Teacher only. Validate `title` (non-empty), `kind` (one of three), dates via `parseDate`, `remindBefore` via `parseRemindBefore`, then `validateOptions`. In one `db.transaction`: insert, then `replaceReminders`. Return 201 with `toPublic`.
  - `GET /courses/:courseId/assignments` ordered by `due_date ASC NULLS LAST, title ASC`, and `GET /assignments/:id`: any active member.
  - `PATCH /assignments/:id`: teacher only; partial update of the same fields; build the merged `ReminderOptions` from the stored row plus the patch and run `validateOptions` on it. Call `replaceReminders` only if `startDate`, `dueDate`, `remindAtStart` or `remindBefore` is in the patch. `description: null` and `link: null` clear them.
  - `DELETE /assignments/:id`: teacher only, 204 (reminders cascade).
  - `app.onError` identical to courses with the log label `assignments function failed`.
- [ ] **Step 2: Register** the function in `neon.ts`.
- [ ] **Step 3: Verify** with `bunx tsc --noEmit -p .` (expected exit 0) and `bun test` (expected: Task 3 tests pass).
- [ ] **Step 4: Manual smoke test, if `DATABASE_URL` is available**: create a course and a student, POST an assignment due in 3 days with `remindBefore: ["24h","1h"]`, and confirm two `pending` reminders exist for the student and none for the teacher; PATCH the title only and confirm the reminder ids are unchanged; PATCH `dueDate` and confirm the old ones are `cancelled` and new ones `pending`. If no database is reachable, say so rather than claiming this passed.
- [ ] **Step 5: Commit** — `feat: assignments API with scheduled student reminders`

---

## Self-review notes

- Spec coverage: routes, fix, columns, rules (defaults, past times, merged validation, teacher-only, student-only recipients), non-goals untouched — all mapped to tasks 1–4.
- Names consistent across tasks: `ReminderBefore`, `ReminderOptions`, `computeFireTimes`, `replaceReminders`, `PublicAssignment`.
- Task 4's route bodies are not written out; the signatures and the Review Focus tests above are what decide them. The only DB-dependent behavior is covered by the manual smoke test.
