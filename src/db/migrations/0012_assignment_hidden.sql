-- Teachers can hide assignments from students without deleting them.
ALTER TABLE assignments ADD COLUMN hidden boolean NOT NULL DEFAULT false;
