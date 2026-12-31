-- Course thumbnails: an absolute image URL, usually extracted from the OCW
-- course image during import and editable by a teacher.

BEGIN;

ALTER TABLE courses
    ADD COLUMN IF NOT EXISTS thumbnail_url text;

COMMIT;
