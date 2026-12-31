-- Adds the 'lecture' assignment kind for imported lecture videos and notes,
-- records where a course came from (e.g. an MIT OpenCourseWare URL), and gives
-- assignments an explicit position so imported course order survives the
-- alphabetical tiebreak used for lists without due dates.
--
-- 0001 created the kind check inline, which Postgres names assignments_kind_check.

BEGIN;

ALTER TABLE courses
    ADD COLUMN IF NOT EXISTS source_url text;

ALTER TABLE assignments
    ADD COLUMN IF NOT EXISTS position integer NOT NULL DEFAULT 0;

ALTER TABLE assignments
    DROP CONSTRAINT IF EXISTS assignments_kind_check;

ALTER TABLE assignments
    ADD CONSTRAINT assignments_kind_check
    CHECK (kind IN ('reading', 'homework', 'project', 'lecture'));

COMMIT;
