export interface HourlyWeatherPoint {
  time: string;
  tempC: number;
  windKmh: number;
  rainMm: number;
  isDay: boolean;
}

interface OpenMeteoResponse {
  hourly?: {
    time?: string[];
    temperature_2m?: number[];
    wind_speed_10m?: number[];
    precipitation?: number[];
    is_day?: number[];
  };
}

/**
 * Fetches recent hourly weather for an orchard yard from Open-Meteo (free, no API key required).
 * Falls back cleanly to null if network is unavailable or times out.
 */
export async function fetchOpenMeteoHourly(
  lat: number,
  lng: number,
  pastDays = 10
): Promise<HourlyWeatherPoint[] | null> {
  const clampedDays = Math.max(1, Math.min(30, pastDays));
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", lat.toFixed(4));
  url.searchParams.set("longitude", lng.toFixed(4));
  url.searchParams.set("hourly", "temperature_2m,wind_speed_10m,precipitation,is_day");
  url.searchParams.set("past_days", String(clampedDays));
  url.searchParams.set("forecast_days", "1");
  url.searchParams.set("timezone", "auto");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;

    const json = (await res.json()) as OpenMeteoResponse;
    const h = json.hourly;
    if (!h?.time || !h.temperature_2m) return null;

    const points: HourlyWeatherPoint[] = [];
    for (let i = 0; i < h.time.length; i++) {
      const temp = h.temperature_2m[i];
      if (typeof temp !== "number") continue;
      points.push({
        time: h.time[i],
        tempC: temp,
        windKmh: h.wind_speed_10m?.[i] ?? 8,
        rainMm: h.precipitation?.[i] ?? 0,
        isDay: (h.is_day?.[i] ?? 1) === 1,
      });
    }
    return points.length > 0 ? points : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
