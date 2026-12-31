-- Unit numbers are derived from position, so titles store only the editable name.
-- Strip the generated "Unit N: " prefix from existing rows; skip rows that would
-- collide with another unit name in the same course.
BEGIN;

WITH candidates AS (
    SELECT
        internal_id,
        course_internal_id,
        btrim(regexp_replace(title, '^Unit\s+\d+:\s*', '', 'i')) AS new_title
    FROM units
    WHERE title ~* '^Unit\s+\d+:\s*'
)
UPDATE units u
SET title = c.new_title
FROM candidates c
WHERE u.internal_id = c.internal_id
  AND c.new_title <> ''
  AND NOT EXISTS (
      SELECT 1
      FROM units other
      WHERE other.course_internal_id = u.course_internal_id
        AND other.internal_id <> u.internal_id
        AND lower(other.title) = lower(c.new_title)
  );

COMMIT;
