-- Track how many delivery attempts a reminder has had.

BEGIN;

ALTER TABLE reminders
    ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0);

COMMIT;
