-- Readings are informational children of lectures, homework, and projects.
-- They keep no schedule, reminders, topic, or progress of their own: completion
-- rolls up with the parent that links them.
--
-- Existing reading assignments keep their row (and links) but drop the fields
-- that only make sense for standalone assignments.

BEGIN;

UPDATE assignments
   SET start_date = NULL,
       due_date = NULL,
       remind_at_start = false,
       remind_before = '{}'::text[],
       topic_internal_id = NULL
 WHERE kind = 'reading';

UPDATE reminders
   SET status = 'cancelled'
 WHERE status = 'pending'
   AND assignment_internal_id IN (SELECT internal_id FROM assignments WHERE kind = 'reading');

DELETE FROM assignment_progress
 WHERE assignment_internal_id IN (SELECT internal_id FROM assignments WHERE kind = 'reading');

COMMIT;
