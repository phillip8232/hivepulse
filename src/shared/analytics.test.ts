import { describe, expect, it } from "vitest";
import {
  analyzeBroodHealth,
  analyzeWeightAndFlow,
  computeHourlyFlightEfficiency,
  forecastVarroa,
} from "./analytics";
import { parseTelemetryCsv } from "./csv";
import type { TelemetryPoint } from "./types";

function makePoint(overrides: Partial<TelemetryPoint>): TelemetryPoint {
  return {
    hive_id: "HIVE-TEST",
    recorded_at: "2026-12-15T00:00:00.000Z",
    weight_kg: 40,
    brood_temp_c: 35.0,
    ambient_temp_c: 22.0,
    humidity_pct: 55,
    wind_kmh: 8,
    rain_mm: 0,
    acoustic_hz: 240,
    ...overrides,
  };
}

describe("Hive biology analytics", () => {
  it("detects healthy brood thermoregulation vs chilled brood", () => {
    const healthy = [
      makePoint({ recorded_at: "2026-12-14T00:00:00.000Z", brood_temp_c: 35.1 }),
      makePoint({ recorded_at: "2026-12-14T12:00:00.000Z", brood_temp_c: 34.8 }),
      makePoint({ recorded_at: "2026-12-15T00:00:00.000Z", brood_temp_c: 35.2 }),
    ];
    const hRes = analyzeBroodHealth(healthy);
    expect(hRes.metrics.status).toBe("healthy");
    expect(hRes.metrics.inOptimalBandPct).toBe(100);
    expect(hRes.alerts).toHaveLength(0);

    const chilled = [
      makePoint({ recorded_at: "2026-12-14T12:00:00.000Z", brood_temp_c: 31.1 }),
      makePoint({ recorded_at: "2026-12-14T18:00:00.000Z", brood_temp_c: 30.4 }),
      makePoint({ recorded_at: "2026-12-15T00:00:00.000Z", brood_temp_c: 29.8 }),
    ];
    const cRes = analyzeBroodHealth(chilled);
    expect(cRes.metrics.status).toBe("critical");
    expect(cRes.alerts.some((a) => a.code === "CHILLED_BROOD")).toBe(true);
  });

  it("detects swarm departure and active nectar flow", () => {
    const swarmPts = [
      makePoint({ recorded_at: "2026-12-14T09:00:00.000Z", weight_kg: 42.0 }),
      makePoint({ recorded_at: "2026-12-14T11:00:00.000Z", weight_kg: 40.1 }),
      makePoint({ recorded_at: "2026-12-14T13:00:00.000Z", weight_kg: 40.0 }),
    ];
    const swarmRes = analyzeWeightAndFlow(swarmPts);
    expect(swarmRes.alerts.some((a) => a.code === "SWARM_SUSPECTED")).toBe(true);

    const flowPts = [
      makePoint({ recorded_at: "2026-12-12T12:00:00.000Z", weight_kg: 40.0 }),
      makePoint({ recorded_at: "2026-12-13T12:00:00.000Z", weight_kg: 40.6 }),
      makePoint({ recorded_at: "2026-12-14T12:00:00.000Z", weight_kg: 41.2 }),
      makePoint({ recorded_at: "2026-12-15T12:00:00.000Z", weight_kg: 41.8 }),
    ];
    const flowRes = analyzeWeightAndFlow(flowPts);
    expect(flowRes.metrics.flowState).toBe("nectar_flow");
    expect(flowRes.metrics.dailyNetFlowKg).toBeGreaterThan(0.5);
  });

  it("computes honeybee pollination flight efficiency accurately", () => {
    expect(
      computeHourlyFlightEfficiency({ tempC: 22, windKmh: 8, rainMm: 0, isDaylight: true })
    ).toBe(1);
    expect(
      computeHourlyFlightEfficiency({ tempC: 9, windKmh: 5, rainMm: 0, isDaylight: true })
    ).toBe(0);
    expect(
      computeHourlyFlightEfficiency({ tempC: 22, windKmh: 10, rainMm: 1.2, isDaylight: true })
    ).toBe(0);
    expect(
      computeHourlyFlightEfficiency({ tempC: 22, windKmh: 10, rainMm: 0, isDaylight: false })
    ).toBe(0);
  });

  it("models varroa mite growth over brood cycles", () => {
    const now = new Date("2026-12-15T00:00:00.000Z");
    const safe = forecastVarroa("2026-11-25", 0.5, now);
    expect(safe.forecast.riskLevel).toBe("low");

    const critical = forecastVarroa("2026-09-10", 0.7, now);
    expect(critical.forecast.riskLevel).toBe("critical");
    expect(critical.alerts.some((a) => a.code === "VARROA_CRITICAL")).toBe(true);
  });
});

describe("Hardware-agnostic CSV parser", () => {
  it("auto-detects BroodMinder CSV and converts lbs->kg and F->C", () => {
    const csv = [
      "Timestamp_UTC,Device_ID,Weight_lbs,Temperature_F,Humidity,Outside_Temp_F",
      "2026-12-15T01:00:00Z,BM-42,100,95,55,68",
    ].join("\n");

    const parsed = parseTelemetryCsv(csv);
    expect(parsed.format).toBe("broodminder");
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].hive_id).toBe("BM-42");
    expect(parsed.rows[0].weight_kg).toBeCloseTo(45.36, 1);
    expect(parsed.rows[0].brood_temp_c).toBeCloseTo(35.0, 1);
    expect(parsed.rows[0].ambient_temp_c).toBeCloseTo(20.0, 1);
  });
});
