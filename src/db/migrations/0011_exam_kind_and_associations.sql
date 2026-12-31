-- Adds the 'exam' assignment kind (covering quizzes and exams). Exams can be
-- associated with several course topics and with a set of lectures.

BEGIN;

ALTER TABLE assignments
    DROP CONSTRAINT IF EXISTS assignments_kind_check;

ALTER TABLE assignments
    ADD CONSTRAINT assignments_kind_check
    CHECK (kind IN ('reading', 'homework', 'project', 'lecture', 'exam'));

CREATE TABLE IF NOT EXISTS assignment_topic_links (
    assignment_internal_id bigint NOT NULL REFERENCES assignments(internal_id) ON DELETE CASCADE,
    topic_internal_id      bigint NOT NULL REFERENCES topics(internal_id) ON DELETE CASCADE,
    PRIMARY KEY (assignment_internal_id, topic_internal_id)
);

CREATE INDEX IF NOT EXISTS assignment_topic_links_topic_idx
    ON assignment_topic_links (topic_internal_id);

CREATE TABLE IF NOT EXISTS assignment_lecture_links (
    assignment_internal_id bigint NOT NULL REFERENCES assignments(internal_id) ON DELETE CASCADE,
    lecture_internal_id    bigint NOT NULL REFERENCES assignments(internal_id) ON DELETE CASCADE,
    PRIMARY KEY (assignment_internal_id, lecture_internal_id),
    CHECK (assignment_internal_id <> lecture_internal_id)
);

CREATE INDEX IF NOT EXISTS assignment_lecture_links_lecture_idx
    ON assignment_lecture_links (lecture_internal_id);

COMMIT;
