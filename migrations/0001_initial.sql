-- HivePulse D1 Schema: Commercial Pollination & Hive Telemetry

CREATE TABLE IF NOT EXISTS yards (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  grower_name TEXT NOT NULL,
  crop_type TEXT NOT NULL,
  region TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  contracted_hives INTEGER NOT NULL DEFAULT 10,
  rate_per_hive REAL NOT NULL DEFAULT 220,
  bloom_start TEXT NOT NULL,
  bloom_end TEXT NOT NULL,
  target_flight_hours REAL NOT NULL DEFAULT 60,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hives (
  id TEXT PRIMARY KEY,
  yard_id TEXT NOT NULL,
  label TEXT NOT NULL,
  sensor_source TEXT NOT NULL DEFAULT 'webhook',
  queen_year INTEGER NOT NULL DEFAULT 2025,
  frames_of_bees REAL NOT NULL DEFAULT 8,
  last_varroa_treatment_date TEXT,
  baseline_mite_pct REAL NOT NULL DEFAULT 0.6,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (yard_id) REFERENCES yards(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS telemetry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hive_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  weight_kg REAL,
  brood_temp_c REAL,
  ambient_temp_c REAL,
  humidity_pct REAL,
  wind_kmh REAL,
  rain_mm REAL,
  acoustic_hz REAL,
  source TEXT NOT NULL DEFAULT 'webhook',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (hive_id) REFERENCES hives(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_telemetry_hive_time ON telemetry (hive_id, recorded_at);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  last_used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
