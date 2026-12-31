-- Resources replaces the single link field. Fold any existing link into
-- resources as a labeled resource before dropping the column.

BEGIN;

UPDATE assignments
SET resources = jsonb_build_array(
        jsonb_build_object('label', 'Resource', 'url', btrim(link))
    ) || resources
WHERE link IS NOT NULL
  AND btrim(link) <> ''
  AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(resources) AS item
      WHERE item->>'url' = btrim(link)
  );

ALTER TABLE assignments DROP COLUMN IF EXISTS link;

COMMIT;
