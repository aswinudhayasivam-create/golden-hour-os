-- Golden Hour OS schema. Types chosen to map cleanly to PostgreSQL:
-- epoch-ms INTEGER -> timestamptz, 0/1 INTEGER -> boolean, JSON TEXT -> jsonb.
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('dispatch','hospital','admin')),
  hospital_id   TEXT
);

CREATE TABLE IF NOT EXISTS hospitals (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  -- Measured drive from the demo origin (data/routing/demo-corridor.csv), so REAL: 4.4 min
  -- is a measurement, not a rounded stand-in.
  eta_minutes REAL NOT NULL,
  x           INTEGER,
  y           INTEGER
);

CREATE TABLE IF NOT EXISTS hospital_capability (
  hospital_id       TEXT PRIMARY KEY REFERENCES hospitals(id),
  -- Capability is three-state, never a boolean: 'yes', 'no' or 'unverified'.
  -- 'unverified' means no public confirmation was found either way, which is not 'no'.
  trauma_surgeon    TEXT NOT NULL DEFAULT 'unverified' CHECK (trauma_surgeon IN ('yes','no','unverified')),
  ct                TEXT NOT NULL DEFAULT 'unverified' CHECK (ct IN ('yes','no','unverified')),
  icu_beds          INTEGER NOT NULL DEFAULT 0,
  ventilators       INTEGER NOT NULL DEFAULT 0,
  last_confirmed_at INTEGER NOT NULL,
  last_confirmed_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS blood_stock (
  hospital_id TEXT NOT NULL REFERENCES hospitals(id),
  blood_group TEXT NOT NULL,
  units       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (hospital_id, blood_group)
);

CREATE TABLE IF NOT EXISTS ambulances (
  id          TEXT PRIMARY KEY,
  eta_minutes INTEGER NOT NULL,
  status      TEXT NOT NULL,
  x           INTEGER,
  y           INTEGER
);

CREATE TABLE IF NOT EXISTS incidents (
  id                  TEXT PRIMARY KEY,
  detected_at         INTEGER NOT NULL,
  qr_opened_at        INTEGER,
  location            TEXT,
  mechanism           TEXT,
  patient_age         TEXT,
  blood_group         TEXT,
  status              TEXT NOT NULL,
  ambulance_id        TEXT,
  destination_id      TEXT,
  destination_pending INTEGER NOT NULL DEFAULT 0,
  guide_steps_done    INTEGER NOT NULL DEFAULT 0,
  override_reason     TEXT,
  guidance_seconds    REAL,
  decision_seconds    REAL,
  qr_token            TEXT UNIQUE,
  -- Optional case origin and the measured routing set for it. Null on a demo incident.
  origin_lat          REAL,
  origin_lon          REAL,
  origin_label        TEXT,
  routing_set         TEXT,
  case_ref            TEXT,
  freshness_basis     TEXT,
  created_at          INTEGER NOT NULL,
  extra_ambulance     INTEGER NOT NULL DEFAULT 0,
  extra_ambulance_id  TEXT
);

CREATE TABLE IF NOT EXISTS triage (
  incident_id TEXT PRIMARY KEY REFERENCES incidents(id),
  eye         INTEGER NOT NULL,
  verbal      INTEGER NOT NULL,
  motor       INTEGER NOT NULL,
  score       INTEGER NOT NULL,
  severity    TEXT NOT NULL,
  red_flags   TEXT NOT NULL,
  answers     TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS routing_decisions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_id    TEXT NOT NULL,
  decided_at     INTEGER NOT NULL,
  blocked        INTEGER NOT NULL,
  destination_id TEXT,
  evaluated      TEXT NOT NULL,
  how            TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pre_alerts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_id TEXT NOT NULL,
  hospital_id TEXT NOT NULL,
  how         TEXT NOT NULL,
  status      TEXT NOT NULL,
  at          INTEGER NOT NULL,
  atmist      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS alerts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_id TEXT NOT NULL,
  type        TEXT NOT NULL,
  text        TEXT NOT NULL,
  at          INTEGER NOT NULL,
  UNIQUE (incident_id, type)
);

CREATE TABLE IF NOT EXISTS escalations (
  incident_id TEXT PRIMARY KEY,
  started_at  INTEGER NOT NULL,
  deadline_ms INTEGER NOT NULL,
  status      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      INTEGER NOT NULL,
  role    TEXT,
  call    TEXT,
  summary TEXT
);

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);
