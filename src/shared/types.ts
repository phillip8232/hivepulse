export type AlertSeverity = "info" | "warning" | "critical";

export interface HiveAlert {
  code:
    | "CHILLED_BROOD"
    | "OVERHEATING"
    | "BROOD_INSTABILITY"
    | "SWARM_SUSPECTED"
    | "THEFT_OR_KNOCKDOWN"
    | "DEARTH_RISK"
    | "VARROA_ELEVATED"
    | "VARROA_CRITICAL"
    | "STALE_TELEMETRY";
  severity: AlertSeverity;
  title: string;
  detail: string;
  recordedAt: string;
}

export interface YardRecord {
  id: string;
  name: string;
  grower_name: string;
  crop_type: string;
  region: string;
  lat: number;
  lng: number;
  contracted_hives: number;
  rate_per_hive: number;
  bloom_start: string;
  bloom_end: string;
  target_flight_hours: number;
  notes: string;
  created_at: string;
}

export interface HiveRecord {
  id: string;
  yard_id: string;
  label: string;
  sensor_source: string;
  queen_year: number;
  frames_of_bees: number;
  last_varroa_treatment_date: string | null;
  baseline_mite_pct: number;
  created_at: string;
}

export interface TelemetryPoint {
  id?: number;
  hive_id: string;
  recorded_at: string;
  weight_kg: number | null;
  brood_temp_c: number | null;
  ambient_temp_c: number | null;
  humidity_pct: number | null;
  wind_kmh: number | null;
  rain_mm: number | null;
  acoustic_hz: number | null;
  source?: string;
}

export interface BroodMetrics {
  latestTempC: number | null;
  avg24hTempC: number | null;
  inOptimalBandPct: number;
  status: "healthy" | "warning" | "critical" | "unknown";
}

export interface WeightMetrics {
  latestWeightKg: number | null;
  delta24hKg: number | null;
  dailyNetFlowKg: number | null;
  flowState: "nectar_flow" | "steady" | "dearth" | "unknown";
}

export interface VarroaForecast {
  daysSinceTreatment: number | null;
  estimatedMitesPer100Bees: number;
  riskLevel: "low" | "elevated" | "critical";
  daysUntilCritical: number | null;
}

export interface HiveAnalyticsSummary {
  hive: HiveRecord;
  yardName?: string;
  readingCount: number;
  lastSeenAt: string | null;
  healthScore: number; // 0-100
  status: "healthy" | "attention" | "critical";
  brood: BroodMetrics;
  weight: WeightMetrics;
  varroa: VarroaForecast;
  estimatedFlightHours7d: number;
  alerts: HiveAlert[];
}

export interface YardSummary extends YardRecord {
  active_hives: number;
  avg_health_score: number;
  alert_count: number;
  critical_count: number;
  avg_daily_flow_kg: number;
  estimated_flight_hours_7d: number;
  contract_value: number;
  status: "on_track" | "attention" | "at_risk";
}

export interface DailyFlightHour {
  date: string;
  weatherFlightHours: number;
  effectivePollinationHours: number;
  avgTempC: number;
  maxWindKmh: number;
  totalRainMm: number;
  avgHiveWeightDeltaKg: number | null;
}

export interface OrchardBloomReport {
  yard: YardRecord;
  generatedAt: string;
  weatherSource: "open-meteo" | "telemetry-fallback";
  contractCompliance: {
    contractedHives: number;
    deployedActiveHives: number;
    healthyHives: number;
    avgFramesOfBees: number;
    colonyStrengthFactor: number;
    totalWeatherFlightHours: number;
    totalEffectivePollinationHours: number;
    targetFlightHours: number;
    fulfillmentPct: number;
    contractValue: number;
    grade: "Verified Strong" | "Meets Standard" | "Needs Inspection";
  };
  dailyBreakdown: DailyFlightHour[];
  hives: HiveAnalyticsSummary[];
}

export interface ApiKeySummary {
  id: string;
  name: string;
  key_prefix: string;
  last_used_at: string | null;
  created_at: string;
}
