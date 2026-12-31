-- Make assignment positions unique within every course, preserving the order
-- they were listed in (due date first, then position/title). This repairs both
-- legacy all-zero courses and courses with any leftover duplicate positions.
WITH needs_renumber AS (
    SELECT course_internal_id
    FROM assignments
    GROUP BY course_internal_id
    HAVING COUNT(DISTINCT position) < COUNT(*)
),
ranked AS (
    SELECT
        internal_id,
        row_number() OVER (
            PARTITION BY course_internal_id
            ORDER BY due_date ASC NULLS LAST, position ASC, title ASC, internal_id ASC
        ) - 1 AS new_position
    FROM assignments
    WHERE course_internal_id IN (SELECT course_internal_id FROM needs_renumber)
)
UPDATE assignments a
SET position = r.new_position
FROM ranked r
WHERE a.internal_id = r.internal_id;
