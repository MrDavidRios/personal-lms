-- Course topics group assignments. Topic names may repeat across courses, but
-- must be unique (case-insensitively) within one course.
--
-- assignment_reading_links associates a non-reading assignment with readings in
-- the same course. Both sides are assignments, so deleting either removes the
-- link. The self-link check prevents an assignment pointing at itself.

BEGIN;

CREATE TABLE IF NOT EXISTS topics (
    internal_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id                  uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    course_internal_id  bigint NOT NULL REFERENCES courses(internal_id) ON DELETE CASCADE,
    title               text NOT NULL,
    position            integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS topics_course_position_idx
    ON topics (course_internal_id, position);

CREATE UNIQUE INDEX IF NOT EXISTS topics_course_title_key
    ON topics (course_internal_id, lower(title));

ALTER TABLE assignments
    ADD COLUMN IF NOT EXISTS topic_internal_id bigint
        REFERENCES topics(internal_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS assignments_topic_idx
    ON assignments (topic_internal_id);

CREATE TABLE IF NOT EXISTS assignment_reading_links (
    assignment_internal_id bigint NOT NULL REFERENCES assignments(internal_id) ON DELETE CASCADE,
    reading_internal_id    bigint NOT NULL REFERENCES assignments(internal_id) ON DELETE CASCADE,
    PRIMARY KEY (assignment_internal_id, reading_internal_id),
    CHECK (assignment_internal_id <> reading_internal_id)
);

CREATE INDEX IF NOT EXISTS assignment_reading_links_reading_idx
    ON assignment_reading_links (reading_internal_id);

COMMIT;
