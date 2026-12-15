import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { FileBarChart2, MapPin, Plus, Sprout, X } from "lucide-react";
import type { YardSummary } from "../../shared/types";
import { api } from "../api";

interface YardMapTabProps {
  yards: YardSummary[];
  onOpenReport: (yardId: string) => void;
  onRefresh: () => Promise<void>;
}

export function YardMapTab({ yards, onOpenReport, onRefresh }: YardMapTabProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const [selectedId, setSelectedId] = useState<string>(yards[0]?.id ?? "");
  const [showAddForm, setShowAddForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: "",
    grower_name: "",
    crop_type: "Almonds",
    region: "",
    lat: "-34.85",
    lng: "143.55",
    contracted_hives: "20",
    rate_per_hive: "230",
    bloom_start: new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10),
    bloom_end: new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
    target_flight_hours: "60",
    notes: "",
  });

  const selectedYard = yards.find((y) => y.id === selectedId) ?? yards[0];

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      yards.length > 0 ? [yards[0].lat, yards[0].lng] : [-34.8, 144.5];

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: 6,
      zoomControl: true,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);

    markersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markersRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    if (yards.length === 0) return;

    const bounds: L.LatLngExpression[] = [];

    for (const yard of yards) {
      bounds.push([yard.lat, yard.lng]);
      const color =
        yard.status === "on_track"
          ? "#1C3A2B"
          : yard.status === "attention"
            ? "#D98218"
            : "#C23B22";

      const isSelected = yard.id === selectedYard?.id;
      const icon = L.divIcon({
        className: "hivepulse-pin",
        html: `<div style="
          display:inline-flex;align-items:center;gap:6px;
          width:max-content;
          background:${color};color:#fff;
          padding:5px 11px;border-radius:999px;
          font-size:12px;font-weight:600;white-space:nowrap;
          box-shadow:0 4px 12px rgba(0,0,0,0.24);
          border:${isSelected ? "2.5px solid #F4B63D" : "2px solid #fff"};
          transform:translate(-50%,-50%);
        ">
          <span>${yard.avg_health_score}%</span>
          <span style="opacity:.9;font-weight:500;">${yard.name.split(" ").slice(0, 2).join(" ")}</span>
        </div>`,
        iconSize: [0, 0],
      });

      const marker = L.marker([yard.lat, yard.lng], { icon }).addTo(layer);
      marker.on("click", () => setSelectedId(yard.id));
    }

    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [55, 55], maxZoom: 9 });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 9);
    }
  }, [yards, selectedYard?.id]);

  async function handleCreateYard(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const res = await api.createYard({
        name: form.name,
        grower_name: form.grower_name,
        crop_type: form.crop_type,
        region: form.region,
        lat: Number(form.lat),
        lng: Number(form.lng),
        contracted_hives: Number(form.contracted_hives),
        rate_per_hive: Number(form.rate_per_hive),
        bloom_start: form.bloom_start,
        bloom_end: form.bloom_end,
        target_flight_hours: Number(form.target_flight_hours),
        notes: form.notes,
      });
      await onRefresh();
      setSelectedId(res.id);
      setShowAddForm(false);
      setForm((prev) => ({ ...prev, name: "", grower_name: "", region: "", notes: "" }));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save yard");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif-display text-3xl text-[#1D241E]">Orchard Pollination Yard Map</h2>
          <p className="text-sm text-[#5A655C]">
            Spatial view of deployed pollination contracts, colony health scores, and live orchard flight windows.
          </p>
        </div>
        <button
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg bg-[#1C3A2B] px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-[#254D39]"
        >
          {showAddForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showAddForm ? "Close Form" : "Add Orchard Yard"}
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleCreateYard}
          className="rounded-2xl border border-[#E5E0D5] bg-white p-5 shadow-sm"
        >
          <h3 className="mb-3 text-base font-semibold text-[#1D241E]">Register New Pollination Yard</h3>
          {formError && (
            <div className="mb-3 rounded-lg bg-[#FCEAE6] px-3 py-2 text-xs text-[#9E2A17]">{formError}</div>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-medium text-[#5A655C]">
              Yard / Block Name
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Swan Hill Almond Block 2"
                className="mt-1 w-full rounded-lg border border-[#D8D3C6] px-3 py-2 text-sm text-[#1D241E]"
              />
            </label>
            <label className="text-xs font-medium text-[#5A655C]">
              Grower / Client
              <input
                required
                value={form.grower_name}
                onChange={(e) => setForm({ ...form, grower_name: e.target.value })}
                placeholder="Riverbend Orchards"
                className="mt-1 w-full rounded-lg border border-[#D8D3C6] px-3 py-2 text-sm text-[#1D241E]"
              />
            </label>
            <label className="text-xs font-medium text-[#5A655C]">
              Crop Type
              <input
                required
                value={form.crop_type}
                onChange={(e) => setForm({ ...form, crop_type: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#D8D3C6] px-3 py-2 text-sm text-[#1D241E]"
              />
            </label>
            <label className="text-xs font-medium text-[#5A655C]">
              Region
              <input
                required
                value={form.region}
                onChange={(e) => setForm({ ...form, region: e.target.value })}
                placeholder="Swan Hill, VIC"
                className="mt-1 w-full rounded-lg border border-[#D8D3C6] px-3 py-2 text-sm text-[#1D241E]"
              />
            </label>
            <label className="text-xs font-medium text-[#5A655C]">
              Latitude
              <input
                type="number"
                step="0.0001"
                required
                value={form.lat}
                onChange={(e) => setForm({ ...form, lat: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#D8D3C6] px-3 py-2 font-mono-data text-sm text-[#1D241E]"
              />
            </label>
            <label className="text-xs font-medium text-[#5A655C]">
              Longitude
              <input
                type="number"
                step="0.0001"
                required
                value={form.lng}
                onChange={(e) => setForm({ ...form, lng: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#D8D3C6] px-3 py-2 font-mono-data text-sm text-[#1D241E]"
              />
            </label>
            <label className="text-xs font-medium text-[#5A655C]">
              Contracted Hives
              <input
                type="number"
                required
                value={form.contracted_hives}
                onChange={(e) => setForm({ ...form, contracted_hives: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#D8D3C6] px-3 py-2 font-mono-data text-sm text-[#1D241E]"
              />
            </label>
            <label className="text-xs font-medium text-[#5A655C]">
              Rate / Hive ($)
              <input
                type="number"
                required
                value={form.rate_per_hive}
                onChange={(e) => setForm({ ...form, rate_per_hive: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#D8D3C6] px-3 py-2 font-mono-data text-sm text-[#1D241E]"
              />
            </label>
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#D98218] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#BE6F12] disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Orchard Yard"}
            </button>
          </div>
        </form>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="overflow-hidden rounded-2xl border border-[#E5E0D5] bg-white shadow-sm lg:col-span-2">
          <div ref={mapContainerRef} className="h-[460px] w-full" />
        </div>

        <div className="space-y-3">
          {selectedYard ? (
            <div className="rounded-2xl border border-[#E5E0D5] bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F4F1E8] px-2.5 py-0.5 text-xs font-medium text-[#1C3A2B]">
                    <Sprout className="h-3.5 w-3.5" /> {selectedYard.crop_type}
                  </span>
                  <h3 className="mt-2 text-lg font-semibold text-[#1D241E]">{selectedYard.name}</h3>
                  <p className="text-xs text-[#5A655C]">
                    {selectedYard.grower_name} · {selectedYard.region}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                    selectedYard.status === "on_track"
                      ? "bg-[#EAF4EE] text-[#1C5C3A]"
                      : selectedYard.status === "attention"
                        ? "bg-[#FDF3E3] text-[#A8620B]"
                        : "bg-[#FCEAE6] text-[#B42F19]"
                  }`}
                >
                  {selectedYard.status === "on_track"
                    ? "On Track"
                    : selectedYard.status === "attention"
                      ? "Attention"
                      : "At Risk"}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#F9F7F2] p-3">
                  <div className="text-[11px] text-[#5A655C]">Hives Monitored</div>
                  <div className="mt-0.5 font-mono-data text-lg font-semibold text-[#1D241E]">
                    {selectedYard.active_hives} / {selectedYard.contracted_hives}
                  </div>
                </div>
                <div className="rounded-xl bg-[#F9F7F2] p-3">
                  <div className="text-[11px] text-[#5A655C]">Avg Health Score</div>
                  <div className="mt-0.5 font-mono-data text-lg font-semibold text-[#1C3A2B]">
                    {selectedYard.avg_health_score}%
                  </div>
                </div>
                <div className="rounded-xl bg-[#F9F7F2] p-3">
                  <div className="text-[11px] text-[#5A655C]">Avg Nectar Flow</div>
                  <div className="mt-0.5 font-mono-data text-lg font-semibold text-[#1D241E]">
                    {selectedYard.avg_daily_flow_kg >= 0 ? "+" : ""}
                    {selectedYard.avg_daily_flow_kg} kg/d
                  </div>
                </div>
                <div className="rounded-xl bg-[#F9F7F2] p-3">
                  <div className="text-[11px] text-[#5A655C]">Contract Value</div>
                  <div className="mt-0.5 font-mono-data text-lg font-semibold text-[#1D241E]">
                    ${selectedYard.contract_value.toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="mt-4 space-y-1.5 border-t border-[#ECE7DC] pt-3 text-xs text-[#5A655C]">
                <div className="flex justify-between">
                  <span>Bloom Window:</span>
                  <span className="font-mono-data text-[#1D241E]">
                    {selectedYard.bloom_start} → {selectedYard.bloom_end}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Coordinates:</span>
                  <span className="font-mono-data text-[#1D241E]">
                    {selectedYard.lat.toFixed(3)}, {selectedYard.lng.toFixed(3)}
                  </span>
                </div>
                {selectedYard.notes && <p className="pt-1 italic text-[#5A655C]">{selectedYard.notes}</p>}
              </div>

              <button
                onClick={() => onOpenReport(selectedYard.id)}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C3A2B] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#254D39]"
              >
                <FileBarChart2 className="h-4 w-4" />
                Open Orchard Bloom Report
              </button>
            </div>
          ) : null}

          <div className="rounded-2xl border border-[#E5E0D5] bg-white p-4 shadow-sm">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#5A655C]">
              All Yards ({yards.length})
            </h4>
            <div className="space-y-1.5">
              {yards.map((y) => (
                <button
                  key={y.id}
                  onClick={() => setSelectedId(y.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                    y.id === selectedYard?.id
                      ? "bg-[#EAF2EC] font-semibold text-[#1C3A2B]"
                      : "hover:bg-[#F9F7F2] text-[#1D241E]"
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#D98218]" />
                    <span className="truncate">{y.name}</span>
                  </span>
                  <span className="font-mono-data">{y.avg_health_score}%</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
