import { round } from "../shared/analytics";

/**
 * Ensures the D1 tables exist (idempotent) so fresh local environments work even before manual migration.
 */
export async function ensureSchema(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS yards (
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
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS hives (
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
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS telemetry (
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
    )`),
    db.prepare(
      `CREATE INDEX IF NOT EXISTS idx_telemetry_hive_time ON telemetry (hive_id, recorded_at)`
    ),
    db.prepare(`CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL,
      last_used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`),
  ]);
}

function daysAgoIso(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
}

function pseudoNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * Seeds a realistic commercial pollination operation (3 orchard yards, 9 hives, 10 days of 3-hourly telemetry).
 */
export async function seedDemoData(db: D1Database, reset = false): Promise<{
  yards: number;
  hives: number;
  readings: number;
}> {
  await ensureSchema(db);

  if (reset) {
    await db.batch([
      db.prepare("DELETE FROM telemetry"),
      db.prepare("DELETE FROM hives"),
      db.prepare("DELETE FROM yards"),
    ]);
  } else {
    const existing = await db.prepare("SELECT COUNT(*) as count FROM yards").first<{ count: number }>();
    if (existing && existing.count > 0) {
      const h = await db.prepare("SELECT COUNT(*) as count FROM hives").first<{ count: number }>();
      const t = await db.prepare("SELECT COUNT(*) as count FROM telemetry").first<{ count: number }>();
      return { yards: existing.count, hives: h?.count ?? 0, readings: t?.count ?? 0 };
    }
  }

  const yards = [
    {
      id: "yard-sunraysia-almond",
      name: "Sunraysia Almond Block 4B",
      grower_name: "Murray Valley Orchards Pty Ltd",
      crop_type: "Almonds (Nonpareil / Carmel)",
      region: "Mildura, VIC",
      lat: -34.208,
      lng: 142.131,
      contracted_hives: 4,
      rate_per_hive: 245,
      bloom_start: daysAgoIso(10),
      bloom_end: daysAgoIso(-11),
      target_flight_hours: 65,
      notes: "North irrigation track placement; minimum 8-frame colony strength grade.",
    },
    {
      id: "yard-riverina-avocado",
      name: "Riverina Hass Avocado Terrace",
      grower_name: "Murrumbidgee Groves",
      crop_type: "Hass Avocados",
      region: "Griffith, NSW",
      lat: -34.289,
      lng: 146.045,
      contracted_hives: 3,
      rate_per_hive: 210,
      bloom_start: daysAgoIso(10),
      bloom_end: daysAgoIso(-14),
      target_flight_hours: 58,
      notes: "Watch afternoon westerly gusts; supplemental water troughs placed on east berm.",
    },
    {
      id: "yard-goulburn-apple",
      name: "Goulburn Valley Pink Lady Orchard",
      grower_name: "Shepparton Heritage Fruit",
      crop_type: "Apples (Pink Lady / Gala)",
      region: "Shepparton, VIC",
      lat: -36.383,
      lng: 145.398,
      contracted_hives: 2,
      rate_per_hive: 185,
      bloom_start: daysAgoIso(10),
      bloom_end: daysAgoIso(-8),
      target_flight_hours: 52,
      notes: "Cool mornings — track post-10am flight windows closely.",
    },
  ];

  const hives: Array<{
    id: string;
    yard_id: string;
    label: string;
    sensor_source: string;
    queen_year: number;
    frames_of_bees: number;
    last_varroa_treatment_date: string;
    baseline_mite_pct: number;
    profile: "strong_flow" | "steady" | "swarm" | "chilled_brood" | "dearth" | "varroa_high";
  }> = [
    {
      id: "HIVE-AL-01",
      yard_id: "yard-sunraysia-almond",
      label: "Almond Row 4 — Scale #01",
      sensor_source: "lorawan",
      queen_year: 2026,
      frames_of_bees: 10,
      last_varroa_treatment_date: daysAgoIso(22),
      baseline_mite_pct: 0.45,
      profile: "strong_flow",
    },
    {
      id: "HIVE-AL-02",
      yard_id: "yard-sunraysia-almond",
      label: "Almond Row 4 — Scale #02",
      sensor_source: "broodminder",
      queen_year: 2026,
      frames_of_bees: 9.5,
      last_varroa_treatment_date: daysAgoIso(25),
      baseline_mite_pct: 0.5,
      profile: "strong_flow",
    },
    {
      id: "HIVE-AL-03",
      yard_id: "yard-sunraysia-almond",
      label: "Almond Row 8 — Scale #03",
      sensor_source: "lorawan",
      queen_year: 2025,
      frames_of_bees: 8.5,
      last_varroa_treatment_date: daysAgoIso(35),
      baseline_mite_pct: 0.55,
      profile: "swarm",
    },
    {
      id: "HIVE-AL-04",
      yard_id: "yard-sunraysia-almond",
      label: "Almond Row 8 — Scale #04",
      sensor_source: "webhook",
      queen_year: 2025,
      frames_of_bees: 8.0,
      last_varroa_treatment_date: daysAgoIso(28),
      baseline_mite_pct: 0.5,
      profile: "steady",
    },
    {
      id: "HIVE-AV-01",
      yard_id: "yard-riverina-avocado",
      label: "Avocado East — Scale #01",
      sensor_source: "lorawan",
      queen_year: 2026,
      frames_of_bees: 9.0,
      last_varroa_treatment_date: daysAgoIso(19),
      baseline_mite_pct: 0.4,
      profile: "strong_flow",
    },
    {
      id: "HIVE-AV-02",
      yard_id: "yard-riverina-avocado",
      label: "Avocado Mid — Scale #02",
      sensor_source: "broodminder",
      queen_year: 2024,
      frames_of_bees: 6.5,
      last_varroa_treatment_date: daysAgoIso(86),
      baseline_mite_pct: 0.7,
      profile: "varroa_high",
    },
    {
      id: "HIVE-AV-03",
      yard_id: "yard-riverina-avocado",
      label: "Avocado West — Scale #03",
      sensor_source: "webhook",
      queen_year: 2024,
      frames_of_bees: 5.5,
      last_varroa_treatment_date: daysAgoIso(40),
      baseline_mite_pct: 0.6,
      profile: "chilled_brood",
    },
    {
      id: "HIVE-AP-01",
      yard_id: "yard-goulburn-apple",
      label: "Apple Block C — Scale #01",
      sensor_source: "lorawan",
      queen_year: 2026,
      frames_of_bees: 9.0,
      last_varroa_treatment_date: daysAgoIso(30),
      baseline_mite_pct: 0.5,
      profile: "steady",
    },
    {
      id: "HIVE-AP-02",
      yard_id: "yard-goulburn-apple",
      label: "Apple Block C — Scale #02",
      sensor_source: "csv",
      queen_year: 2025,
      frames_of_bees: 7.0,
      last_varroa_treatment_date: daysAgoIso(62),
      baseline_mite_pct: 0.65,
      profile: "dearth",
    },
  ];

  const yardStmts = yards.map((y) =>
    db
      .prepare(
        `INSERT INTO yards (id, name, grower_name, crop_type, region, lat, lng, contracted_hives, rate_per_hive, bloom_start, bloom_end, target_flight_hours, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        y.id,
        y.name,
        y.grower_name,
        y.crop_type,
        y.region,
        y.lat,
        y.lng,
        y.contracted_hives,
        y.rate_per_hive,
        y.bloom_start,
        y.bloom_end,
        y.target_flight_hours,
        y.notes
      )
  );

  const hiveStmts = hives.map((h) =>
    db
      .prepare(
        `INSERT INTO hives (id, yard_id, label, sensor_source, queen_year, frames_of_bees, last_varroa_treatment_date, baseline_mite_pct)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        h.id,
        h.yard_id,
        h.label,
        h.sensor_source,
        h.queen_year,
        h.frames_of_bees,
        h.last_varroa_treatment_date,
        h.baseline_mite_pct
      )
  );

  await db.batch([...yardStmts, ...hiveStmts]);

  // Generate 10 days of 3-hourly readings (80 points per hive = 720 rows total)
  const nowMs = Date.now();
  const totalSteps = 80; // 10 days * 8 readings/day
  const stepMs = 3 * 3600_000;
  let totalReadings = 0;

  for (let hIdx = 0; hIdx < hives.length; hIdx++) {
    const h = hives[hIdx];
    const baseWeight = 36 + (hIdx % 4) * 3.2;
    const stmts: D1PreparedStatement[] = [];

    for (let s = 0; s < totalSteps; s++) {
      const tsMs = nowMs - (totalSteps - 1 - s) * stepMs;
      const dt = new Date(tsMs);
      const hour = dt.getUTCHours();
      const dayFrac = s / 8;
      const noise = pseudoNoise((hIdx + 1) * 1000 + s);

      // Realistic diurnal ambient temperature & wind by region
      const regionOffset = h.yard_id.includes("goulburn") ? -2.8 : h.yard_id.includes("riverina") ? 0.8 : 1.5;
      const diurnal = Math.sin(((hour - 4) / 24) * Math.PI * 2);
      const ambientTemp = round(18.5 + regionOffset + diurnal * 6.5 + noise * 1.1, 1);
      const windyDay = Math.floor(dayFrac) === 4 || Math.floor(dayFrac) === 7;
      const rainyDay = Math.floor(dayFrac) === 6 && hour >= 6 && hour <= 15;
      const windKmh = round(
        Math.max(2, (windyDay ? 22 : 10) + diurnal * 4 + Math.abs(noise) * 5),
        1
      );
      const rainMm = rainyDay ? round(0.8 + Math.abs(noise) * 1.4, 1) : 0;

      // Weight curve by biological profile
      let weight = baseWeight;
      let broodTemp = 34.9 + noise * 0.35;
      let humidity = 57 + noise * 4;
      let acousticHz = 240 + Math.abs(noise) * 35;

      // Forager departure dip midday (~0.45kg lighter at midday)
      const foragerDip = hour >= 9 && hour <= 16 && !rainyDay ? -0.42 : 0;

      if (h.profile === "strong_flow") {
        weight = baseWeight + dayFrac * 0.58 + foragerDip + noise * 0.08;
        broodTemp = 35.1 + noise * 0.28;
      } else if (h.profile === "steady") {
        weight = baseWeight + dayFrac * 0.14 + foragerDip + noise * 0.08;
        broodTemp = 34.7 + noise * 0.35;
      } else if (h.profile === "swarm") {
        // Swarm departure ~30h ago (step 70): sharp 1.9kg drop + temp/acoustic spike
        const swarmed = s >= 70;
        weight = baseWeight + dayFrac * 0.32 - (swarmed ? 1.95 : 0) + foragerDip + noise * 0.07;
        broodTemp = s === 69 || s === 70 ? 36.8 : 34.6 + noise * 0.4;
        acousticHz = s === 69 || s === 70 ? 460 : 255 + Math.abs(noise) * 30;
      } else if (h.profile === "chilled_brood") {
        // Brood temp drops steadily in the last 36 hours (queenlessness / chilled brood)
        weight = baseWeight - dayFrac * 0.08 + noise * 0.08;
        broodTemp = s >= 68 ? 30.6 - (s - 68) * 0.12 + noise * 0.4 : 34.4 + noise * 0.5;
        humidity = 68 + noise * 5;
      } else if (h.profile === "dearth") {
        weight = baseWeight - dayFrac * 0.36 + foragerDip * 0.5 + noise * 0.07;
        broodTemp = 34.1 + noise * 0.45;
      } else if (h.profile === "varroa_high") {
        weight = baseWeight + dayFrac * 0.06 + foragerDip * 0.6 + noise * 0.08;
        broodTemp = 33.7 + noise * 0.65;
      }

      stmts.push(
        db
          .prepare(
            `INSERT INTO telemetry (hive_id, recorded_at, weight_kg, brood_temp_c, ambient_temp_c, humidity_pct, wind_kmh, rain_mm, acoustic_hz, source)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            h.id,
            dt.toISOString(),
            round(weight, 2),
            round(broodTemp, 2),
            ambientTemp,
            round(humidity, 1),
            windKmh,
            rainMm,
            round(acousticHz, 0),
            h.sensor_source
          )
      );
      totalReadings++;
    }

    await db.batch(stmts);
  }

  return { yards: yards.length, hives: hives.length, readings: totalReadings };
}
