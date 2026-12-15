import { useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, Send, UploadCloud, Webhook } from "lucide-react";
import type { HiveAnalyticsSummary, YardSummary } from "../../shared/types";
import { api } from "../api";

interface IngestTabProps {
  yards: YardSummary[];
  hives: HiveAnalyticsSummary[];
  onDataIngested: () => Promise<void>;
}

export function IngestTab({ yards, hives, onDataIngested }: IngestTabProps) {
  const [targetYardId, setTargetYardId] = useState(yards[0]?.id ?? "");
  const [defaultHiveId, setDefaultHiveId] = useState("");
  const [csvText, setCsvText] = useState("");
  const [csvLoading, setCsvLoading] = useState(false);
  const [csvResult, setCsvResult] = useState<{
    format: string;
    ingested: number;
    skipped: number;
    autoCreatedHives: string[];
    errors: string[];
  } | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);

  // Webhook live tester state
  const [webhookKey, setWebhookKey] = useState("");
  const [webhookBody, setWebhookBody] = useState(() =>
    JSON.stringify(
      {
        hive_id: hives[0]?.hive.id ?? "HIVE-AL-01",
        recorded_at: new Date().toISOString(),
        weight_kg: 44.8,
        brood_temp_c: 35.1,
        ambient_temp_c: 23.4,
        humidity_pct: 55.0,
        wind_kmh: 9.2,
        rain_mm: 0,
        source: "lorawan_webhook",
      },
      null,
      2
    )
  );
  const [webhookLoading, setWebhookLoading] = useState(false);
  const [webhookResp, setWebhookResp] = useState<string | null>(null);
  const [webhookError, setWebhookError] = useState<string | null>(null);

  async function handleFileSelect(file: File | null) {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setCsvError(null);
    setCsvResult(null);
  }

  async function loadSampleCsv(style: "generic" | "broodminder") {
    const res = await fetch(`/api/v1/sample-csv?style=${style}`);
    const text = await res.text();
    setCsvText(text);
    setCsvError(null);
    setCsvResult(null);
  }

  async function handleUploadCsv() {
    if (!csvText.trim()) return;
    setCsvLoading(true);
    setCsvError(null);
    setCsvResult(null);
    try {
      const res = await api.ingestCsv(csvText, {
        yardId: targetYardId || undefined,
        hiveId: defaultHiveId.trim() || undefined,
      });
      setCsvResult(res);
      await onDataIngested();
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : "CSV upload failed");
    } finally {
      setCsvLoading(false);
    }
  }

  async function handleSendWebhook() {
    setWebhookLoading(true);
    setWebhookError(null);
    setWebhookResp(null);
    try {
      const parsed = JSON.parse(webhookBody);
      const res = await api.ingestWebhook(parsed, webhookKey.trim() || undefined);
      setWebhookResp(JSON.stringify(res, null, 2));
      await onDataIngested();
    } catch (err) {
      setWebhookError(err instanceof Error ? err.message : "Webhook failed");
    } finally {
      setWebhookLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif-display text-3xl text-[#1D241E]">
          Ingest Telemetry (CSV Upload &amp; Live Webhooks)
        </h2>
        <p className="text-sm text-[#5A655C]">
          Hardware-agnostic ingestion supporting standard CSVs, BroodMinder exports (°F / lbs auto-converted), and JSON IoT webhooks.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* CSV Upload Card */}
        <div className="rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-[#1C3A2B]" />
              <h3 className="text-base font-semibold text-[#1D241E]">CSV Batch Uploader</h3>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void loadSampleCsv("generic")}
                className="rounded-lg border border-[#D8D3C6] px-2.5 py-1 text-xs font-medium text-[#1D241E] hover:bg-[#F4F1E8]"
              >
                Load Generic Sample
              </button>
              <button
                type="button"
                onClick={() => void loadSampleCsv("broodminder")}
                className="rounded-lg border border-[#D8D3C6] px-2.5 py-1 text-xs font-medium text-[#1D241E] hover:bg-[#F4F1E8]"
              >
                Load BroodMinder Sample
              </button>
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-[#5A655C]">
              Target Orchard Yard (for new hives)
              <select
                value={targetYardId}
                onChange={(e) => setTargetYardId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8D3C6] bg-white px-3 py-2 text-sm text-[#1D241E]"
              >
                {yards.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-[#5A655C]">
              Fallback Hive ID (optional)
              <input
                value={defaultHiveId}
                onChange={(e) => setDefaultHiveId(e.target.value)}
                placeholder="e.g. HIVE-AL-01"
                className="mt-1 w-full rounded-lg border border-[#D8D3C6] px-3 py-2 font-mono-data text-sm text-[#1D241E]"
              />
            </label>
          </div>

          <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#D8D3C6] bg-[#F9F7F2] px-4 py-6 text-center transition hover:border-[#1C3A2B]">
            <UploadCloud className="h-7 w-7 text-[#D98218]" />
            <span className="mt-2 text-sm font-medium text-[#1D241E]">
              Drop a <code className="font-mono-data text-xs">.csv</code> file here or click to browse
            </span>
            <span className="mt-1 text-xs text-[#5A655C]">
              Auto-detects <code className="font-mono-data">recorded_at</code>, <code className="font-mono-data">weight_kg</code>, <code className="font-mono-data">brood_temp_c</code> or BroodMinder <code className="font-mono-data">Weight_lbs</code>, <code className="font-mono-data">Temperature_F</code>
            </span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => void handleFileSelect(e.target.files?.[0] ?? null)}
            />
          </label>

          <textarea
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="Or paste raw CSV rows here..."
            className="mt-3 w-full rounded-xl border border-[#D8D3C6] bg-[#FCFBF8] p-3 font-mono-data text-xs text-[#1D241E]"
          />

          <div className="mt-3 flex items-center justify-between gap-2">
            <a
              href="/api/v1/sample-csv?style=broodminder"
              className="inline-flex items-center gap-1 text-xs text-[#5A655C] underline hover:text-[#1C3A2B]"
            >
              <Download className="h-3.5 w-3.5" /> Download sample CSV
            </a>
            <button
              type="button"
              onClick={() => void handleUploadCsv()}
              disabled={csvLoading || !csvText.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1C3A2B] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#254D39] disabled:opacity-50"
            >
              <UploadCloud className="h-4 w-4" />
              {csvLoading ? "Ingesting..." : "Ingest CSV Telemetry"}
            </button>
          </div>

          {csvError && (
            <div className="mt-3 rounded-xl bg-[#FCEAE6] p-3 text-xs text-[#9E2A17]">{csvError}</div>
          )}

          {csvResult && (
            <div className="mt-3 rounded-xl border border-[#BBDCC7] bg-[#EAF4EE] p-3 text-xs text-[#1C5C3A]">
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4" />
                Ingested {csvResult.ingested} readings (detected format: {csvResult.format})
              </div>
              {csvResult.autoCreatedHives.length > 0 && (
                <div className="mt-1">
                  Auto-registered new hive(s):{" "}
                  <span className="font-mono-data font-semibold">
                    {csvResult.autoCreatedHives.join(", ")}
                  </span>
                </div>
              )}
              {csvResult.skipped > 0 && <div className="mt-1">Skipped rows: {csvResult.skipped}</div>}
            </div>
          )}
        </div>

        {/* Live JSON Webhook Tester */}
        <div className="rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <Webhook className="h-5 w-5 text-[#D98218]" />
            <h3 className="text-base font-semibold text-[#1D241E]">
              Live JSON Webhook Simulator{" "}
              <code className="rounded bg-[#F4F1E8] px-1.5 py-0.5 font-mono-data text-xs font-medium text-[#1C3A2B]">
                POST /api/v1/ingest
              </code>
            </h3>
          </div>
          <p className="mt-1 text-xs text-[#5A655C]">
            Test single or batch telemetry payloads directly from LoRaWAN, The Things Network, ESP32, or custom gateways. Returns real-time biological alerts immediately.
          </p>

          <label className="mt-4 block text-xs font-medium text-[#5A655C]">
            X-API-Key Header (required once keys are created in API tab)
            <input
              value={webhookKey}
              onChange={(e) => setWebhookKey(e.target.value)}
              placeholder="Optional in open demo mode — paste hp_live_... if keys exist"
              className="mt-1 w-full rounded-lg border border-[#D8D3C6] px-3 py-2 font-mono-data text-xs text-[#1D241E]"
            />
          </label>

          <label className="mt-3 block text-xs font-medium text-[#5A655C]">
            JSON Payload
            <textarea
              rows={11}
              value={webhookBody}
              onChange={(e) => setWebhookBody(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#D8D3C6] bg-[#1A211C] p-3.5 font-mono-data text-xs text-[#E9F2EC]"
            />
          </label>

          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => void handleSendWebhook()}
              disabled={webhookLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D98218] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#BE6F12] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {webhookLoading ? "Sending..." : "Send Webhook Reading"}
            </button>
          </div>

          {webhookError && (
            <div className="mt-3 rounded-xl bg-[#FCEAE6] p-3 text-xs text-[#9E2A17]">{webhookError}</div>
          )}

          {webhookResp && (
            <div className="mt-3">
              <div className="mb-1 text-xs font-semibold text-[#1C3A2B]">
                Live Biological Evaluation Response:
              </div>
              <pre className="max-h-56 overflow-auto rounded-xl border border-[#D8D3C6] bg-[#F9F7F2] p-3 font-mono-data text-[11px] text-[#1D241E]">
                {webhookResp}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
