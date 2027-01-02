-- Extra assignments stay visible to students but do not count toward course
-- progress or send reminders. Teachers mark them in the editor.
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS extra boolean NOT NULL DEFAULT false;
