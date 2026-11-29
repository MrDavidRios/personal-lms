BEGIN;

DELETE FROM reminders AS r
WHERE r.status = 'pending'
  AND EXISTS (
      SELECT 1
      FROM reminders AS keep
      WHERE keep.status = 'pending'
        AND keep.user_internal_id = r.user_internal_id
        AND keep.assignment_internal_id = r.assignment_internal_id
        AND keep.fire_at = r.fire_at
        AND keep.internal_id < r.internal_id
  );

CREATE UNIQUE INDEX IF NOT EXISTS reminders_pending_user_assignment_fire_at_key
    ON reminders (user_internal_id, assignment_internal_id, fire_at)
    WHERE status = 'pending';

COMMIT;
