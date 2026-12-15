import { useState } from "react";
import type { DailyFlightHour, TelemetryPoint } from "../../shared/types";

interface DualChartProps {
  points: TelemetryPoint[];
}

export function HiveTelemetryCharts({ points }: DualChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const weightPts = points.filter((p) => p.weight_kg !== null);
  const broodPts = points.filter((p) => p.brood_temp_c !== null);

  const wWidth = 620;
  const wHeight = 190;
  const pad = { top: 18, right: 16, bottom: 26, left: 46 };
  const innerW = wWidth - pad.left - pad.right;
  const innerH = wHeight - pad.top - pad.bottom;

  // Weight chart geometry
  const weights = weightPts.map((p) => p.weight_kg as number);
  const minW = weights.length ? Math.floor(Math.min(...weights) - 0.8) : 30;
  const maxW = weights.length ? Math.ceil(Math.max(...weights) + 0.8) : 50;
  const rangeW = Math.max(1, maxW - minW);

  const xPos = (i: number, len: number) =>
    pad.left + (len <= 1 ? innerW / 2 : (i / (len - 1)) * innerW);
  const yWeight = (val: number) => pad.top + innerH - ((val - minW) / rangeW) * innerH;

  const weightLine = weightPts
    .map((p, i) => `${i === 0 ? "M" : "L"}${xPos(i, weightPts.length).toFixed(1)},${yWeight(p.weight_kg as number).toFixed(1)}`)
    .join(" ");

  const weightArea =
    weightPts.length > 1
      ? `${weightLine} L${xPos(weightPts.length - 1, weightPts.length).toFixed(1)},${(pad.top + innerH).toFixed(1)} L${xPos(0, weightPts.length).toFixed(1)},${(pad.top + innerH).toFixed(1)} Z`
      : "";

  // Brood temp chart geometry (fixed readable floor/ceiling around 28-40C)
  const broodVals = broodPts.map((p) => p.brood_temp_c as number);
  const minT = broodVals.length ? Math.min(28, Math.floor(Math.min(...broodVals) - 1)) : 28;
  const maxT = broodVals.length ? Math.max(39, Math.ceil(Math.max(...broodVals) + 1)) : 39;
  const rangeT = Math.max(2, maxT - minT);
  const yTemp = (val: number) => pad.top + innerH - ((val - minT) / rangeT) * innerH;

  const broodLine = broodPts
    .map((p, i) => `${i === 0 ? "M" : "L"}${xPos(i, broodPts.length).toFixed(1)},${yTemp(p.brood_temp_c as number).toFixed(1)}`)
    .join(" ");

  const bandTop = yTemp(36.5);
  const bandBottom = yTemp(33.5);

  const hoveredPoint =
    hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : points[points.length - 1];

  return (
    <div className="space-y-4">
      {hoveredPoint && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E0D5] bg-[#F9F7F2] px-3 py-2 text-xs">
          <span className="font-mono-data text-[#5A655C]">
            {new Date(hoveredPoint.recorded_at).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          <div className="flex flex-wrap gap-4 font-mono-data">
            <span>
              Weight: <strong className="text-[#1C3A2B]">{hoveredPoint.weight_kg ?? "—"} kg</strong>
            </span>
            <span>
              Brood: <strong className="text-[#D98218]">{hoveredPoint.brood_temp_c ?? "—"}°C</strong>
            </span>
            <span>
              Ambient: <strong>{hoveredPoint.ambient_temp_c ?? "—"}°C</strong>
            </span>
            <span>
              RH: <strong>{hoveredPoint.humidity_pct ?? "—"}%</strong>
            </span>
          </div>
        </div>
      )}

      {/* Hive Weight Chart */}
      <div className="rounded-xl border border-[#E5E0D5] bg-white p-4">
        <div className="mb-2 flex items-center justify-between">
          <div>
            <h4 className="text-sm font-semibold text-[#1D241E]">Hive Scale Weight (kg)</h4>
            <p className="text-xs text-[#5A655C]">
              Tracks nectar flow gain, midday forager departure dips, and sudden swarm/theft drops
            </p>
          </div>
          <span className="rounded-full bg-[#EAF2EC] px-2.5 py-0.5 font-mono-data text-xs font-medium text-[#1C3A2B]">
            {weightPts.length} readings
          </span>
        </div>

        {weightPts.length > 1 ? (
          <svg
            viewBox={`0 0 ${wWidth} ${wHeight}`}
            className="h-44 w-full overflow-visible"
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id="weightFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1C3A2B" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#1C3A2B" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {[0, 0.5, 1].map((frac) => {
              const val = minW + frac * rangeW;
              const y = yWeight(val);
              return (
                <g key={frac}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={pad.left + innerW}
                    y2={y}
                    stroke="#ECE7DC"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-[#7A847C] font-mono text-[10px]"
                  >
                    {val.toFixed(1)}
                  </text>
                </g>
              );
            })}

            <path d={weightArea} fill="url(#weightFill)" />
            <path d={weightLine} fill="none" stroke="#1C3A2B" strokeWidth="2.2" strokeLinejoin="round" />

            {/* Interactive hit strips */}
            {weightPts.map((p, i) => {
              const cx = xPos(i, weightPts.length);
              const cy = yWeight(p.weight_kg as number);
              const isSelected = hoverIdx === i;
              return (
                <g key={`${p.recorded_at}-${i}`}>
                  {isSelected && (
                    <>
                      <line
                        x1={cx}
                        y1={pad.top}
                        x2={cx}
                        y2={pad.top + innerH}
                        stroke="#D98218"
                        strokeDasharray="2 2"
                      />
                      <circle cx={cx} cy={cy} r="4.5" fill="#D98218" stroke="#fff" strokeWidth="2" />
                    </>
                  )}
                  <rect
                    x={cx - innerW / (weightPts.length * 2)}
                    y={pad.top}
                    width={Math.max(4, innerW / weightPts.length)}
                    height={innerH}
                    fill="transparent"
                    onMouseEnter={() => setHoverIdx(i)}
                  />
                </g>
              );
            })}

            {/* X-axis dates */}
            {[0, Math.floor(weightPts.length / 2), weightPts.length - 1].map((idx) => (
              <text
                key={idx}
                x={xPos(idx, weightPts.length)}
                y={wHeight - 6}
                textAnchor={idx === 0 ? "start" : idx === weightPts.length - 1 ? "end" : "middle"}
                className="fill-[#7A847C] font-mono text-[10px]"
              >
                {weightPts[idx].recorded_at.slice(5, 10)}
              </text>
            ))}
          </svg>
        ) : (
          <div className="py-10 text-center text-xs text-[#5A655C]">No weight telemetry yet.</div>
        )}
      </div>

      {/* Brood Temperature Chart */}
      <div className="rounded-xl border border-[#E5E0D5] bg-white p-4">
        <div className="mb-2 flex items-center justify-between">
          <div>
            <h4 className="text-sm font-semibold text-[#1D241E]">Brood-Nest Thermoregulation (°C)</h4>
            <p className="text-xs text-[#5A655C]">
              Shaded band shows healthy 33.5–36.5°C active brood nest zone
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-[#5A655C]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#2E7D52]/20 border border-[#2E7D52]/50" />
            Optimal brood band
          </span>
        </div>

        {broodPts.length > 1 ? (
          <svg
            viewBox={`0 0 ${wWidth} ${wHeight}`}
            className="h-44 w-full overflow-visible"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {/* Optimal brood band */}
            <rect
              x={pad.left}
              y={bandTop}
              width={innerW}
              height={Math.max(4, bandBottom - bandTop)}
              fill="#2E7D52"
              fillOpacity="0.12"
            />
            <line
              x1={pad.left}
              y1={bandTop}
              x2={pad.left + innerW}
              y2={bandTop}
              stroke="#2E7D52"
              strokeOpacity="0.35"
              strokeDasharray="3 3"
            />
            <line
              x1={pad.left}
              y1={bandBottom}
              x2={pad.left + innerW}
              y2={bandBottom}
              stroke="#2E7D52"
              strokeOpacity="0.35"
              strokeDasharray="3 3"
            />

            {[minT, 32, 35, maxT].map((val) => {
              const y = yTemp(val);
              return (
                <g key={val}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={pad.left + innerW}
                    y2={y}
                    stroke="#ECE7DC"
                    strokeDasharray="2 3"
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-[#7A847C] font-mono text-[10px]"
                  >
                    {val}°
                  </text>
                </g>
              );
            })}

            <path d={broodLine} fill="none" stroke="#D98218" strokeWidth="2.2" strokeLinejoin="round" />

            {broodPts.map((p, i) => {
              const cx = xPos(i, broodPts.length);
              const cy = yTemp(p.brood_temp_c as number);
              const isCold = (p.brood_temp_c as number) < 32.0;
              return (
                <g key={`${p.recorded_at}-${i}`}>
                  {(isCold || hoverIdx === i) && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={hoverIdx === i ? 4.5 : 3}
                      fill={isCold ? "#C23B22" : "#D98218"}
                      stroke="#fff"
                      strokeWidth="1.5"
                    />
                  )}
                  <rect
                    x={cx - innerW / (broodPts.length * 2)}
                    y={pad.top}
                    width={Math.max(4, innerW / broodPts.length)}
                    height={innerH}
                    fill="transparent"
                    onMouseEnter={() => setHoverIdx(i)}
                  />
                </g>
              );
            })}

            {[0, Math.floor(broodPts.length / 2), broodPts.length - 1].map((idx) => (
              <text
                key={idx}
                x={xPos(idx, broodPts.length)}
                y={wHeight - 6}
                textAnchor={idx === 0 ? "start" : idx === broodPts.length - 1 ? "end" : "middle"}
                className="fill-[#7A847C] font-mono text-[10px]"
              >
                {broodPts[idx].recorded_at.slice(5, 10)}
              </text>
            ))}
          </svg>
        ) : (
          <div className="py-10 text-center text-xs text-[#5A655C]">No brood temperature telemetry yet.</div>
        )}
      </div>
    </div>
  );
}

export function BloomFlightHoursChart({ days }: { days: DailyFlightHour[] }) {
  if (days.length === 0) {
    return <div className="py-8 text-center text-xs text-[#5A655C]">No daily flight data available.</div>;
  }

  const maxH = Math.max(10, ...days.map((d) => Math.max(d.weatherFlightHours, d.effectivePollinationHours)));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A655C]">
        <span>Daily weather-permitted foraging hours vs. colony-strength weighted effective pollination hours</span>
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#D8D3C6]" /> Weather window (h)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#D98218]" /> Effective pollination (h)
          </span>
        </div>
      </div>

      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
        {days.map((d) => {
          const wPct = Math.min(100, (d.weatherFlightHours / maxH) * 100);
          const ePct = Math.min(100, (d.effectivePollinationHours / maxH) * 100);
          return (
            <div key={d.date} className="flex flex-col items-center gap-1.5">
              <div className="font-mono-data text-[11px] font-semibold text-[#1D241E]">
                {d.effectivePollinationHours.toFixed(1)}h
              </div>
              <div className="relative flex h-36 w-full max-w-[38px] items-end justify-center gap-0.5 rounded-md bg-[#F4F1E8] p-1">
                <div
                  className="w-1/2 rounded-sm bg-[#D4CEC0] transition-all"
                  style={{ height: `${wPct}%` }}
                  title={`Weather flight window: ${d.weatherFlightHours}h`}
                />
                <div
                  className="w-1/2 rounded-sm bg-[#D98218] transition-all"
                  style={{ height: `${ePct}%` }}
                  title={`Effective pollination: ${d.effectivePollinationHours}h`}
                />
              </div>
              <div className="font-mono-data text-[10px] text-[#5A655C]">{d.date.slice(5)}</div>
              <div className="text-[10px] text-[#7A847C]">
                {d.totalRainMm > 0.5 ? `🌧 ${d.totalRainMm}mm` : `${d.avgTempC}°C`}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
