import type {
  ApiKeySummary,
  HiveAnalyticsSummary,
  OrchardBloomReport,
  TelemetryPoint,
  YardSummary,
} from "../shared/types";

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getYards: () => apiJson<{ yards: YardSummary[] }>("/api/v1/yards"),
  createYard: (payload: {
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
    notes?: string;
  }) =>
    apiJson<{ ok: boolean; id: string }>("/api/v1/yards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getYardReport: (yardId: string) =>
    apiJson<OrchardBloomReport>(`/api/v1/yards/${encodeURIComponent(yardId)}/report`),
  getHives: (yardId?: string) =>
    apiJson<{ hives: HiveAnalyticsSummary[] }>(
      yardId ? `/api/v1/hives?yard_id=${encodeURIComponent(yardId)}` : "/api/v1/hives"
    ),
  getHiveTelemetry: (hiveId: string) =>
    apiJson<{ summary: HiveAnalyticsSummary; telemetry: TelemetryPoint[] }>(
      `/api/v1/hives/${encodeURIComponent(hiveId)}/telemetry`
    ),
  ingestWebhook: (payload: unknown, apiKey?: string) =>
    apiJson<{
      ok: boolean;
      authMode: string;
      ingested: number;
      autoCreatedHives: string[];
      evaluations: HiveAnalyticsSummary[];
    }>("/api/v1/ingest", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { "X-API-Key": apiKey } : {}),
      },
      body: JSON.stringify(payload),
    }),
  ingestCsv: (csvText: string, params?: { hiveId?: string; yardId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.hiveId) qs.set("hive_id", params.hiveId);
    if (params?.yardId) qs.set("yard_id", params.yardId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiJson<{
      ok: boolean;
      format: string;
      ingested: number;
      skipped: number;
      autoCreatedHives: string[];
      errors: string[];
    }>(`/api/v1/ingest/csv${suffix}`, {
      method: "POST",
      headers: { "Content-Type": "text/csv" },
      body: csvText,
    });
  },
  resetDemo: () =>
    apiJson<{ ok: boolean; seeded: { yards: number; hives: number; readings: number } }>(
      "/api/v1/seed",
      { method: "POST" }
    ),
  getApiKeys: () => apiJson<{ keys: ApiKeySummary[] }>("/api/v1/keys"),
  createApiKey: (name: string) =>
    apiJson<{ ok: boolean; id: string; name: string; key_prefix: string; api_key: string }>(
      "/api/v1/keys",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      }
    ),
  deleteApiKey: (id: string) =>
    apiJson<{ ok: boolean }>(`/api/v1/keys/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
};
