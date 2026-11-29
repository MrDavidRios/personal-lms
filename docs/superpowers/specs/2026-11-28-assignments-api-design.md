# Assignments API (with reminders) — design

## Intent
Teachers manage assignments within a course, and students get push reminders
automatically. Nothing currently creates `reminders` rows; the 30-minute sweep
in `functions/reminders` only sends rows already due. This work adds the
assignments API and makes it the thing that schedules reminders.

## Goals
- New Hono function `functions/assignments/index.ts`, registered in `neon.ts`,
  following the conventions of `functions/courses/index.ts` (`username` lookup
  via `resolveUser`, enrollment check, `isUuid`, `onError`).
- Routes:
  - `GET /courses/:courseId/assignments` — any active member
  - `POST /courses/:courseId/assignments` — teacher
  - `GET /assignments/:id` — any active member
  - `PATCH /assignments/:id` — teacher, partial update
  - `DELETE /assignments/:id` — teacher (reminders cascade)
- Teachers choose which reminders students get, per assignment. Options are
  independent and may be combined.
- Fix the course PATCH bug: `descrip  tion` in the `RETURNING` clause of
  `functions/courses/index.ts`.

## Non-goals
- Reminders for students who enroll after an assignment exists (no enrollment
  endpoint yet).
- Different push wording per reminder type (needs a field on `reminders` and a
  change to the sweep; follow-up).
- `assignment_progress` rows (created lazily by a later "mark complete" endpoint).
- Custom reminder offsets beyond the four fixed ones.

## Data model (migration `0003`, plus `src/db/schema.ts`)
New columns on `assignments`:
- `start_date timestamptz` — optional, valid for any `kind`.
- `remind_at_start boolean NOT NULL DEFAULT false`
- `remind_before text[] NOT NULL DEFAULT '{24h}'` — subset of `1w`, `3d`, `24h`, `1h`
  (checked in the API; add a DB check constraint if practical).

## Reminder rules
- Reminder fire times: `start_date` if `remind_at_start`; `due_date` minus
  7d / 3d / 24h / 1h for each entry in `remind_before`.
- `remindAtStart: true` requires `startDate`. Any `remindBefore` entry requires
  `dueDate`. Violations return 400.
- Omitted `remindBefore` on create defaults to `["24h"]`; explicit `[]` means none.
  With no `dueDate`, the default produces no reminders rather than an error.
- One pending reminder per fire time per active student (enrollment role
  `student`, state `active`). Teachers get none.
- Fire times already in the past are skipped.
- Create inserts the assignment and its reminders in one transaction.
- Editing dates or options cancels pending reminders and recreates them in the
  same transaction. Sent reminders are untouched.

## Approaches considered
- **A (chosen): columns on `assignments`.** One migration, no joins, fits four
  fixed options.
- B: separate `assignment_reminder_rules` table. More flexible, but a table and
  join for four fixed choices.
- Rejected for scheduling: deriving reminders inside the sweep. It would change
  the sweep and turn `reminders` into a sent-log rather than a schedule.

## Left to the builder
Request/response field names (camelCase, matching courses), exact validation
messages, and the shape of the public assignment type (`PublicAssignment`).
Verification is a typecheck; there is no live database available to test against.
