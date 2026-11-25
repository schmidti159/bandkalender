-- A single counter that increases with every change to shared data (events, RSVPs, members).
-- Open browser tabs poll it cheaply and reload the calendar only when it changed.
CREATE TABLE app_state (
  key   TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);
INSERT INTO app_state (key, value) VALUES ('version', 0);
