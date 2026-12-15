import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bug,
  Code2,
  Coffee,
  FileBarChart2,
  Hexagon,
  MapPin,
  RefreshCw,
  Scale,
  Thermometer,
  Upload,
} from "lucide-react";
import type { HiveAnalyticsSummary, TelemetryPoint, YardSummary } from "../shared/types";
import { api } from "./api";
import { ApiDocsTab } from "./components/ApiDocsTab";
import { BloomReportTab } from "./components/BloomReportTab";
import { IngestTab } from "./components/IngestTab";
import { HiveTelemetryCharts } from "./components/TelemetryCharts";
import { YardMapTab } from "./components/YardMapTab";

type TabId = "overview" | "map" | "report" | "ingest" | "api";

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [yards, setYards] = useState<YardSummary[]>([]);
  const [hives, setHives] = useState<HiveAnalyticsSummary[]>([]);
  const [yardFilter, setYardFilter] = useState<string>("all");
  const [selectedHiveId, setSelectedHiveId] = useState<string>("");
  const [selectedTelemetry, setSelectedTelemetry] = useState<TelemetryPoint[]>([]);
  const [reportYardId, setReportYardId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function refreshAll() {
    setLoading(true);
    setError(null);
    try {
      const [yRes, hRes] = await Promise.all([api.getYards(), api.getHives()]);
      setYards(yRes.yards);
      setHives(hRes.hives);
      setSelectedHiveId((prev) =>
        prev && hRes.hives.some((h) => h.hive.id === prev) ? prev : (hRes.hives[0]?.hive.id ?? "")
      );
      setReportYardId((prev) =>
        prev && yRes.yards.some((y) => y.id === prev) ? prev : (yRes.yards[0]?.id ?? "")
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load telemetry");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshAll();
  }, []);

  useEffect(() => {
    if (!selectedHiveId) return;
    api
      .getHiveTelemetry(selectedHiveId)
      .then((res) => setSelectedTelemetry(res.telemetry))
      .catch(() => setSelectedTelemetry([]));
  }, [selectedHiveId, hives]);

  const filteredHives = useMemo(
    () => (yardFilter === "all" ? hives : hives.filter((h) => h.hive.yard_id === yardFilter)),
    [hives, yardFilter]
  );

  const selectedHive =
    hives.find((h) => h.hive.id === selectedHiveId) ?? filteredHives[0] ?? hives[0];

  const allAlerts = useMemo(
    () =>
      hives
        .flatMap((h) =>
          h.alerts.map((a) => ({
            ...a,
            hiveId: h.hive.id,
            hiveLabel: h.hive.label,
            yardName: h.yardName ?? h.hive.yard_id,
          }))
        )
        .sort((a, b) => (a.severity === "critical" ? -1 : b.severity === "critical" ? 1 : 0)),
    [hives]
  );

  const avgHealth =
    hives.length > 0
      ? Math.round(hives.reduce((s, h) => s + h.healthScore, 0) / hives.length)
      : 0;
  const totalContractValue = yards.reduce((s, y) => s + y.contract_value, 0);

  const navItems: Array<{ id: TabId; label: string; icon: typeof Activity }> = [
    { id: "overview", label: "Hive Health", icon: Activity },
    { id: "map", label: "Yard Map", icon: MapPin },
    { id: "report", label: "Bloom Report", icon: FileBarChart2 },
    { id: "ingest", label: "CSV & Webhook", icon: Upload },
    { id: "api", label: "API & Keys", icon: Code2 },
  ];

  return (
    <div className="min-h-screen bg-[#F9F7F2] text-[#1D241E]">
      {/* Top Navigation */}
      <header className="no-print sticky top-0 z-30 border-b border-[#E5E0D5] bg-[#F9F7F2]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1C3A2B] text-[#F4B63D] shadow-sm">
              <Hexagon className="h-5 w-5 fill-[#F4B63D]/20" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-serif-display text-2xl leading-none tracking-tight text-[#1D241E]">
                  HivePulse
                </span>
                <span className="rounded-full bg-[#EAF2EC] px-2 py-0.5 font-mono-data text-[10px] font-semibold uppercase tracking-wide text-[#1C3A2B]">
                  Telemetry API
                </span>
              </div>
              <p className="text-[11px] text-[#5A655C]">
                Commercial Pollination &amp; Hive Biology Intelligence
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E5E0D5] bg-white p-1 shadow-xs">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
                    active
                      ? "bg-[#1C3A2B] text-white shadow-xs"
                      : "text-[#5A655C] hover:bg-[#F4F1E8] hover:text-[#1D241E]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <a
              href="https://ko-fi.com/phillip8232"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D98218] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#BE6F12]"
              title="Support HivePulse on Ko-fi"
            >
              <Coffee className="h-3.5 w-3.5" />
              Ko-fi
            </a>
            <button
              onClick={() => void refreshAll()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8D3C6] bg-white px-3 py-1.5 text-xs font-medium text-[#1D241E] hover:bg-[#F4F1E8]"
              title="Refresh telemetry"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Sync
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {error && (
          <div className="mb-5 rounded-xl border border-[#F0B9AE] bg-[#FCEAE6] p-4 text-sm text-[#9E2A17]">
            {error}
          </div>
        )}

        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* KPI Strip */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-[#E5E0D5] bg-white p-4 shadow-xs">
                <div className="text-xs font-medium text-[#5A655C]">Active Orchard Yards</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="font-mono-data text-3xl font-bold text-[#1D241E]">{yards.length}</span>
                  <span className="text-xs text-[#5A655C]">{hives.length} sentinel hives</span>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E5E0D5] bg-white p-4 shadow-xs">
                <div className="text-xs font-medium text-[#5A655C]">Fleet Health Index</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="font-mono-data text-3xl font-bold text-[#1C3A2B]">{avgHealth}%</span>
                  <span className="text-xs text-[#1C5C3A]">
                    {hives.filter((h) => h.status === "healthy").length} healthy
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E5E0D5] bg-white p-4 shadow-xs">
                <div className="text-xs font-medium text-[#5A655C]">Biological Alerts</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span
                    className={`font-mono-data text-3xl font-bold ${
                      allAlerts.some((a) => a.severity === "critical")
                        ? "text-[#C23B22]"
                        : "text-[#D98218]"
                    }`}
                  >
                    {allAlerts.length}
                  </span>
                  <span className="text-xs text-[#5A655C]">
                    {allAlerts.filter((a) => a.severity === "critical").length} critical
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E5E0D5] bg-white p-4 shadow-xs">
                <div className="text-xs font-medium text-[#5A655C]">Active Bloom Contracts</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="font-mono-data text-3xl font-bold text-[#D98218]">
                    ${totalContractValue.toLocaleString()}
                  </span>
                  <button
                    onClick={() => setActiveTab("report")}
                    className="text-xs font-medium text-[#1C3A2B] underline"
                  >
                    View audits
                  </button>
                </div>
              </div>
            </div>

            {/* Active Biological Alerts Banner */}
            {allAlerts.length > 0 && (
              <div className="rounded-2xl border border-[#E5E0D5] bg-white p-5 shadow-xs">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-[#C23B22]" />
                    <h3 className="text-sm font-semibold text-[#1D241E]">
                      Priority Colony &amp; Pollination Alerts ({allAlerts.length})
                    </h3>
                  </div>
                  <span className="text-xs text-[#5A655C]">Click any alert to inspect telemetry</span>
                </div>
                <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                  {allAlerts.map((alert, idx) => (
                    <button
                      key={`${alert.hiveId}-${alert.code}-${idx}`}
                      onClick={() => setSelectedHiveId(alert.hiveId)}
                      className={`rounded-xl border p-3 text-left transition hover:shadow-xs ${
                        alert.severity === "critical"
                          ? "border-[#F1C1B8] bg-[#FFF6F4]"
                          : "border-[#F0DBB2] bg-[#FFFBF2]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-data text-xs font-bold text-[#1D241E]">
                          {alert.hiveId}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            alert.severity === "critical"
                              ? "bg-[#FCEAE6] text-[#B42F19]"
                              : "bg-[#FDF3E3] text-[#A8620B]"
                          }`}
                        >
                          {alert.severity}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-[#1D241E]">{alert.title}</div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-[#5A655C]">{alert.detail}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Main Split: Hive Roster + Live Telemetry Inspector */}
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left: Hive List */}
              <div className="space-y-3 lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-serif-display text-2xl text-[#1D241E]">Monitored Hives</h3>
                  <select
                    value={yardFilter}
                    onChange={(e) => setYardFilter(e.target.value)}
                    className="rounded-lg border border-[#D8D3C6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1D241E]"
                  >
                    <option value="all">All Yards ({hives.length})</option>
                    {yards.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2.5">
                  {filteredHives.map((h) => {
                    const isSelected = selectedHive?.hive.id === h.hive.id;
                    return (
                      <button
                        key={h.hive.id}
                        onClick={() => setSelectedHiveId(h.hive.id)}
                        className={`w-full rounded-2xl border p-4 text-left transition ${
                          isSelected
                            ? "border-[#1C3A2B] bg-white ring-2 ring-[#1C3A2B]/15"
                            : "border-[#E5E0D5] bg-white hover:border-[#C9C1B0]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono-data text-sm font-bold text-[#1D241E]">
                                {h.hive.id}
                              </span>
                              <span className="rounded bg-[#F4F1E8] px-1.5 py-0.5 font-mono-data text-[10px] uppercase text-[#5A655C]">
                                {h.hive.sensor_source}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-[#5A655C]">
                              {h.hive.label} · {h.yardName}
                            </div>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 font-mono-data text-xs font-bold ${
                              h.status === "healthy"
                                ? "bg-[#EAF4EE] text-[#1C5C3A]"
                                : h.status === "attention"
                                  ? "bg-[#FDF3E3] text-[#A8620B]"
                                  : "bg-[#FCEAE6] text-[#B42F19]"
                            }`}
                          >
                            {h.healthScore}%
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#F0ECE2] pt-2.5 font-mono-data text-xs">
                          <div>
                            <div className="font-sans text-[10px] text-[#7A847C]">Weight / Flow</div>
                            <div className="font-semibold text-[#1D241E]">
                              {h.weight.latestWeightKg ?? "—"} kg{" "}
                              <span
                                className={
                                  (h.weight.dailyNetFlowKg ?? 0) >= 0
                                    ? "text-[#1C5C3A]"
                                    : "text-[#B42F19]"
                                }
                              >
                                ({(h.weight.dailyNetFlowKg ?? 0) >= 0 ? "+" : ""}
                                {h.weight.dailyNetFlowKg ?? 0})
                              </span>
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-[10px] text-[#7A847C]">Brood Temp</div>
                            <div
                              className={`font-semibold ${
                                h.brood.status === "critical" ? "text-[#C23B22]" : "text-[#1D241E]"
                              }`}
                            >
                              {h.brood.latestTempC ?? "—"}°C
                            </div>
                          </div>
                          <div>
                            <div className="font-sans text-[10px] text-[#7A847C]">Varroa Est.</div>
                            <div
                              className={`font-semibold ${
                                h.varroa.riskLevel === "critical"
                                  ? "text-[#C23B22]"
                                  : h.varroa.riskLevel === "elevated"
                                    ? "text-[#D98218]"
                                    : "text-[#1C5C3A]"
                              }`}
                            >
                              {h.varroa.estimatedMitesPer100Bees}%
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Selected Hive Deep-Dive */}
              <div className="space-y-4 lg:col-span-7">
                {selectedHive ? (
                  <>
                    <div className="rounded-2xl border border-[#E5E0D5] bg-white p-5 shadow-xs">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-serif-display text-3xl text-[#1D241E]">
                              {selectedHive.hive.id}
                            </h3>
                            <span className="rounded-full bg-[#F4F1E8] px-2.5 py-0.5 text-xs font-medium text-[#1C3A2B]">
                              {selectedHive.hive.frames_of_bees} frames · Queen {selectedHive.hive.queen_year}
                            </span>
                          </div>
                          <p className="text-xs text-[#5A655C]">
                            {selectedHive.hive.label} — {selectedHive.yardName}
                          </p>
                        </div>
                        <button
                          onClick={() => {
                            setReportYardId(selectedHive.hive.yard_id);
                            setActiveTab("report");
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8D3C6] bg-[#F9F7F2] px-3 py-1.5 text-xs font-medium text-[#1C3A2B] hover:bg-[#EAF2EC]"
                        >
                          <FileBarChart2 className="h-3.5 w-3.5" />
                          Yard Bloom Audit
                        </button>
                      </div>

                      {/* 3 Biological Signal Cards */}
                      <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        <div className="rounded-xl bg-[#F9F7F2] p-3">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-[#5A655C]">
                            <Scale className="h-3.5 w-3.5 text-[#1C3A2B]" /> Nectar Flow
                          </div>
                          <div className="mt-1 font-mono-data text-lg font-bold text-[#1D241E]">
                            {(selectedHive.weight.dailyNetFlowKg ?? 0) >= 0 ? "+" : ""}
                            {selectedHive.weight.dailyNetFlowKg ?? "—"} kg/d
                          </div>
                          <div className="text-[11px] capitalize text-[#5A655C]">
                            State: {selectedHive.weight.flowState.replace("_", " ")}
                          </div>
                        </div>

                        <div className="rounded-xl bg-[#F9F7F2] p-3">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-[#5A655C]">
                            <Thermometer className="h-3.5 w-3.5 text-[#D98218]" /> Brood Stability
                          </div>
                          <div className="mt-1 font-mono-data text-lg font-bold text-[#1D241E]">
                            {selectedHive.brood.inOptimalBandPct}% in band
                          </div>
                          <div className="text-[11px] text-[#5A655C]">
                            24h avg: {selectedHive.brood.avg24hTempC ?? "—"}°C
                          </div>
                        </div>

                        <div className="rounded-xl bg-[#F9F7F2] p-3">
                          <div className="flex items-center gap-1.5 text-xs font-medium text-[#5A655C]">
                            <Bug className="h-3.5 w-3.5 text-[#C23B22]" /> Varroa Forecast
                          </div>
                          <div className="mt-1 font-mono-data text-lg font-bold text-[#1D241E]">
                            {selectedHive.varroa.estimatedMitesPer100Bees}%
                          </div>
                          <div className="text-[11px] text-[#5A655C]">
                            {selectedHive.varroa.daysUntilCritical === 0
                              ? "Action threshold exceeded"
                              : selectedHive.varroa.daysUntilCritical !== null
                                ? `~${selectedHive.varroa.daysUntilCritical}d to 3% threshold`
                                : "No treatment date logged"}
                          </div>
                        </div>
                      </div>
                    </div>

                    <HiveTelemetryCharts points={selectedTelemetry} />
                  </>
                ) : (
                  <div className="rounded-2xl border border-[#E5E0D5] bg-white p-12 text-center text-sm text-[#5A655C]">
                    Select a hive to inspect telemetry.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === "map" && (
          <YardMapTab
            yards={yards}
            onOpenReport={(yardId) => {
              setReportYardId(yardId);
              setActiveTab("report");
            }}
            onRefresh={refreshAll}
          />
        )}

        {activeTab === "report" && (
          <BloomReportTab yards={yards} initialYardId={reportYardId} />
        )}

        {activeTab === "ingest" && (
          <IngestTab yards={yards} hives={hives} onDataIngested={refreshAll} />
        )}

        {activeTab === "api" && <ApiDocsTab />}
      </main>
    </div>
  );
}
export default App;
