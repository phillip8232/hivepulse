import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  aggregateDailyPollination,
  analyzeHive,
  computeColonyStrengthFactor,
  round,
} from "../shared/analytics";
import { parseTelemetryCsv } from "../shared/csv";
import type {
  ApiKeySummary,
  HiveAnalyticsSummary,
  HiveRecord,
  OrchardBloomReport,
  TelemetryPoint,
  YardRecord,
  YardSummary,
} from "../shared/types";
import { generateApiKey, hashApiKey, verifyApiKey } from "./auth";
import { ensureSchema, seedDemoData } from "./seed";
import { fetchOpenMeteoHourly, type HourlyWeatherPoint } from "./weather";

const app = new Hono<{ Bindings: Env }>();

// Structured JSON request logging middleware
app.use("/api/*", async (c, next) => {
  const start = Date.now();
  await next();
  console.log(
    JSON.stringify({
      message: "api_request",
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      durationMs: Date.now() - start,
    })
  );
});

app.use("/api/*", cors());

// Ensure schema and initial demo seed exist (stateless check on read entrypoints)
app.use("/api/*", async (c, next) => {
  if (c.req.path !== "/api/v1/seed") {
    await seedDemoData(c.env.DB, false);
  }
  await next();
});

const createYardSchema = z.object({
  id: z.string().min(2).max(64).optional(),
  name: z.string().min(2).max(120),
  grower_name: z.string().min(2).max(120),
  crop_type: z.string().min(2).max(120),
  region: z.string().min(2).max(120),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  contracted_hives: z.number().int().min(1).max(10000).default(10),
  rate_per_hive: z.number().min(0).max(5000).default(220),
  bloom_start: z.string().min(8),
  bloom_end: z.string().min(8),
  target_flight_hours: z.number().min(1).max(1000).default(60),
  notes: z.string().max(500).optional().default(""),
});

const createHiveSchema = z.object({
  id: z.string().min(2).max(64),
  yard_id: z.string().min(2),
  label: z.string().min(2).max(120),
  sensor_source: z.string().default("webhook"),
  queen_year: z.number().int().min(2020).max(2030).default(2026),
  frames_of_bees: z.number().min(1).max(20).default(8),
  last_varroa_treatment_date: z.string().nullable().optional().default(null),
  baseline_mite_pct: z.number().min(0.1).max(15).default(0.6),
});

const telemetryItemSchema = z.object({
  hive_id: z.string().min(1),
  recorded_at: z.string().optional(),
  weight_kg: z.number().nullable().optional(),
  brood_temp_c: z.number().nullable().optional(),
  ambient_temp_c: z.number().nullable().optional(),
  humidity_pct: z.number().nullable().optional(),
  wind_kmh: z.number().nullable().optional(),
  rain_mm: z.number().nullable().optional(),
  acoustic_hz: z.number().nullable().optional(),
  source: z.string().optional(),
});

const ingestPayloadSchema = z.union([
  telemetryItemSchema,
  z.object({
    readings: z.array(telemetryItemSchema).min(1).max(500),
  }),
]);

async function loadAllHiveSummaries(db: D1Database): Promise<{
  yards: YardRecord[];
  hiveSummaries: HiveAnalyticsSummary[];
}> {
  const [yardsRes, hivesRes, telemetryRes] = await Promise.all([
    db.prepare("SELECT * FROM yards ORDER BY created_at DESC").all<YardRecord>(),
    db.prepare("SELECT * FROM hives ORDER BY id ASC").all<HiveRecord>(),
    db
      .prepare(
        `SELECT id, hive_id, recorded_at, weight_kg, brood_temp_c, ambient_temp_c,
                humidity_pct, wind_kmh, rain_mm, acoustic_hz, source
         FROM telemetry
         ORDER BY recorded_at ASC`
      )
      .all<TelemetryPoint>(),
  ]);

  const yards = yardsRes.results ?? [];
  const hives = hivesRes.results ?? [];
  const yardNameMap = new Map(yards.map((y) => [y.id, y.name]));

  const pointsByHive = new Map<string, TelemetryPoint[]>();
  for (const row of telemetryRes.results ?? []) {
    const arr = pointsByHive.get(row.hive_id) ?? [];
    arr.push(row);
    pointsByHive.set(row.hive_id, arr);
  }

  const hiveSummaries = hives.map((hive) =>
    analyzeHive(hive, pointsByHive.get(hive.id) ?? [], yardNameMap.get(hive.yard_id))
  );

  return { yards, hiveSummaries };
}

// Health check
app.get("/api/v1/health", async (c) => {
  const [y, h, t] = await Promise.all([
    c.env.DB.prepare("SELECT COUNT(*) as c FROM yards").first<{ c: number }>(),
    c.env.DB.prepare("SELECT COUNT(*) as c FROM hives").first<{ c: number }>(),
    c.env.DB.prepare("SELECT COUNT(*) as c FROM telemetry").first<{ c: number }>(),
  ]);
  return c.json({
    ok: true,
    service: "hivepulse",
    version: "1.0.0",
    counts: {
      yards: y?.c ?? 0,
      hives: h?.c ?? 0,
      telemetryReadings: t?.c ?? 0,
    },
  });
});

// Reset / re-seed demo dataset
app.post("/api/v1/seed", async (c) => {
  const result = await seedDemoData(c.env.DB, true);
  return c.json({ ok: true, seeded: result });
});

// List yards with computed summaries
app.get("/api/v1/yards", async (c) => {
  const { yards, hiveSummaries } = await loadAllHiveSummaries(c.env.DB);
  const summaries: YardSummary[] = yards.map((yard) => {
    const yardHives = hiveSummaries.filter((h) => h.hive.yard_id === yard.id);
    const active = yardHives.length;
    const avgHealth =
      active > 0
        ? Math.round(yardHives.reduce((s, h) => s + h.healthScore, 0) / active)
        : 0;
    const alertCount = yardHives.reduce((s, h) => s + h.alerts.length, 0);
    const criticalCount = yardHives.reduce(
      (s, h) => s + h.alerts.filter((a) => a.severity === "critical").length,
      0
    );
    const flows = yardHives
      .map((h) => h.weight.dailyNetFlowKg)
      .filter((v): v is number => v !== null);
    const avgFlow =
      flows.length > 0 ? round(flows.reduce((s, v) => s + v, 0) / flows.length, 2) : 0;
    const avgFlight7d =
      active > 0
        ? round(
            yardHives.reduce((s, h) => s + h.estimatedFlightHours7d, 0) / active,
            1
          )
        : 0;

    const status: YardSummary["status"] =
      criticalCount > 0 || avgHealth < 65
        ? "at_risk"
        : alertCount > 0 || avgHealth < 82
          ? "attention"
          : "on_track";

    return {
      ...yard,
      active_hives: active,
      avg_health_score: avgHealth,
      alert_count: alertCount,
      critical_count: criticalCount,
      avg_daily_flow_kg: avgFlow,
      estimated_flight_hours_7d: avgFlight7d,
      contract_value: round(yard.contracted_hives * yard.rate_per_hive, 0),
      status,
    };
  });

  return c.json({ yards: summaries });
});

// Create yard
app.post("/api/v1/yards", async (c) => {
  const body = await c.req.json();
  const parsed = createYardSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid yard payload", issues: parsed.error.issues }, 400);
  }
  const d = parsed.data;
  const id =
    d.id ??
    `yard-${d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 28)}-${crypto
      .randomUUID()
      .slice(0, 6)}`;

  await c.env.DB.prepare(
    `INSERT INTO yards (id, name, grower_name, crop_type, region, lat, lng, contracted_hives, rate_per_hive, bloom_start, bloom_end, target_flight_hours, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      d.name,
      d.grower_name,
      d.crop_type,
      d.region,
      d.lat,
      d.lng,
      d.contracted_hives,
      d.rate_per_hive,
      d.bloom_start,
      d.bloom_end,
      d.target_flight_hours,
      d.notes
    )
    .run();

  return c.json({ ok: true, id }, 201);
});

// Orchard Bloom Flight-Hour & Proof-of-Service Report
app.get("/api/v1/yards/:id/report", async (c) => {
  const yardId = c.req.param("id");
  const yard = await c.env.DB.prepare("SELECT * FROM yards WHERE id = ?")
    .bind(yardId)
    .first<YardRecord>();
  if (!yard) {
    return c.json({ error: "Yard not found" }, 404);
  }

  const hivesRes = await c.env.DB.prepare("SELECT * FROM hives WHERE yard_id = ? ORDER BY id ASC")
    .bind(yardId)
    .all<HiveRecord>();
  const hives = hivesRes.results ?? [];

  const hiveIds = hives.map((h) => h.id);
  const allPoints: TelemetryPoint[] = [];
  for (const hId of hiveIds) {
    const res = await c.env.DB.prepare(
      `SELECT id, hive_id, recorded_at, weight_kg, brood_temp_c, ambient_temp_c,
              humidity_pct, wind_kmh, rain_mm, acoustic_hz, source
       FROM telemetry WHERE hive_id = ? ORDER BY recorded_at ASC`
    )
      .bind(hId)
      .all<TelemetryPoint>();
    allPoints.push(...(res.results ?? []));
  }

  const pointsByHive = new Map<string, TelemetryPoint[]>();
  for (const p of allPoints) {
    const list = pointsByHive.get(p.hive_id) ?? [];
    list.push(p);
    pointsByHive.set(p.hive_id, list);
  }

  const hiveSummaries = hives.map((h) =>
    analyzeHive(h, pointsByHive.get(h.id) ?? [], yard.name)
  );

  // Average daily hive weight delta across yard hives
  const dailyWeightsByHive = new Map<string, Map<string, number[]>>();
  for (const p of allPoints) {
    if (p.weight_kg === null) continue;
    const day = p.recorded_at.slice(0, 10);
    const hm = dailyWeightsByHive.get(p.hive_id) ?? new Map<string, number[]>();
    const arr = hm.get(day) ?? [];
    arr.push(p.weight_kg);
    hm.set(day, arr);
    dailyWeightsByHive.set(p.hive_id, hm);
  }

  const dailyDeltaAccumulator = new Map<string, number[]>();
  for (const dayMap of dailyWeightsByHive.values()) {
    const sortedDays = Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([d, vals]) => ({
        day: d,
        avg: vals.reduce((s, v) => s + v, 0) / vals.length,
      }));
    for (let i = 1; i < sortedDays.length; i++) {
      const delta = sortedDays[i].avg - sortedDays[i - 1].avg;
      const list = dailyDeltaAccumulator.get(sortedDays[i].day) ?? [];
      list.push(delta);
      dailyDeltaAccumulator.set(sortedDays[i].day, list);
    }
  }
  const dailyWeightDeltas = new Map<string, number>();
  for (const [day, deltas] of dailyDeltaAccumulator.entries()) {
    dailyWeightDeltas.set(day, deltas.reduce((s, v) => s + v, 0) / deltas.length);
  }

  // Try Open-Meteo live weather for the yard coordinates; fall back to telemetry ambient readings
  let weatherSource: OrchardBloomReport["weatherSource"] = "open-meteo";
  let hourlyWeather = await fetchOpenMeteoHourly(yard.lat, yard.lng, 10);

  if (!hourlyWeather || hourlyWeather.length === 0) {
    weatherSource = "telemetry-fallback";
    // Synthesize hourly weather buckets from telemetry ambient sensors
    const bucket = new Map<string, { temps: number[]; winds: number[]; rains: number[] }>();
    for (const p of allPoints) {
      if (p.ambient_temp_c === null) continue;
      const key = p.recorded_at.slice(0, 13);
      const b = bucket.get(key) ?? { temps: [], winds: [], rains: [] };
      b.temps.push(p.ambient_temp_c);
      b.winds.push(p.wind_kmh ?? 10);
      b.rains.push(p.rain_mm ?? 0);
      bucket.set(key, b);
    }
    hourlyWeather = Array.from(bucket.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([hourKey, b]) => {
        const hour = Number(hourKey.slice(11, 13));
        const basePoint: HourlyWeatherPoint = {
          time: `${hourKey}:00`,
          tempC: b.temps.reduce((s, v) => s + v, 0) / b.temps.length,
          windKmh: b.winds.reduce((s, v) => s + v, 0) / b.winds.length,
          rainMm: b.rains.reduce((s, v) => s + v, 0) / b.rains.length,
          isDay: hour >= 6 && hour <= 19,
        };
        // Telemetry in demo is 3-hourly, expand across 3 hourly slots so daily hours align cleanly
        return [
          basePoint,
          { ...basePoint, time: `${hourKey.slice(0, 10)}T${String((hour + 1) % 24).padStart(2, "0")}:00`, isDay: (hour + 1) % 24 >= 6 && (hour + 1) % 24 <= 19 },
          { ...basePoint, time: `${hourKey.slice(0, 10)}T${String((hour + 2) % 24).padStart(2, "0")}:00`, isDay: (hour + 2) % 24 >= 6 && (hour + 2) % 24 <= 19 },
        ];
      });
  }

  const avgFrames =
    hives.length > 0
      ? round(hives.reduce((s, h) => s + h.frames_of_bees, 0) / hives.length, 1)
      : 8;
  const colonyStrengthFactor =
    hiveSummaries.length > 0
      ? round(
          hiveSummaries.reduce(
            (s, h) => s + computeColonyStrengthFactor(h.hive.frames_of_bees, h.brood.status),
            0
          ) / hiveSummaries.length,
          2
        )
      : 1.0;

  const dailyBreakdown = aggregateDailyPollination(
    hourlyWeather,
    colonyStrengthFactor,
    dailyWeightDeltas
  );

  const totalWeatherFlightHours = round(
    dailyBreakdown.reduce((s, d) => s + d.weatherFlightHours, 0),
    1
  );
  const totalEffectivePollinationHours = round(
    dailyBreakdown.reduce((s, d) => s + d.effectivePollinationHours, 0),
    1
  );
  const fulfillmentPct = round(
    Math.min(140, (totalEffectivePollinationHours / Math.max(1, yard.target_flight_hours)) * 100),
    1
  );
  const healthyHives = hiveSummaries.filter((h) => h.status === "healthy").length;
  const criticalHives = hiveSummaries.filter((h) => h.status === "critical").length;

  const grade: OrchardBloomReport["contractCompliance"]["grade"] =
    criticalHives === 0 && fulfillmentPct >= 85 && avgFrames >= 8
      ? "Verified Strong"
      : fulfillmentPct >= 60 && criticalHives <= 1
        ? "Meets Standard"
        : "Needs Inspection";

  const report: OrchardBloomReport = {
    yard,
    generatedAt: new Date().toISOString(),
    weatherSource,
    contractCompliance: {
      contractedHives: yard.contracted_hives,
      deployedActiveHives: hives.length,
      healthyHives,
      avgFramesOfBees: avgFrames,
      colonyStrengthFactor,
      totalWeatherFlightHours,
      totalEffectivePollinationHours,
      targetFlightHours: yard.target_flight_hours,
      fulfillmentPct,
      contractValue: round(yard.contracted_hives * yard.rate_per_hive, 0),
      grade,
    },
    dailyBreakdown,
    hives: hiveSummaries,
  };

  return c.json(report);
});

// List hives with live health analytics
app.get("/api/v1/hives", async (c) => {
  const yardFilter = c.req.query("yard_id");
  const { hiveSummaries } = await loadAllHiveSummaries(c.env.DB);
  const filtered = yardFilter
    ? hiveSummaries.filter((h) => h.hive.yard_id === yardFilter)
    : hiveSummaries;
  return c.json({ hives: filtered });
});

// Create hive
app.post("/api/v1/hives", async (c) => {
  const body = await c.req.json();
  const parsed = createHiveSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid hive payload", issues: parsed.error.issues }, 400);
  }
  const d = parsed.data;
  await c.env.DB.prepare(
    `INSERT OR REPLACE INTO hives (id, yard_id, label, sensor_source, queen_year, frames_of_bees, last_varroa_treatment_date, baseline_mite_pct)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      d.id,
      d.yard_id,
      d.label,
      d.sensor_source,
      d.queen_year,
      d.frames_of_bees,
      d.last_varroa_treatment_date,
      d.baseline_mite_pct
    )
    .run();

  return c.json({ ok: true, id: d.id }, 201);
});

// Hive detail + full telemetry series
app.get("/api/v1/hives/:id/telemetry", async (c) => {
  const hiveId = c.req.param("id");
  const hive = await c.env.DB.prepare("SELECT * FROM hives WHERE id = ?")
    .bind(hiveId)
    .first<HiveRecord>();
  if (!hive) {
    return c.json({ error: "Hive not found" }, 404);
  }
  const yard = await c.env.DB.prepare("SELECT name FROM yards WHERE id = ?")
    .bind(hive.yard_id)
    .first<{ name: string }>();

  const res = await c.env.DB.prepare(
    `SELECT id, hive_id, recorded_at, weight_kg, brood_temp_c, ambient_temp_c,
            humidity_pct, wind_kmh, rain_mm, acoustic_hz, source
     FROM telemetry WHERE hive_id = ? ORDER BY recorded_at ASC`
  )
    .bind(hiveId)
    .all<TelemetryPoint>();

  const points = res.results ?? [];
  const summary = analyzeHive(hive, points, yard?.name);
  return c.json({ summary, telemetry: points });
});

// JSON Webhook Ingestion (single or batch)
app.post("/api/v1/ingest", async (c) => {
  const auth = await verifyApiKey(c.env.DB, c.req.header("X-API-Key"));
  if (!auth.valid) {
    return c.json(
      { error: "Invalid or missing X-API-Key header. Create an API key in the API tab." },
      401
    );
  }

  const body = await c.req.json();
  const parsed = ingestPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Invalid telemetry payload", issues: parsed.error.issues }, 400);
  }

  const items = "readings" in parsed.data ? parsed.data.readings : [parsed.data];

  // Auto-ensure referenced hives exist (attach unknown hive_ids to first yard if needed)
  const firstYard = await c.env.DB.prepare("SELECT id FROM yards LIMIT 1").first<{ id: string }>();
  const existingHivesRes = await c.env.DB.prepare("SELECT id FROM hives").all<{ id: string }>();
  const existingHiveIds = new Set((existingHivesRes.results ?? []).map((r) => r.id));

  const stmts: D1PreparedStatement[] = [];
  const autoCreatedHives: string[] = [];

  for (const item of items) {
    if (!existingHiveIds.has(item.hive_id) && firstYard) {
      existingHiveIds.add(item.hive_id);
      autoCreatedHives.push(item.hive_id);
      stmts.push(
        c.env.DB.prepare(
          `INSERT OR IGNORE INTO hives (id, yard_id, label, sensor_source, queen_year, frames_of_bees, baseline_mite_pct)
           VALUES (?, ?, ?, ?, 2026, 8, 0.5)`
        ).bind(item.hive_id, firstYard.id, `${item.hive_id} (Auto-discovered)`, item.source ?? "webhook")
      );
    }

    const ts = item.recorded_at && !Number.isNaN(Date.parse(item.recorded_at))
      ? new Date(Date.parse(item.recorded_at)).toISOString()
      : new Date().toISOString();

    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO telemetry (hive_id, recorded_at, weight_kg, brood_temp_c, ambient_temp_c, humidity_pct, wind_kmh, rain_mm, acoustic_hz, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        item.hive_id,
        ts,
        item.weight_kg ?? null,
        item.brood_temp_c ?? null,
        item.ambient_temp_c ?? null,
        item.humidity_pct ?? null,
        item.wind_kmh ?? null,
        item.rain_mm ?? null,
        item.acoustic_hz ?? null,
        item.source ?? "webhook"
      )
    );
  }

  await c.env.DB.batch(stmts);

  // Return immediate biological evaluation for affected hives
  const affectedIds = Array.from(new Set(items.map((i) => i.hive_id)));
  const evaluations: HiveAnalyticsSummary[] = [];
  for (const hId of affectedIds.slice(0, 5)) {
    const hive = await c.env.DB.prepare("SELECT * FROM hives WHERE id = ?")
      .bind(hId)
      .first<HiveRecord>();
    if (!hive) continue;
    const pts = await c.env.DB.prepare(
      `SELECT id, hive_id, recorded_at, weight_kg, brood_temp_c, ambient_temp_c,
              humidity_pct, wind_kmh, rain_mm, acoustic_hz, source
       FROM telemetry WHERE hive_id = ? ORDER BY recorded_at ASC`
    )
      .bind(hId)
      .all<TelemetryPoint>();
    evaluations.push(analyzeHive(hive, pts.results ?? []));
  }

  return c.json(
    {
      ok: true,
      authMode: auth.mode,
      ingested: items.length,
      autoCreatedHives,
      evaluations,
    },
    201
  );
});

// CSV Upload Ingestion (auto-detects Generic & BroodMinder formats)
app.post("/api/v1/ingest/csv", async (c) => {
  const defaultHiveId = c.req.query("hive_id") ?? undefined;
  const yardId = c.req.query("yard_id") ?? undefined;

  const contentType = c.req.header("content-type") ?? "";
  let csvText = "";

  if (contentType.includes("application/json")) {
    const json = (await c.req.json()) as { csv?: string; hive_id?: string };
    csvText = json.csv ?? "";
  } else {
    csvText = await c.req.text();
  }

  if (!csvText.trim()) {
    return c.json({ error: "Empty CSV body" }, 400);
  }

  const parsed = parseTelemetryCsv(csvText, defaultHiveId);
  if (parsed.rows.length === 0) {
    return c.json(
      {
        error: "No valid telemetry rows found in CSV",
        format: parsed.format,
        skipped: parsed.skipped,
        errors: parsed.errors,
      },
      400
    );
  }

  const targetYard =
    yardId ??
    (await c.env.DB.prepare("SELECT id FROM yards LIMIT 1").first<{ id: string }>())?.id ??
    "yard-sunraysia-almond";

  const existingHivesRes = await c.env.DB.prepare("SELECT id FROM hives").all<{ id: string }>();
  const existingHiveIds = new Set((existingHivesRes.results ?? []).map((r) => r.id));

  const stmts: D1PreparedStatement[] = [];
  const autoCreatedHives: string[] = [];

  for (const row of parsed.rows) {
    if (!existingHiveIds.has(row.hive_id)) {
      existingHiveIds.add(row.hive_id);
      autoCreatedHives.push(row.hive_id);
      stmts.push(
        c.env.DB.prepare(
          `INSERT OR IGNORE INTO hives (id, yard_id, label, sensor_source, queen_year, frames_of_bees, baseline_mite_pct)
           VALUES (?, ?, ?, ?, 2026, 8, 0.5)`
        ).bind(row.hive_id, targetYard, `${row.hive_id} (CSV Import)`, row.source ?? "csv")
      );
    }

    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO telemetry (hive_id, recorded_at, weight_kg, brood_temp_c, ambient_temp_c, humidity_pct, wind_kmh, rain_mm, acoustic_hz, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        row.hive_id,
        row.recorded_at,
        row.weight_kg,
        row.brood_temp_c,
        row.ambient_temp_c,
        row.humidity_pct,
        row.wind_kmh,
        row.rain_mm,
        row.acoustic_hz,
        row.source ?? "csv"
      )
    );
  }

  // Batch in chunks of 100 for D1 efficiency
  for (let i = 0; i < stmts.length; i += 100) {
    await c.env.DB.batch(stmts.slice(i, i + 100));
  }

  return c.json(
    {
      ok: true,
      format: parsed.format,
      ingested: parsed.rows.length,
      skipped: parsed.skipped,
      autoCreatedHives,
      errors: parsed.errors,
    },
    201
  );
});

// Sample CSV download for easy testing
app.get("/api/v1/sample-csv", (c) => {
  const style = c.req.query("style") ?? "generic";
  const now = Date.now();
  const lines: string[] = [];
  if (style === "broodminder") {
    lines.push("Timestamp_UTC,Device_ID,Weight_lbs,Temperature_F,Humidity,Outside_Temp_F");
    for (let i = 12; i >= 0; i--) {
      const ts = new Date(now - i * 3600_000 * 3).toISOString();
      const weightLbs = (88.5 + (12 - i) * 0.35).toFixed(2);
      const tempF = (94.8 + Math.sin(i) * 0.6).toFixed(1);
      const hum = (56 + Math.cos(i) * 3).toFixed(1);
      const outF = (68 + Math.sin(i * 0.7) * 9).toFixed(1);
      lines.push(`${ts},HIVE-BM-99,${weightLbs},${tempF},${hum},${outF}`);
    }
  } else {
    lines.push("recorded_at,hive_id,weight_kg,brood_temp_c,ambient_temp_c,humidity_pct,wind_kmh,rain_mm");
    for (let i = 12; i >= 0; i--) {
      const ts = new Date(now - i * 3600_000 * 3).toISOString();
      const weightKg = (41.2 + (12 - i) * 0.18).toFixed(2);
      const broodC = (35.0 + Math.sin(i) * 0.3).toFixed(2);
      const ambC = (20.5 + Math.sin(i * 0.8) * 5.2).toFixed(1);
      const hum = (58 + Math.cos(i) * 3).toFixed(1);
      const wind = (11 + Math.abs(Math.sin(i)) * 6).toFixed(1);
      lines.push(`${ts},HIVE-AL-01,${weightKg},${broodC},${ambC},${hum},${wind},0`);
    }
  }
  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="hivepulse-sample-${style}.csv"`,
    },
  });
});

// API Keys Management
app.get("/api/v1/keys", async (c) => {
  await ensureSchema(c.env.DB);
  const res = await c.env.DB.prepare(
    "SELECT id, name, key_prefix, last_used_at, created_at FROM api_keys ORDER BY created_at DESC"
  ).all<ApiKeySummary>();
  return c.json({ keys: res.results ?? [] });
});

app.post("/api/v1/keys", async (c) => {
  const body = (await c.req.json()) as { name?: string };
  const name = (body.name ?? "").trim() || "Field Gateway Key";
  const { rawKey, prefix } = generateApiKey();
  const keyHash = await hashApiKey(rawKey);
  const id = crypto.randomUUID();

  await c.env.DB.prepare(
    "INSERT INTO api_keys (id, name, key_prefix, key_hash) VALUES (?, ?, ?, ?)"
  )
    .bind(id, name, prefix, keyHash)
    .run();

  return c.json({ ok: true, id, name, key_prefix: prefix, api_key: rawKey }, 201);
});

app.delete("/api/v1/keys/:id", async (c) => {
  await c.env.DB.prepare("DELETE FROM api_keys WHERE id = ?")
    .bind(c.req.param("id"))
    .run();
  return c.json({ ok: true });
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      message: "api_unhandled_error",
      error: err instanceof Error ? err.message : String(err),
      path: c.req.path,
    })
  );
  return c.json({ error: "Internal server error" }, 500);
});

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
