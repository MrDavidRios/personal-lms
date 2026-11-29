-- personal-lms: initial schema (derived from the ER sketch)
-- Convention: internal_id is the bigint PK used for joins; id is the public uuid
-- exposed to clients. Timestamps are timestamptz.

BEGIN;

-- ---------------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    internal_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id           uuid   NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    username     text   NOT NULL UNIQUE,
    time_zone    text   NOT NULL DEFAULT 'UTC'
);

-- ---------------------------------------------------------------------------
-- device_tokens  (APNs tokens, one row per device token)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS device_tokens (
    internal_id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id                 uuid   NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    user_internal_id   bigint NOT NULL REFERENCES users (internal_id) ON DELETE CASCADE,
    token              text   NOT NULL UNIQUE,
    environment        text   NOT NULL CHECK (environment IN ('sandbox', 'production')),
    last_seen_at       timestamptz NOT NULL DEFAULT now(),
    invalidated_at     timestamptz
);

CREATE INDEX IF NOT EXISTS device_tokens_user_idx ON device_tokens (user_internal_id);

-- ---------------------------------------------------------------------------
-- courses
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS courses (
    internal_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id           uuid   NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    title        text   NOT NULL,
    description  text
);

-- ---------------------------------------------------------------------------
-- enrollments  (user <-> course, with role and state)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS enrollments (
    internal_id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id                 uuid   NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    user_internal_id   bigint NOT NULL REFERENCES users (internal_id) ON DELETE CASCADE,
    course_internal_id bigint NOT NULL REFERENCES courses (internal_id) ON DELETE CASCADE,
    role               text   NOT NULL CHECK (role IN ('teacher', 'student')),
    state              text   NOT NULL CHECK (state IN ('active', 'complete')),
    CONSTRAINT enrollments_user_course_role_key
        UNIQUE (user_internal_id, course_internal_id, role)
);

CREATE INDEX IF NOT EXISTS enrollments_course_idx ON enrollments (course_internal_id);

-- ---------------------------------------------------------------------------
-- assignments  (belongs to a course; kind is reading | homework | project)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS assignments (
    internal_id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id                 uuid   NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    course_internal_id bigint NOT NULL REFERENCES courses (internal_id) ON DELETE CASCADE,
    title              text   NOT NULL,
    description        text,
    link               text,
    kind               text   NOT NULL CHECK (kind IN ('reading', 'homework', 'project')),
    due_date           timestamptz
);

CREATE INDEX IF NOT EXISTS assignments_course_idx ON assignments (course_internal_id);

-- ---------------------------------------------------------------------------
-- assignment_progress  (per user, per assignment)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS assignment_progress (
    internal_id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id                    uuid   NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    user_internal_id      bigint NOT NULL REFERENCES users (internal_id) ON DELETE CASCADE,
    assignment_internal_id bigint NOT NULL REFERENCES assignments (internal_id) ON DELETE CASCADE,
    state                 text   NOT NULL DEFAULT 'incomplete'
                          CHECK (state IN ('incomplete', 'complete')),
    CONSTRAINT assignment_progress_user_assignment_key
        UNIQUE (user_internal_id, assignment_internal_id)
);

-- ---------------------------------------------------------------------------
-- reminders  (scheduled push notifications for an assignment)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reminders (
    internal_id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id                     uuid   NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    user_internal_id       bigint NOT NULL REFERENCES users (internal_id) ON DELETE CASCADE,
    assignment_internal_id bigint NOT NULL REFERENCES assignments (internal_id) ON DELETE CASCADE,
    fire_at                timestamptz NOT NULL,
    status                 text   NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('pending', 'sent', 'cancelled'))
);

-- The notifier polls for due reminders; this keeps that scan cheap.
CREATE INDEX IF NOT EXISTS reminders_fire_at_idx ON reminders (fire_at);
CREATE INDEX IF NOT EXISTS reminders_assignment_idx ON reminders (assignment_internal_id);

COMMIT;
