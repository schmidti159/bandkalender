-- Short code per event for direct links (/termin/<code>, see web/eventLink.ts and worker/crypto.ts eventCode()):
-- 6 characters from an alphabet without look-alikes (no 0/o, 1/l/i). Not a secret: the links need a login.
ALTER TABLE events ADD COLUMN code TEXT;

-- Existing events get a random code. random() is evaluated per character and row.
UPDATE events SET code =
  substr('23456789abcdefghjkmnpqrstuvwxyz', (abs(random()) % 31) + 1, 1) ||
  substr('23456789abcdefghjkmnpqrstuvwxyz', (abs(random()) % 31) + 1, 1) ||
  substr('23456789abcdefghjkmnpqrstuvwxyz', (abs(random()) % 31) + 1, 1) ||
  substr('23456789abcdefghjkmnpqrstuvwxyz', (abs(random()) % 31) + 1, 1) ||
  substr('23456789abcdefghjkmnpqrstuvwxyz', (abs(random()) % 31) + 1, 1) ||
  substr('23456789abcdefghjkmnpqrstuvwxyz', (abs(random()) % 31) + 1, 1)
WHERE code IS NULL;

CREATE UNIQUE INDEX events_code ON events(code);
