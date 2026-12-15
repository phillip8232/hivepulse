import { useEffect, useState } from "react";
import { Award, CloudSun, Printer, RefreshCw, ShieldCheck } from "lucide-react";
import type { OrchardBloomReport, YardSummary } from "../../shared/types";
import { api } from "../api";
import { BloomFlightHoursChart } from "./TelemetryCharts";

interface BloomReportTabProps {
  yards: YardSummary[];
  initialYardId?: string;
}

export function BloomReportTab({ yards, initialYardId }: BloomReportTabProps) {
  const [selectedYardId, setSelectedYardId] = useState(initialYardId || yards[0]?.id || "");
  const [report, setReport] = useState<OrchardBloomReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialYardId) setSelectedYardId(initialYardId);
  }, [initialYardId]);

  useEffect(() => {
    if (!selectedYardId && yards[0]?.id) {
      setSelectedYardId(yards[0].id);
    }
  }, [yards, selectedYardId]);

  async function fetchReport(id: string) {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getYardReport(id);
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate report");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (selectedYardId) {
      void fetchReport(selectedYardId);
    }
  }, [selectedYardId]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif-display text-3xl text-[#1D241E]">
            Orchard Bloom Proof-of-Service Report
          </h2>
          <p className="text-sm text-[#5A655C]">
            Weather-adjusted honeybee flight hours and verified colony strength audit ready for orchard growers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedYardId}
            onChange={(e) => setSelectedYardId(e.target.value)}
            className="rounded-lg border border-[#D8D3C6] bg-white px-3 py-2 text-sm font-medium text-[#1D241E]"
          >
            {yards.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name} ({y.crop_type})
              </option>
            ))}
          </select>
          <button
            onClick={() => void fetchReport(selectedYardId)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8D3C6] bg-white px-3 py-2 text-sm text-[#1D241E] hover:bg-[#F4F1E8]"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1C3A2B] px-4 py-2 text-sm font-medium text-white hover:bg-[#254D39]"
          >
            <Printer className="h-4 w-4" />
            Export / Print PDF
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#F0B9AE] bg-[#FCEAE6] p-4 text-sm text-[#9E2A17]">
          {error}
        </div>
      )}

      {loading && !report && (
        <div className="rounded-2xl border border-[#E5E0D5] bg-white p-12 text-center text-sm text-[#5A655C]">
          Computing bloom flight hours &amp; fetching Open-Meteo orchard weather...
        </div>
      )}

      {report && (
        <div className="space-y-5">
          {/* Executive Header Card */}
          <div className="print-card rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#ECE7DC] pb-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#D98218]">
                  <ShieldCheck className="h-4 w-4" />
                  HivePulse Verified Pollination Audit
                </div>
                <h3 className="mt-1 font-serif-display text-3xl text-[#1D241E]">{report.yard.name}</h3>
                <p className="mt-1 text-sm text-[#5A655C]">
                  Grower: <strong className="text-[#1D241E]">{report.yard.grower_name}</strong> · Crop:{" "}
                  <strong className="text-[#1D241E]">{report.yard.crop_type}</strong> · {report.yard.region}
                </p>
                <p className="mt-1 font-mono-data text-xs text-[#7A847C]">
                  Bloom Contract: {report.yard.bloom_start} to {report.yard.bloom_end} · Coords:{" "}
                  {report.yard.lat.toFixed(3)}, {report.yard.lng.toFixed(3)}
                </p>
              </div>

              <div className="flex flex-col items-end gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold ${
                    report.contractCompliance.grade === "Verified Strong"
                      ? "bg-[#EAF4EE] text-[#1C5C3A]"
                      : report.contractCompliance.grade === "Meets Standard"
                        ? "bg-[#FDF3E3] text-[#A8620B]"
                        : "bg-[#FCEAE6] text-[#B42F19]"
                  }`}
                >
                  <Award className="h-4 w-4" />
                  {report.contractCompliance.grade}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-[#5A655C]">
                  <CloudSun className="h-3.5 w-3.5 text-[#D98218]" />
                  Weather:{" "}
                  {report.weatherSource === "open-meteo"
                    ? "Live Open-Meteo Station Grid"
                    : "On-Site Telemetry Ambient Sensors"}
                </span>
              </div>
            </div>

            {/* Key Audit KPIs */}
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl bg-[#F9F7F2] p-4">
                <div className="text-xs text-[#5A655C]">Effective Pollination Hours</div>
                <div className="mt-1 font-mono-data text-2xl font-bold text-[#1C3A2B]">
                  {report.contractCompliance.totalEffectivePollinationHours} h
                </div>
                <div className="mt-0.5 text-xs text-[#7A847C]">
                  of {report.contractCompliance.targetFlightHours}h bloom target (
                  {report.contractCompliance.fulfillmentPct}%)
                </div>
              </div>

              <div className="rounded-xl bg-[#F9F7F2] p-4">
                <div className="text-xs text-[#5A655C]">Weather Flight Window</div>
                <div className="mt-1 font-mono-data text-2xl font-bold text-[#1D241E]">
                  {report.contractCompliance.totalWeatherFlightHours} h
                </div>
                <div className="mt-0.5 text-xs text-[#7A847C]">
                  Colony strength weight: ×{report.contractCompliance.colonyStrengthFactor}
                </div>
              </div>

              <div className="rounded-xl bg-[#F9F7F2] p-4">
                <div className="text-xs text-[#5A655C]">Avg Colony Strength</div>
                <div className="mt-1 font-mono-data text-2xl font-bold text-[#1D241E]">
                  {report.contractCompliance.avgFramesOfBees} frames
                </div>
                <div className="mt-0.5 text-xs text-[#7A847C]">
                  {report.contractCompliance.healthyHives}/{report.contractCompliance.deployedActiveHives}{" "}
                  monitored hives healthy
                </div>
              </div>

              <div className="rounded-xl bg-[#F9F7F2] p-4">
                <div className="text-xs text-[#5A655C]">Contract Billing Value</div>
                <div className="mt-1 font-mono-data text-2xl font-bold text-[#D98218]">
                  ${report.contractCompliance.contractValue.toLocaleString()}
                </div>
                <div className="mt-0.5 text-xs text-[#7A847C]">
                  {report.contractCompliance.contractedHives} hives @ ${report.yard.rate_per_hive}/hive
                </div>
              </div>
            </div>

            {/* Fulfillment Progress */}
            <div className="mt-5">
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="font-medium text-[#1D241E]">Bloom Pollination Target Progress</span>
                <span className="font-mono-data font-semibold text-[#1C3A2B]">
                  {report.contractCompliance.fulfillmentPct}%
                </span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-[#ECE7DC]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#1C3A2B] to-[#D98218] transition-all"
                  style={{ width: `${Math.min(100, report.contractCompliance.fulfillmentPct)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Daily Flight-Hours Chart */}
          <div className="print-card rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-sm">
            <h4 className="mb-4 text-base font-semibold text-[#1D241E]">
              Daily Pollination Flight Windows (Recent Bloom Period)
            </h4>
            <BloomFlightHoursChart days={report.dailyBreakdown} />
          </div>

          {/* Deployed Hive Strength Table */}
          <div className="print-card rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-sm">
            <h4 className="mb-3 text-base font-semibold text-[#1D241E]">
              Monitored Sentinel Hives in This Orchard ({report.hives.length})
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#ECE7DC] text-xs uppercase tracking-wider text-[#5A655C]">
                    <th className="py-2 pr-4">Hive ID</th>
                    <th className="py-2 pr-4">Frames</th>
                    <th className="py-2 pr-4">Health</th>
                    <th className="py-2 pr-4">Brood Temp</th>
                    <th className="py-2 pr-4">Daily Flow</th>
                    <th className="py-2 pr-4">Est. Varroa</th>
                    <th className="py-2">Status / Alerts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0ECE2]">
                  {report.hives.map((h) => (
                    <tr key={h.hive.id}>
                      <td className="py-2.5 pr-4">
                        <div className="font-mono-data font-semibold text-[#1D241E]">{h.hive.id}</div>
                        <div className="text-xs text-[#5A655C]">{h.hive.label}</div>
                      </td>
                      <td className="py-2.5 pr-4 font-mono-data">{h.hive.frames_of_bees}</td>
                      <td className="py-2.5 pr-4 font-mono-data font-semibold text-[#1C3A2B]">
                        {h.healthScore}%
                      </td>
                      <td className="py-2.5 pr-4 font-mono-data">
                        {h.brood.latestTempC !== null ? `${h.brood.latestTempC}°C` : "—"}
                      </td>
                      <td className="py-2.5 pr-4 font-mono-data">
                        {h.weight.dailyNetFlowKg !== null
                          ? `${h.weight.dailyNetFlowKg >= 0 ? "+" : ""}${h.weight.dailyNetFlowKg} kg/d`
                          : "—"}
                      </td>
                      <td className="py-2.5 pr-4 font-mono-data">
                        {h.varroa.estimatedMitesPer100Bees}%
                      </td>
                      <td className="py-2.5 text-xs">
                        {h.alerts.length === 0 ? (
                          <span className="rounded-full bg-[#EAF4EE] px-2 py-0.5 font-medium text-[#1C5C3A]">
                            Nominal
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#FCEAE6] px-2 py-0.5 font-medium text-[#B42F19]">
                            {h.alerts[0].title}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex justify-between border-t border-[#ECE7DC] pt-3 text-[11px] text-[#7A847C]">
              <span>Generated by HivePulse Commercial Pollination Telemetry</span>
              <span className="font-mono-data">{new Date(report.generatedAt).toLocaleString()}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
