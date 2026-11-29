-- Optional start date, and which reminders the teacher wants students to get.
-- remind_before holds offsets before due_date: 1w, 3d, 24h, 1h.

BEGIN;

ALTER TABLE assignments
    ADD COLUMN IF NOT EXISTS start_date timestamptz,
    ADD COLUMN IF NOT EXISTS remind_at_start boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS remind_before text[] NOT NULL DEFAULT '{24h}'
        CHECK (remind_before <@ ARRAY['1w', '3d', '24h', '1h']);

COMMIT;
