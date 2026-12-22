-- Attendance at gigs (Auftritte): who was really there, for the yearly statistics.

-- Events can be marked as gig. Events that already carry the category "Auftritt" become gigs.
ALTER TABLE events ADD COLUMN is_gig INTEGER NOT NULL DEFAULT 0;
UPDATE events SET is_gig = 1
WHERE EXISTS (
  SELECT 1
    FROM json_each(CASE WHEN json_valid(events.categories) THEN events.categories ELSE '[]' END)
   WHERE lower(trim(json_each.value)) = 'auftritt'
);

-- NULL: attendance not recorded yet (which is not the same as "nobody was there").
ALTER TABLE events ADD COLUMN attendance_recorded_at TEXT;

-- Former members are deactivated instead of deleted, so their attendance stays in the statistics.
-- NULL: active.
ALTER TABLE users ADD COLUMN deactivated_at TEXT;

-- One row per member who was at the gig.
CREATE TABLE attendance (
  event_id    TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recorded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX attendance_user ON attendance(user_id);
