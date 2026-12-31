-- Labeled resource links on assignments. A lecture imported from OCW can
-- combine its Notes and Video materials as two modalities on one assignment.

BEGIN;

ALTER TABLE assignments
    ADD COLUMN IF NOT EXISTS resources jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMIT;
