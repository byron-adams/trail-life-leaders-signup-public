-- Info-only troop events (HTT, campouts, service, etc.). No sign-up slots.
CREATE TABLE IF NOT EXISTS events (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  date               TEXT NOT NULL,
  end_date           TEXT,
  title              TEXT NOT NULL,
  kind               TEXT NOT NULL DEFAULT 'event',
  start_time         TEXT,
  end_time           TEXT,
  location           TEXT,
  connect_event_url  TEXT,
  notes              TEXT,
  source             TEXT,
  UNIQUE (date, title)
);
CREATE INDEX IF NOT EXISTS events_date ON events(date);
