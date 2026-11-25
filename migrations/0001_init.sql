-- Band calendar: initial schema

CREATE TABLE users (
  id                   TEXT PRIMARY KEY,
  username             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name         TEXT NOT NULL,
  password_algo        TEXT NOT NULL,
  password_hash        TEXT NOT NULL,
  password_salt        TEXT NOT NULL,
  password_iterations  INTEGER NOT NULL,
  is_admin             INTEGER NOT NULL DEFAULT 0,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  ics_token            TEXT NOT NULL UNIQUE,
  created_at           TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- Fields follow the iCalendar VEVENT (RFC 5545).
-- Timed events: start_at/end_at are ISO 8601 UTC timestamps.
-- All-day events: start_at/end_at are YYYY-MM-DD, end exclusive.
CREATE TABLE events (
  id          TEXT PRIMARY KEY,
  summary     TEXT NOT NULL,
  description TEXT,
  location    TEXT,
  url         TEXT,
  start_at    TEXT NOT NULL,
  end_at      TEXT NOT NULL,
  all_day     INTEGER NOT NULL DEFAULT 0,
  time_zone   TEXT NOT NULL DEFAULT 'Europe/Berlin',
  status      TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'TENTATIVE', 'CANCELLED')),
  categories  TEXT NOT NULL DEFAULT '[]',
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  sequence    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX events_start ON events(start_at);

CREATE TABLE rsvps (
  event_id   TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status     TEXT NOT NULL CHECK (status IN ('yes', 'no', 'maybe')),
  comment    TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE login_attempts (
  key          TEXT PRIMARY KEY,
  failures     INTEGER NOT NULL,
  window_start TEXT NOT NULL
);
