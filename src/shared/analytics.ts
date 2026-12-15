import type {
  BroodMetrics,
  DailyFlightHour,
  HiveAlert,
  HiveAnalyticsSummary,
  HiveRecord,
  TelemetryPoint,
  VarroaForecast,
  WeightMetrics,
} from "./types";

const OPTIMAL_BROOD_MIN_C = 33.5;
const OPTIMAL_BROOD_MAX_C = 36.5;

export function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Computes hourly honeybee foraging efficiency (0.0 to 1.0) from ambient weather.
 * Based on standard apiculture flight thresholds (temp >= 12C, wind < 30km/h, dry).
 */
export function computeHourlyFlightEfficiency(params: {
  tempC: number | null;
  windKmh: number | null;
  rainMm: number | null;
  isDaylight?: boolean;
}): number {
  if (params.isDaylight === false) return 0;
  if (params.tempC === null) return 0;

  const temp = params.tempC;
  const wind = params.windKmh ?? 8;
  const rain = params.rainMm ?? 0;

  if (temp < 12.0 || rain >= 0.5 || wind >= 30.0) {
    return 0;
  }

  let tempFactor = 1.0;
  if (temp < 18.0) {
    tempFactor = 0.25 + ((temp - 12.0) / 6.0) * 0.75;
  } else if (temp > 34.0) {
    tempFactor = Math.max(0.25, 1.0 - (temp - 34.0) * 0.12);
  }

  let windFactor = 1.0;
  if (wind > 15.0) {
    windFactor = Math.max(0.15, 1.0 - ((wind - 15.0) / 15.0) * 0.85);
  }

  const rainFactor = rain > 0.05 ? 0.5 : 1.0;

  return round(Math.max(0, Math.min(1, tempFactor * windFactor * rainFactor)), 3);
}

/**
 * Colony strength multiplier used to weight weather flight hours into Effective Pollination Hours.
 * Standard commercial pollination grade is ~8 frames of bees with stable brood.
 */
export function computeColonyStrengthFactor(
  framesOfBees: number,
  broodStatus: BroodMetrics["status"]
): number {
  const base = Math.max(0.4, Math.min(1.2, framesOfBees / 8));
  if (broodStatus === "critical") return round(base * 0.55, 2);
  if (broodStatus === "warning") return round(base * 0.85, 2);
  return round(base, 2);
}

export function analyzeBroodHealth(
  sortedPoints: TelemetryPoint[]
): { metrics: BroodMetrics; alerts: HiveAlert[] } {
  const broodPoints = sortedPoints.filter((p) => p.brood_temp_c !== null);
  if (broodPoints.length === 0) {
    return {
      metrics: {
        latestTempC: null,
        avg24hTempC: null,
        inOptimalBandPct: 0,
        status: "unknown",
      },
      alerts: [],
    };
  }

  const latest = broodPoints[broodPoints.length - 1];
  const latestMs = Date.parse(latest.recorded_at);
  const last24h = broodPoints.filter((p) => latestMs - Date.parse(p.recorded_at) <= 24 * 3600_000);
  const last48h = broodPoints.filter((p) => latestMs - Date.parse(p.recorded_at) <= 48 * 3600_000);

  const avg24h =
    last24h.reduce((acc, p) => acc + (p.brood_temp_c as number), 0) / Math.max(1, last24h.length);

  const inBandCount = last48h.filter(
    (p) =>
      (p.brood_temp_c as number) >= OPTIMAL_BROOD_MIN_C &&
      (p.brood_temp_c as number) <= OPTIMAL_BROOD_MAX_C
  ).length;
  const inOptimalBandPct = round((inBandCount / Math.max(1, last48h.length)) * 100, 1);

  const alerts: HiveAlert[] = [];
  const latestTemp = latest.brood_temp_c as number;

  // Check sustained chilled brood (< 32.0C over recent window)
  const coldCount = last24h.filter((p) => (p.brood_temp_c as number) < 32.0).length;
  const hotCount = last24h.filter((p) => (p.brood_temp_c as number) > 38.2).length;

  let status: BroodMetrics["status"] = "healthy";

  if (coldCount >= 3 || avg24h < 31.8) {
    status = "critical";
    alerts.push({
      code: "CHILLED_BROOD",
      severity: "critical",
      title: "Chilled brood / possible queen loss",
      detail: `Brood nest averaged ${round(avg24h, 1)}°C over the last 24h (healthy band: 33.5–36.5°C). Inspect for queenlessness or brood collapse.`,
      recordedAt: latest.recorded_at,
    });
  } else if (hotCount >= 2 || latestTemp > 38.5) {
    status = "critical";
    alerts.push({
      code: "OVERHEATING",
      severity: "critical",
      title: "Hive thermal stress",
      detail: `Brood temperature peaked at ${round(latestTemp, 1)}°C. Verify shade, water source, and ventilation.`,
      recordedAt: latest.recorded_at,
    });
  } else if (inOptimalBandPct < 70 || latestTemp < 33.0 || latestTemp > 37.2) {
    status = "warning";
    alerts.push({
      code: "BROOD_INSTABILITY",
      severity: "warning",
      title: "Brood temperature drifting",
      detail: `Only ${inOptimalBandPct}% of readings in the last 48h stayed in the optimal 33.5–36.5°C brood band.`,
      recordedAt: latest.recorded_at,
    });
  }

  return {
    metrics: {
      latestTempC: round(latestTemp, 2),
      avg24hTempC: round(avg24h, 2),
      inOptimalBandPct,
      status,
    },
    alerts,
  };
}

export function analyzeWeightAndFlow(
  sortedPoints: TelemetryPoint[]
): { metrics: WeightMetrics; alerts: HiveAlert[] } {
  const weightPoints = sortedPoints.filter((p) => p.weight_kg !== null);
  if (weightPoints.length === 0) {
    return {
      metrics: {
        latestWeightKg: null,
        delta24hKg: null,
        dailyNetFlowKg: null,
        flowState: "unknown",
      },
      alerts: [],
    };
  }

  const latest = weightPoints[weightPoints.length - 1];
  const latestMs = Date.parse(latest.recorded_at);
  const latestWeight = latest.weight_kg as number;

  // Find reading closest to 24h prior
  const target24h = latestMs - 24 * 3600_000;
  let closest24h: TelemetryPoint | null = null;
  let bestDiff24h = Infinity;
  for (const p of weightPoints) {
    const diff = Math.abs(Date.parse(p.recorded_at) - target24h);
    if (diff < bestDiff24h && Date.parse(p.recorded_at) < latestMs - 12 * 3600_000) {
      bestDiff24h = diff;
      closest24h = p;
    }
  }
  const delta24hKg = closest24h ? round(latestWeight - (closest24h.weight_kg as number), 2) : null;

  // Compute daily net flow over last ~72h using daily median weight to filter out rain/forager departure noise
  const byDay = new Map<string, number[]>();
  for (const p of weightPoints) {
    const day = p.recorded_at.slice(0, 10);
    const list = byDay.get(day) ?? [];
    list.push(p.weight_kg as number);
    byDay.set(day, list);
  }
  const dailyMedians = Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, vals]) => {
      const s = [...vals].sort((x, y) => x - y);
      const mid = Math.floor(s.length / 2);
      const median = s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
      return { day, median };
    });

  let dailyNetFlowKg: number | null = null;
  if (dailyMedians.length >= 2) {
    const windowDays = dailyMedians.slice(-Math.min(4, dailyMedians.length));
    const first = windowDays[0];
    const last = windowDays[windowDays.length - 1];
    const spanDays = Math.max(
      1,
      (Date.parse(last.day) - Date.parse(first.day)) / 86_400_000
    );
    dailyNetFlowKg = round((last.median - first.median) / spanDays, 2);
  }

  let flowState: WeightMetrics["flowState"] = "steady";
  if (dailyNetFlowKg === null) flowState = "unknown";
  else if (dailyNetFlowKg >= 0.25) flowState = "nectar_flow";
  else if (dailyNetFlowKg <= -0.22) flowState = "dearth";

  const alerts: HiveAlert[] = [];

  // Detect sudden drops in last 72 hours (swarm vs theft/knockdown)
  const recent72h = weightPoints.filter((p) => latestMs - Date.parse(p.recorded_at) <= 72 * 3600_000);
  let swarmFlagged = false;
  let theftFlagged = false;
  for (let i = 1; i < recent72h.length; i++) {
    const prev = recent72h[i - 1];
    const curr = recent72h[i];
    const dtHours = (Date.parse(curr.recorded_at) - Date.parse(prev.recorded_at)) / 3600_000;
    if (dtHours <= 0 || dtHours > 3.5) continue;

    const dropKg = (prev.weight_kg as number) - (curr.weight_kg as number);
    const utcHour = new Date(curr.recorded_at).getUTCHours();
    if (dropKg >= 5.0 && !theftFlagged) {
      theftFlagged = true;
      alerts.push({
        code: "THEFT_OR_KNOCKDOWN",
        severity: "critical",
        title: "Sudden major weight loss (possible theft or knockdown)",
        detail: `Hive lost ${round(dropKg, 1)} kg within ${round(dtHours, 1)}h at ${curr.recorded_at.slice(0, 16)}Z.`,
        recordedAt: curr.recorded_at,
      });
    } else if (dropKg >= 1.2 && dropKg < 5.0 && !swarmFlagged) {
      // Check if it stayed down on subsequent readings to avoid momentary sensor glitches
      const next = recent72h[i + 1];
      const stayedDown = !next || (prev.weight_kg as number) - (next.weight_kg as number) >= 1.0;
      if (stayedDown) {
        swarmFlagged = true;
        alerts.push({
          code: "SWARM_SUSPECTED",
          severity: "warning",
          title: "Suspected swarm departure",
          detail: `Rapid ${round(dropKg, 2)} kg weight drop in ${round(dtHours, 1)}h (hour ${utcHour}:00 UTC) without recovery — characteristic of a primary swarm.`,
          recordedAt: curr.recorded_at,
        });
      }
    }
  }

  if (flowState === "dearth" && dailyNetFlowKg !== null) {
    alerts.push({
      code: "DEARTH_RISK",
      severity: dailyNetFlowKg <= -0.45 ? "critical" : "warning",
      title: "Nectar dearth / food store depletion",
      detail: `Colony is losing ${Math.abs(dailyNetFlowKg)} kg/day over recent days. Consider supplemental feeding or yard relocation.`,
      recordedAt: latest.recorded_at,
    });
  }

  return {
    metrics: {
      latestWeightKg: round(latestWeight, 2),
      delta24hKg,
      dailyNetFlowKg,
      flowState,
    },
    alerts,
  };
}

/**
 * Varroa destructor brood-cycle exponential forecast (~32-day doubling during active brood).
 */
export function forecastVarroa(
  lastTreatmentDate: string | null,
  baselineMitePct = 0.6,
  nowDate = new Date()
): { forecast: VarroaForecast; alerts: HiveAlert[] } {
  const safeBaseline = Math.max(0.1, baselineMitePct || 0.6);
  if (!lastTreatmentDate) {
    return {
      forecast: {
        daysSinceTreatment: null,
        estimatedMitesPer100Bees: round(safeBaseline, 2),
        riskLevel: safeBaseline >= 3.0 ? "critical" : safeBaseline >= 2.0 ? "elevated" : "low",
        daysUntilCritical: null,
      },
      alerts: [],
    };
  }

  const parsed = Date.parse(lastTreatmentDate);
  if (Number.isNaN(parsed)) {
    return {
      forecast: {
        daysSinceTreatment: null,
        estimatedMitesPer100Bees: round(safeBaseline, 2),
        riskLevel: "low",
        daysUntilCritical: null,
      },
      alerts: [],
    };
  }

  const daysSince = Math.max(0, Math.floor((nowDate.getTime() - parsed) / 86_400_000));
  const doublingDays = 32;
  const estimated = Math.min(25, safeBaseline * 2 ** (daysSince / doublingDays));
  const roundedEst = round(estimated, 2);

  let riskLevel: VarroaForecast["riskLevel"] = "low";
  if (roundedEst >= 3.0) riskLevel = "critical";
  else if (roundedEst >= 2.0) riskLevel = "elevated";

  let daysUntilCritical: number | null = 0;
  if (roundedEst < 3.0) {
    const totalDaysTo3 = doublingDays * Math.log2(3.0 / safeBaseline);
    daysUntilCritical = Math.max(0, Math.round(totalDaysTo3 - daysSince));
  }

  const alerts: HiveAlert[] = [];
  if (riskLevel === "critical") {
    alerts.push({
      code: "VARROA_CRITICAL",
      severity: "critical",
      title: "Varroa mite load projected above critical threshold",
      detail: `${daysSince} days since last treatment (${lastTreatmentDate}). Modeled load is ~${roundedEst} mites/100 bees (action threshold: 3.0%). Run alcohol wash & treat.`,
      recordedAt: nowDate.toISOString(),
    });
  } else if (riskLevel === "elevated") {
    alerts.push({
      code: "VARROA_ELEVATED",
      severity: "warning",
      title: "Varroa mite load rising",
      detail: `${daysSince} days since last treatment. Modeled load is ~${roundedEst} mites/100 bees; critical threshold expected in ~${daysUntilCritical} days.`,
      recordedAt: nowDate.toISOString(),
    });
  }

  return {
    forecast: {
      daysSinceTreatment: daysSince,
      estimatedMitesPer100Bees: roundedEst,
      riskLevel,
      daysUntilCritical,
    },
    alerts,
  };
}

export function analyzeHive(
  hive: HiveRecord,
  points: TelemetryPoint[],
  yardName?: string,
  nowDate = new Date()
): HiveAnalyticsSummary {
  const sorted = [...points].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
  const lastSeenAt = sorted.length > 0 ? sorted[sorted.length - 1].recorded_at : null;

  const { metrics: brood, alerts: broodAlerts } = analyzeBroodHealth(sorted);
  const { metrics: weight, alerts: weightAlerts } = analyzeWeightAndFlow(sorted);
  const { forecast: varroa, alerts: varroaAlerts } = forecastVarroa(
    hive.last_varroa_treatment_date,
    hive.baseline_mite_pct,
    nowDate
  );

  const alerts: HiveAlert[] = [...broodAlerts, ...weightAlerts, ...varroaAlerts];

  // Estimate 7-day pollination flight hours from telemetry ambient weather
  const cutoff7d = lastSeenAt ? Date.parse(lastSeenAt) - 7 * 86_400_000 : nowDate.getTime() - 7 * 86_400_000;
  const recent7d = sorted.filter((p) => Date.parse(p.recorded_at) >= cutoff7d);
  const strengthFactor = computeColonyStrengthFactor(hive.frames_of_bees, brood.status);

  let estimatedFlightHours7d = 0;
  for (let i = 0; i < recent7d.length; i++) {
    const p = recent7d[i];
    const hour = new Date(p.recorded_at).getUTCHours();
    // Estimate step duration in hours (cap at 3h to prevent gaps inflating hours)
    let stepHours = 1;
    if (i > 0) {
      const dt = (Date.parse(p.recorded_at) - Date.parse(recent7d[i - 1].recorded_at)) / 3600_000;
      stepHours = Math.max(0.25, Math.min(3, dt));
    }
    const isDay = hour >= 6 && hour <= 19;
    const eff = computeHourlyFlightEfficiency({
      tempC: p.ambient_temp_c,
      windKmh: p.wind_kmh,
      rainMm: p.rain_mm,
      isDaylight: isDay,
    });
    estimatedFlightHours7d += eff * stepHours * strengthFactor;
  }

  // Compute composite health score (0-100)
  let score = 96;
  if (brood.status === "critical") score -= 38;
  else if (brood.status === "warning") score -= 16;
  else if (brood.status === "unknown") score -= 10;

  if (weight.flowState === "dearth") score -= 14;
  else if (weight.flowState === "nectar_flow") score += 4;

  if (varroa.riskLevel === "critical") score -= 24;
  else if (varroa.riskLevel === "elevated") score -= 10;

  if (alerts.some((a) => a.code === "SWARM_SUSPECTED")) score -= 18;
  if (alerts.some((a) => a.code === "THEFT_OR_KNOCKDOWN")) score -= 45;
  if (hive.frames_of_bees < 6) score -= 12;

  const healthScore = Math.max(5, Math.min(100, Math.round(score)));
  const hasCritical = alerts.some((a) => a.severity === "critical");
  const status: HiveAnalyticsSummary["status"] =
    hasCritical || healthScore < 60
      ? "critical"
      : alerts.length > 0 || healthScore < 80
        ? "attention"
        : "healthy";

  return {
    hive,
    yardName,
    readingCount: sorted.length,
    lastSeenAt,
    healthScore,
    status,
    brood,
    weight,
    varroa,
    estimatedFlightHours7d: round(estimatedFlightHours7d, 1),
    alerts,
  };
}

/**
 * Aggregates hourly weather series + hive daily weight deltas into DailyFlightHour breakdown.
 */
export function aggregateDailyPollination(
  hourlyWeather: Array<{
    time: string;
    tempC: number;
    windKmh: number;
    rainMm: number;
    isDay: boolean;
  }>,
  colonyStrengthFactor: number,
  dailyWeightDeltas: Map<string, number>
): DailyFlightHour[] {
  const byDay = new Map<
    string,
    {
      weatherHours: number;
      temps: number[];
      maxWind: number;
      rain: number;
    }
  >();

  for (const h of hourlyWeather) {
    const date = h.time.slice(0, 10);
    const bucket = byDay.get(date) ?? {
      weatherHours: 0,
      temps: [],
      maxWind: 0,
      rain: 0,
    };
    const eff = computeHourlyFlightEfficiency({
      tempC: h.tempC,
      windKmh: h.windKmh,
      rainMm: h.rainMm,
      isDaylight: h.isDay,
    });
    bucket.weatherHours += eff;
    bucket.temps.push(h.tempC);
    bucket.maxWind = Math.max(bucket.maxWind, h.windKmh);
    bucket.rain += h.rainMm;
    byDay.set(date, bucket);
  }

  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, b]) => {
      const avgTemp =
        b.temps.reduce((acc, v) => acc + v, 0) / Math.max(1, b.temps.length);
      return {
        date,
        weatherFlightHours: round(b.weatherHours, 1),
        effectivePollinationHours: round(b.weatherHours * colonyStrengthFactor, 1),
        avgTempC: round(avgTemp, 1),
        maxWindKmh: round(b.maxWind, 1),
        totalRainMm: round(b.rain, 1),
        avgHiveWeightDeltaKg: dailyWeightDeltas.has(date)
          ? round(dailyWeightDeltas.get(date)!, 2)
          : null,
      };
    });
}
