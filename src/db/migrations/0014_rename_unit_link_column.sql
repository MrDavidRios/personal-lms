-- Finish renaming the assignment-unit link column and any remaining topic-named
-- constraints left by the rename in 0013.

BEGIN;

ALTER TABLE assignment_unit_links RENAME COLUMN topic_internal_id TO unit_internal_id;

ALTER TABLE assignments
    RENAME CONSTRAINT assignments_topic_internal_id_fkey TO assignments_unit_internal_id_fkey;

ALTER TABLE units
    RENAME CONSTRAINT topics_course_internal_id_fkey TO units_course_internal_id_fkey;
ALTER TABLE units
    RENAME CONSTRAINT topics_course_internal_id_not_null TO units_course_internal_id_not_null;
ALTER TABLE units
    RENAME CONSTRAINT topics_id_not_null TO units_id_not_null;
ALTER TABLE units
    RENAME CONSTRAINT topics_internal_id_not_null TO units_internal_id_not_null;
ALTER TABLE units
    RENAME CONSTRAINT topics_position_not_null TO units_position_not_null;
ALTER TABLE units
    RENAME CONSTRAINT topics_title_not_null TO units_title_not_null;

ALTER TABLE assignment_unit_links
    RENAME CONSTRAINT assignment_topic_links_assignment_internal_id_fkey TO assignment_unit_links_assignment_internal_id_fkey;
ALTER TABLE assignment_unit_links
    RENAME CONSTRAINT assignment_topic_links_assignment_internal_id_not_null TO assignment_unit_links_assignment_internal_id_not_null;
ALTER TABLE assignment_unit_links
    RENAME CONSTRAINT assignment_topic_links_topic_internal_id_fkey TO assignment_unit_links_unit_internal_id_fkey;
ALTER TABLE assignment_unit_links
    RENAME CONSTRAINT assignment_topic_links_topic_internal_id_not_null TO assignment_unit_links_unit_internal_id_not_null;

COMMIT;
