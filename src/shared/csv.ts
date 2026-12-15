import type { TelemetryPoint } from "./types";

export interface ParsedCsvResult {
  format: "generic" | "broodminder";
  rows: TelemetryPoint[];
  skipped: number;
  errors: string[];
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function parseNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned || cleaned === "null" || cleaned === "NaN" || cleaned === "-") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses hardware-agnostic hive telemetry CSV files.
 * Auto-detects both standard HivePulse CSV headers and BroodMinder-style exports (including lbs -> kg and F -> C conversion).
 */
export function parseTelemetryCsv(csvText: string, defaultHiveId?: string): ParsedCsvResult {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));

  if (lines.length < 2) {
    return {
      format: "generic",
      rows: [],
      skipped: 0,
      errors: ["CSV must contain a header row and at least one telemetry row."],
    };
  }

  const rawHeaders = splitCsvLine(lines[0]);
  const headers = rawHeaders.map(normalizeHeader);
  const idx = (aliases: string[]) => headers.findIndex((h) => aliases.includes(h));

  const isBroodMinder =
    headers.includes("temperature_f") ||
    headers.includes("weight_lbs") ||
    headers.includes("device_id") ||
    headers.includes("timestamp_utc");

  const timeIdx = idx(["recorded_at", "timestamp", "timestamp_utc", "datetime", "date_time", "time"]);
  const hiveIdx = idx(["hive_id", "hive", "device_id", "sensor_id", "colony_id"]);
  const weightKgIdx = idx(["weight_kg", "weight", "mass_kg", "scale_kg"]);
  const weightLbsIdx = idx(["weight_lbs", "weight_lb", "lbs"]);
  const broodCIdx = idx(["brood_temp_c", "brood_temp", "internal_temp_c", "temperature_c", "temp_c"]);
  const broodFIdx = idx(["brood_temp_f", "temperature_f", "temp_f"]);
  const ambientCIdx = idx(["ambient_temp_c", "ambient_temp", "outside_temp_c", "ext_temp_c"]);
  const ambientFIdx = idx(["ambient_temp_f", "outside_temp_f"]);
  const humidityIdx = idx(["humidity_pct", "humidity", "rh", "relative_humidity"]);
  const windIdx = idx(["wind_kmh", "wind_speed_kmh", "wind"]);
  const rainIdx = idx(["rain_mm", "precipitation_mm", "rain"]);
  const acousticIdx = idx(["acoustic_hz", "frequency_hz", "buzz_hz"]);

  if (timeIdx === -1) {
    return {
      format: isBroodMinder ? "broodminder" : "generic",
      rows: [],
      skipped: lines.length - 1,
      errors: ["Missing required timestamp column (expected `recorded_at`, `timestamp`, or `Timestamp_UTC`)."],
    };
  }

  const rows: TelemetryPoint[] = [];
  const errors: string[] = [];
  let skipped = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const rawTime = cols[timeIdx];
    const parsedMs = Date.parse(rawTime);
    if (!rawTime || Number.isNaN(parsedMs)) {
      skipped++;
      if (errors.length < 5) errors.push(`Row ${i + 1}: invalid timestamp "${rawTime ?? ""}"`);
      continue;
    }

    const hiveId = (hiveIdx !== -1 ? cols[hiveIdx] : "") || defaultHiveId || "";
    if (!hiveId) {
      skipped++;
      if (errors.length < 5) errors.push(`Row ${i + 1}: missing hive_id (and no default hive selected)`);
      continue;
    }

    let weightKg = weightKgIdx !== -1 ? parseNumber(cols[weightKgIdx]) : null;
    if (weightKg === null && weightLbsIdx !== -1) {
      const lbs = parseNumber(cols[weightLbsIdx]);
      if (lbs !== null) weightKg = Math.round(lbs * 0.45359237 * 100) / 100;
    }

    let broodTempC = broodCIdx !== -1 ? parseNumber(cols[broodCIdx]) : null;
    if (broodTempC === null && broodFIdx !== -1) {
      const f = parseNumber(cols[broodFIdx]);
      if (f !== null) broodTempC = Math.round(((f - 32) * 5) / 9 * 100) / 100;
    }

    let ambientTempC = ambientCIdx !== -1 ? parseNumber(cols[ambientCIdx]) : null;
    if (ambientTempC === null && ambientFIdx !== -1) {
      const f = parseNumber(cols[ambientFIdx]);
      if (f !== null) ambientTempC = Math.round(((f - 32) * 5) / 9 * 100) / 100;
    }

    const humidityPct = humidityIdx !== -1 ? parseNumber(cols[humidityIdx]) : null;
    const windKmh = windIdx !== -1 ? parseNumber(cols[windIdx]) : null;
    const rainMm = rainIdx !== -1 ? parseNumber(cols[rainIdx]) : null;
    const acousticHz = acousticIdx !== -1 ? parseNumber(cols[acousticIdx]) : null;

    if (weightKg === null && broodTempC === null && humidityPct === null) {
      skipped++;
      continue;
    }

    rows.push({
      hive_id: hiveId,
      recorded_at: new Date(parsedMs).toISOString(),
      weight_kg: weightKg,
      brood_temp_c: broodTempC,
      ambient_temp_c: ambientTempC,
      humidity_pct: humidityPct,
      wind_kmh: windKmh,
      rain_mm: rainMm,
      acoustic_hz: acousticHz,
      source: isBroodMinder ? "broodminder_csv" : "csv",
    });
  }

  return {
    format: isBroodMinder ? "broodminder" : "generic",
    rows,
    skipped,
    errors,
  };
}
