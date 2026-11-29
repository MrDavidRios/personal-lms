-- Optional start date, and which reminders the teacher wants students to get.
-- remind_before holds offsets before due_date: 1w, 3d, 24h, 1h.

BEGIN;

ALTER TABLE assignments
    ADD COLUMN start_date timestamptz,
    ADD COLUMN remind_at_start boolean NOT NULL DEFAULT false,
    ADD COLUMN remind_before text[] NOT NULL DEFAULT '{24h}'
        CHECK (remind_before <@ ARRAY['1w', '3d', '24h', '1h']);

COMMIT;
