import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Plus, Terminal, Trash2 } from "lucide-react";
import type { ApiKeySummary } from "../../shared/types";
import { api } from "../api";

export function ApiDocsTab() {
  const [keys, setKeys] = useState<ApiKeySummary[]>([]);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const origin = typeof window !== "undefined" ? window.location.origin : "https://your-worker.workers.dev";

  async function loadKeys() {
    const res = await api.getApiKeys();
    setKeys(res.keys);
  }

  useEffect(() => {
    void loadKeys();
  }, []);

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    const res = await api.createApiKey(newKeyName.trim() || "LoRaWAN Field Gateway");
    setCreatedKey(res.api_key);
    setNewKeyName("");
    await loadKeys();
  }

  async function handleDeleteKey(id: string) {
    await api.deleteApiKey(id);
    await loadKeys();
  }

  async function copyText(id: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  const curlIngest = `curl -X POST "${origin}/api/v1/ingest" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: ${createdKey ?? "hp_live_your_key_here"}" \\
  -d '{
    "hive_id": "HIVE-AL-01",
    "weight_kg": 44.6,
    "brood_temp_c": 35.2,
    "ambient_temp_c": 22.8,
    "humidity_pct": 54.0,
    "wind_kmh": 11.5,
    "rain_mm": 0
  }'`;

  const curlReport = `curl "${origin}/api/v1/yards/yard-sunraysia-almond/report"`;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif-display text-3xl text-[#1D241E]">
          Developer API &amp; Gateway Keys
        </h2>
        <p className="text-sm text-[#5A655C]">
          Hardware-agnostic REST endpoints for IoT gateways, BroodMinder pipelines, and orchard management apps.
        </p>
      </div>

      {/* API Keys Manager */}
      <div className="rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-[#D98218]" />
            <h3 className="text-base font-semibold text-[#1D241E]">Webhook API Keys</h3>
          </div>
          <form onSubmit={handleCreateKey} className="flex items-center gap-2">
            <input
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="Key label (e.g. TTN Gateway)"
              className="w-60 rounded-lg border border-[#D8D3C6] px-3 py-1.5 text-sm text-[#1D241E]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C3A2B] px-3.5 py-1.5 text-sm font-medium text-white hover:bg-[#254D39]"
            >
              <Plus className="h-4 w-4" /> Generate Key
            </button>
          </form>
        </div>

        <p className="mt-2 text-xs text-[#5A655C]">
          Keys are hashed with SHA-256 in D1. While zero keys exist, webhook ingestion runs in open demo mode; creating a key immediately enforces{" "}
          <code className="rounded bg-[#F4F1E8] px-1 py-0.5 font-mono-data text-[11px] text-[#1D241E]">X-API-Key</code>{" "}
          authentication on{" "}
          <code className="rounded bg-[#F4F1E8] px-1 py-0.5 font-mono-data text-[11px] text-[#1D241E]">POST /api/v1/ingest</code>.
        </p>

        {createdKey && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#EBC98A] bg-[#FDF6E7] p-3.5">
            <div>
              <div className="text-xs font-semibold text-[#945608]">
                Copy your new API key now — it will not be shown again:
              </div>
              <div className="mt-1 font-mono-data text-xs font-semibold text-[#1D241E]">
                {createdKey}
              </div>
            </div>
            <button
              onClick={() => void copyText("new-key", createdKey)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D98218] px-3 py-1.5 text-xs font-semibold text-white"
            >
              {copiedId === "new-key" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedId === "new-key" ? "Copied" : "Copy Key"}
            </button>
          </div>
        )}

        <div className="mt-4 divide-y divide-[#F0ECE2]">
          {keys.length === 0 ? (
            <div className="py-4 text-xs text-[#7A847C]">
              No active keys —{" "}
              <code className="rounded bg-[#F4F1E8] px-1 py-0.5 font-mono-data text-[11px] text-[#1D241E]">POST /api/v1/ingest</code>{" "}
              is currently in open demo mode.
            </div>
          ) : (
            keys.map((k) => (
              <div key={k.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <span className="font-medium text-[#1D241E]">{k.name}</span>
                  <span className="ml-3 rounded bg-[#F4F1E8] px-2 py-0.5 font-mono-data text-xs text-[#5A655C]">
                    {k.key_prefix}••••••••
                  </span>
                </div>
                <div className="flex items-center gap-4 text-xs text-[#7A847C]">
                  <span>Last used: {k.last_used_at ?? "Never"}</span>
                  <button
                    onClick={() => void handleDeleteKey(k.id)}
                    className="rounded p-1 text-[#B42F19] hover:bg-[#FCEAE6]"
                    title="Revoke key"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Endpoint Reference */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#1C3A2B]" />
              <h3 className="text-sm font-semibold text-[#1D241E]">Ingest Sensor Reading (Webhook)</h3>
            </div>
            <button
              onClick={() => void copyText("curl-ingest", curlIngest)}
              className="inline-flex items-center gap-1 rounded border border-[#D8D3C6] px-2 py-1 text-xs text-[#5A655C] hover:text-[#1D241E]"
            >
              {copiedId === "curl-ingest" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              Copy
            </button>
          </div>
          <pre className="overflow-x-auto rounded-xl bg-[#1A211C] p-4 font-mono-data text-xs text-[#E9F2EC]">
            {curlIngest}
          </pre>
        </div>

        <div className="rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[#D98218]" />
              <h3 className="text-sm font-semibold text-[#1D241E]">Fetch Orchard Bloom Audit Report</h3>
            </div>
            <button
              onClick={() => void copyText("curl-report", curlReport)}
              className="inline-flex items-center gap-1 rounded border border-[#D8D3C6] px-2 py-1 text-xs text-[#5A655C] hover:text-[#1D241E]"
            >
              {copiedId === "curl-report" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              Copy
            </button>
          </div>
          <pre className="overflow-x-auto rounded-xl bg-[#1A211C] p-4 font-mono-data text-xs text-[#E9F2EC]">
            {curlReport}
          </pre>

          <div className="mt-4 space-y-2 text-xs text-[#5A655C]">
            <div className="font-semibold text-[#1D241E]">All Endpoints:</div>
            <div className="font-mono-data">GET /api/v1/yards — Orchard yards + health summaries</div>
            <div className="font-mono-data">GET /api/v1/yards/:id/report — Bloom flight-hour proof-of-service</div>
            <div className="font-mono-data">GET /api/v1/hives — Monitored hives + biological alerts</div>
            <div className="font-mono-data">GET /api/v1/hives/:id/telemetry — Full time-series + analytics</div>
            <div className="font-mono-data">POST /api/v1/ingest — JSON webhook (single or batch)</div>
            <div className="font-mono-data">POST /api/v1/ingest/csv — CSV batch upload (Generic / BroodMinder)</div>
          </div>
        </div>
      </div>
    </div>
  );
}
