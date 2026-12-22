-- troop-leaders D1 schema. Safe to re-run (IF NOT EXISTS).
-- Times are ISO-8601 UTC text. Dates are YYYY-MM-DD (Thursdays).

CREATE TABLE IF NOT EXISTS leaders (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  name    TEXT NOT NULL,
  email   TEXT UNIQUE COLLATE NOCASE,   -- matched to the Cloudflare Access login email
  active  INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS meetings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  date        TEXT NOT NULL UNIQUE,      -- YYYY-MM-DD
  kind        TEXT NOT NULL DEFAULT 'meeting',  -- 'meeting' | 'court_of_honor' | 'no_meeting' | other plan value
  status      TEXT NOT NULL DEFAULT 'confirmed', -- 'proposed' if any role's plan is proposed, else 'confirmed'
  start_time  TEXT,                      -- e.g. '6:30 PM'
  end_time    TEXT,                      -- e.g. '8:00 PM'
  location    TEXT,
  notes       TEXT,
  connect_event_url TEXT,                -- Trail Life Connect event page (?tab=lessons)
  htt_title   TEXT,                      -- Hit the Trail night title (orange card); NULL = regular night
  no_meeting_title TEXT                  -- banner text for kind='no_meeting' (e.g. '🎄 No Meeting – Christmas Break'); NULL falls back to 'No Meeting'
);


-- One row per slot type per meeting: the plan (Branch & Step) and the minimum number of leaders.
CREATE TABLE IF NOT EXISTS roles (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id             INTEGER NOT NULL REFERENCES meetings(id),
  slot_type              TEXT NOT NULL,  -- 'lesson' | 'activity' | 'games' | 'ceremony' | ... (extensible)
  program_group          TEXT,           -- Woodland Trail | Navigators & Adventurers | Troop
  branch                 TEXT,
  step_number            TEXT,           -- may be blank or 'TBD'
  step_name              TEXT,
  connect_activity_name  TEXT,
  plan_status            TEXT NOT NULL DEFAULT 'confirmed',   slots_needed           INTEGER,        -- minimum; NULL = TBD. Leaders may add extras.
  plan_signup_note       TEXT,           -- plan's 'current signup' text when it is not a sign-up (e.g. "Rob's to fill", conflicts)
  source                 TEXT,
  notes                  TEXT,
  activity_plan_url      TEXT,           -- lesson role only: Connect getdoc link ("Download activity plan")
  helps_url              TEXT,           -- lesson role only: Connect getdoc link ("Download helps docs")
  UNIQUE (meeting_id, slot_type)
);

-- One row per individual leader position.
CREATE TABLE IF NOT EXISTS slots (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id        INTEGER NOT NULL REFERENCES meetings(id),
  role_id           INTEGER NOT NULL REFERENCES roles(id),
  role              TEXT NOT NULL,       -- copy of roles.slot_type
  leader_id         INTEGER REFERENCES leaders(id),  -- NULL = open
  claimed_at        TEXT,
  updated_at        TEXT,                -- set on every claim/un-claim (NULL = never touched)
  synced_at         TEXT,                -- set by the Connect sync; pending when NULL or older than updated_at
  synced_leader_id  INTEGER,             -- leader last written to Connect (so an un-claim knows whom to remove)
  sync_action       TEXT,                -- 'claim' | 'unclaim' (last change)
  historical        INTEGER NOT NULL DEFAULT 0,  -- 1 = imported SignUpGenius record: read-only, never synced
  historical_name   TEXT                 -- name as written on SignUpGenius
);
CREATE INDEX IF NOT EXISTS slots_meeting ON slots(meeting_id);
CREATE INDEX IF NOT EXISTS slots_role ON slots(role_id);

-- Result of each webhook POST (no names/emails, never the secret).
CREATE TABLE IF NOT EXISTS webhook_log (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  at           TEXT NOT NULL,
  meeting_ids  TEXT NOT NULL,
  status       INTEGER,
  error        TEXT
);

-- Info-only troop events (HTT, campouts, service, etc.). No sign-up slots.
-- Separate from meetings so an event can fall on the same date as a Thursday meeting.
CREATE TABLE IF NOT EXISTS events (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  date               TEXT NOT NULL,          -- YYYY-MM-DD (start date)
  end_date           TEXT,                   -- YYYY-MM-DD if multi-day; NULL or same as date otherwise
  title              TEXT NOT NULL,
  kind               TEXT NOT NULL DEFAULT 'event', -- 'hit_the_trail' | 'campout' | 'service' | 'court_of_honor' | 'event'
  start_time         TEXT,
  end_time           TEXT,
  location           TEXT,
  connect_event_url  TEXT,                   -- https://www.traillifeconnect.com/… only
  notes              TEXT,
  source             TEXT,
  UNIQUE (date, title)
);
CREATE INDEX IF NOT EXISTS events_date ON events(date);
