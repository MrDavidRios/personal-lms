-- Course grouping is unit-based rather than topic-based. Rename the tables,
-- columns, indexes, and links in place so existing courses keep their data.

BEGIN;

ALTER TABLE topics RENAME TO units;
ALTER TABLE assignment_topic_links RENAME TO assignment_unit_links;
ALTER TABLE assignments RENAME COLUMN topic_internal_id TO unit_internal_id;

ALTER SEQUENCE IF EXISTS topics_internal_id_seq RENAME TO units_internal_id_seq;
ALTER TABLE units RENAME CONSTRAINT topics_pkey TO units_pkey;
ALTER TABLE units RENAME CONSTRAINT topics_id_key TO units_id_key;
ALTER TABLE assignment_unit_links RENAME CONSTRAINT assignment_topic_links_pkey TO assignment_unit_links_pkey;

ALTER INDEX IF EXISTS topics_course_position_idx RENAME TO units_course_position_idx;
ALTER INDEX IF EXISTS topics_course_title_key RENAME TO units_course_title_key;
ALTER INDEX IF EXISTS assignments_topic_idx RENAME TO assignments_unit_idx;
ALTER INDEX IF EXISTS assignment_topic_links_topic_idx RENAME TO assignment_unit_links_unit_idx;

COMMIT;
