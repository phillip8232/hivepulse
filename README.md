# HivePulse — Open-Source Commercial Pollination & Hive Telemetry

[![Support on Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20HivePulse-D98218?style=flat&logo=ko-fi&logoColor=white)](https://ko-fi.com/phillip8232)
[![License: MIT](https://img.shields.io/badge/License-MIT-1C3A2B.svg)](LICENSE)
[![Self-Hosting Guide](https://img.shields.io/badge/Docs-GitHub%20Pages-1C3A2B.svg)](https://phillip8232.github.io/hivepulse/)

**HivePulse** is a self-hosted, hardware-agnostic hive telemetry API and pollination audit dashboard built on **Cloudflare Workers, Hono, D1 (SQLite), React, and Vite**.

It turns raw hive scale, brood-nest temperature, and orchard weather streams into practical apiculture signals: **nectar flow rates**, **brood thermoregulation & queen-loss alerts**, **swarm/theft drop detection**, **Varroa mite growth forecasts**, and **grower-ready Orchard Bloom Proof-of-Service PDF reports**.

> **Free to self-host:** Because HivePulse runs on Cloudflare Workers + D1 SQLite with zero external paid weather keys (it uses [Open-Meteo](https://open-meteo.com/)), a small-to-mid commercial apiary can host its own private instance well within Cloudflare's free tier.

---

## Table of Contents

1. [Why HivePulse?](#why-hivepulse)
2. [Architecture Overview](#architecture-overview)
3. [Quick Start (Run Locally in 2 Minutes)](#quick-start-run-locally-in-2-minutes)
4. [Self-Hosting on Cloudflare Workers + D1](#self-hosting-on-cloudflare-workers--d1)
5. [Connecting Real Hive Hardware](#connecting-real-hive-hardware)
   - [Option A: BroodMinder CSV Exports](#option-a-broodminder-csv-exports)
   - [Option B: Generic CSV Upload](#option-b-generic-csv-upload)
   - [Option C: LoRaWAN / The Things Network (TTN) Webhooks](#option-c-lorawan--the-things-network-ttn-webhooks)
   - [Option D: DIY ESP32 + HX711 Scale + DS18B20 Probe](#option-d-diy-esp32--hx711-scale--ds18b20-probe)
6. [Biological Models & Alert Thresholds](#biological-models--alert-thresholds)
7. [REST API Reference](#rest-api-reference)
8. [Orchard Proof-of-Service Bloom Reports](#orchard-proof-of-service-bloom-reports)
9. [Publishing the Example GitHub Pages Site](#publishing-the-example-github-pages-site)
10. [Project Structure](#project-structure)
11. [License](#license)

---

## Why HivePulse?

Most beehive monitoring tools lock your data into proprietary hardware subscriptions, while commercial pollination contracts (almonds, avocados, apples, berries, kiwifruit) are still tracked on clipboards and spreadsheets.

HivePulse gives beekeepers, pollination brokers, and ag-tech tinkerers:
- **Zero vendor lock-in:** Ingest from BroodMinder CSVs, LoRaWAN gateways, DIY ESP32 scales, or custom scripts into one SQLite database you own.
- **Actionable biology, not just raw graphs:** Automatic detection of chilled brood, swarm departures, nectar dearth, and rising Varroa pressure.
- **Proof-of-service for growers:** Combine colony strength with orchard-level Open-Meteo weather to calculate **Effective Pollination Flight Hours** and export clean print-to-PDF audit reports.
- **Private & cheap to operate:** Runs on edge Workers + D1 with SHA-256 hashed webhook keys.

---

## Architecture Overview

```text
┌─────────────────────────────┐      CSV / JSON Webhook (X-API-Key)
│  Field Sensors & Exports    │ ───────────────────────────────────┐
│  • BroodMinder CSV          │                                    ▼
│  • LoRaWAN / TTN Gateways   │                    ┌──────────────────────────────┐
│  • DIY ESP32 / HX711 Scales │                    │  Cloudflare Worker (Hono)    │
└─────────────────────────────┘                    │  • /api/v1/ingest (& /csv)   │
                                                   │  • Biology Analytics Engine  │
┌─────────────────────────────┐   Live Weather     │  • Open-Meteo Flight Model   │
│  Open-Meteo Weather API     │ ──────────────────▶│  • SHA-256 API Key Auth      │
│  (Free, no API key needed)  │                    └──────────┬──────────┬────────┘
└─────────────────────────────┘                               │          │
                                             SQLite Queries   ▼          ▼  Static SPA Assets
                                                   ┌────────────────┐  ┌─────────────────────┐
                                                   │ Cloudflare D1  │  │ React + Vite UI     │
                                                   │ yards / hives  │  │ • Hive Health       │
                                                   │ telemetry/keys │  │ • Leaflet Yard Map  │
                                                   └────────────────┘  │ • Bloom Audit PDF   │
                                                                       └─────────────────────┘
```

---

## Quick Start (Run Locally in 2 Minutes)

### Prerequisites
- **Node.js 22.18+** and **npm 10+** (`node -v` to verify)
- **Git**

### 1. Clone and install
```bash
git clone https://github.com/phillip8232/hivepulse.git
cd hivepulse
npm install
```

### 2. Start the local dev server
```bash
npm run dev
```
Open **http://localhost:5173/** in your browser.

On first load, HivePulse automatically initializes a local SQLite database inside `.wrangler/` and seeds a realistic demo operation (**3 commercial orchard yards**, **9 sentinel hives**, and **720 telemetry readings**) so you can explore every chart, alert, map pin, and bloom report immediately.

### 3. Run checks & tests
```bash
npm run typecheck   # Strict TypeScript checks across client, worker, and shared models
npm test            # Vitest unit tests for biological models & BroodMinder CSV parser
npm run build       # Production Cloudflare Worker + static frontend bundle
```

---

## Self-Hosting on Cloudflare Workers + D1

You can deploy your own private, always-on instance to Cloudflare in ~5 minutes.

### Step 1: Install and sign in to the Cloudflare CLI (`cf`)
```bash
npm install -g cf
cf auth login
```

### Step 2: Create your production D1 database
```bash
cf d1 create hivepulse-db
```
Copy the returned `uuid` (Database ID).

### Step 3: Bind your D1 Database ID
Open [`cloudflare.config.ts`](cloudflare.config.ts) and replace the placeholder `id` with your new D1 database UUID:

```ts
    env: {
      DB: {
        type: "d1",
        name: "hivepulse-db",
        id: "YOUR-D1-DATABASE-UUID-HERE",
      },
    },
```

### Step 4: Apply the database schema to remote D1
```bash
npx wrangler d1 migrations apply hivepulse-db --remote
```
*(Or execute `migrations/0001_initial.sql` against your remote D1 database via the Cloudflare Dashboard SQL console.)*

### Step 5: Build and deploy
```bash
npm run build
cf deploy
```
Cloudflare will print your live URL (e.g., `https://hivepulse.<your-subdomain>.workers.dev`).

### Step 6: Lock down webhook ingestion immediately
1. Open your deployed site and click the **API & Keys** tab.
2. Click **Generate Key** (e.g., label it `Production LoRaWAN Gateway`).
3. Copy and save the `hp_live_...` key securely.

> **Important Security Note:** When zero API keys exist in the database, `POST /api/v1/ingest` runs in open demo mode so first-time setup is effortless. **As soon as you create your first API key**, HivePulse enforces `X-API-Key` authentication (hashed with SHA-256 and verified in constant time) on all JSON webhook requests.
>
> **Tip for private dashboards:** Put your Worker URL behind **Cloudflare Access (Zero Trust)** (free for up to 50 users) to protect the dashboard UI while allowing your IoT gateways to hit `/api/v1/ingest` with their `X-API-Key` header.

### Step 7: Clear demo data (optional)
When you're ready to add your own orchard yards and hives, register them via the **Yard Map** tab or `POST /api/v1/yards`, or clear the demo rows via D1 SQL:
```sql
DELETE FROM telemetry;
DELETE FROM hives;
DELETE FROM yards;
```

---

## Connecting Real Hive Hardware

HivePulse is intentionally hardware-agnostic. Any device or export that produces timestamps plus weight (`kg` or `lbs`) and/or temperature (`°C` or `°F`) works out of the box.

### Option A: BroodMinder CSV Exports
Export your hive logs from MyBroodMinder as `.csv`, open the **CSV & Webhook** tab, choose the target orchard yard, and drop the file in.

HivePulse automatically detects BroodMinder headers (`Timestamp_UTC`, `Device_ID`, `Weight_lbs`, `Temperature_F`, `Humidity`, `Outside_Temp_F`), converts `lbs → kg` and `°F → °C`, and auto-registers new hive IDs.

You can also upload BroodMinder CSVs via `curl`:
```bash
curl -X POST "https://YOUR_WORKER_URL/api/v1/ingest/csv?yard_id=yard-sunraysia-almond" \
  -H "Content-Type: text/csv" \
  --data-binary @broodminder-export.csv
```

### Option B: Generic CSV Upload
Any CSV with a header row matching standard names works:
```csv
recorded_at,hive_id,weight_kg,brood_temp_c,ambient_temp_c,humidity_pct,wind_kmh,rain_mm
2026-12-15T06:00:00Z,HIVE-01,42.30,35.10,19.4,56.0,8.5,0
2026-12-15T09:00:00Z,HIVE-01,42.05,35.20,23.1,51.0,11.2,0
```
If your sensor export doesn't include a `hive_id` column, pass `?hive_id=HIVE-01` in the query string (or enter it in the **Fallback Hive ID** box in the UI).

### Option C: LoRaWAN / The Things Network (TTN) Webhooks
Point a Custom Webhook in TTN (or ChirpStack / Helium) to:
- **URL:** `https://YOUR_WORKER_URL/api/v1/ingest`
- **Method:** `POST`
- **Headers:** `Content-Type: application/json` and `X-API-Key: hp_live_...`

Map your decoded uplink payload to:
```json
{
  "hive_id": "HIVE-AL-01",
  "recorded_at": "2026-12-15T11:30:00Z",
  "weight_kg": 44.6,
  "brood_temp_c": 35.1,
  "ambient_temp_c": 23.4,
  "humidity_pct": 54.0,
  "wind_kmh": 9.5,
  "rain_mm": 0,
  "source": "lorawan"
}
```
You can also send batches of up to 500 readings in a single request using `{ "readings": [ ... ] }`.

### Option D: DIY ESP32 + HX711 Scale + DS18B20 Probe
For DIY builders running a solar ESP32 with an HX711 load-cell amplifier and a DS18B20 brood-nest temperature probe, push a reading every 1–3 hours over Wi-Fi or LTE-M:

```cpp
#include <WiFi.h>
#include <HTTPClient.h>

const char* ENDPOINT = "https://YOUR_WORKER_URL/api/v1/ingest";
const char* API_KEY  = "hp_live_your_key_here";

void postTelemetry(float weightKg, float broodTempC, float ambientTempC, float humidityPct) {
  HTTPClient http;
  http.begin(ENDPOINT);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-API-Key", API_KEY);

  String payload = "{";
  payload += "\"hive_id\":\"HIVE-ESP32-01\",";
  payload += "\"weight_kg\":" + String(weightKg, 2) + ",";
  payload += "\"brood_temp_c\":" + String(broodTempC, 2) + ",";
  payload += "\"ambient_temp_c\":" + String(ambientTempC, 1) + ",";
  payload += "\"humidity_pct\":" + String(humidityPct, 1) + ",";
  payload += "\"source\":\"esp32\"";
  payload += "}";

  int code = http.POST(payload);
  Serial.printf("HivePulse ingest HTTP %d\n", code);
  http.end();
}
```

---

## Biological Models & Alert Thresholds

All biological models live in [`src/shared/analytics.ts`](src/shared/analytics.ts) and are pure, inspectable TypeScript functions:

| Signal | Method / Threshold | Triggered Alert |
| :--- | :--- | :--- |
| **Brood Thermoregulation** | Optimal honeybee brood band: `33.5–36.5 °C`. Evaluates 24h average and 48h in-band stability. | `CHILLED_BROOD` (`< 32.0 °C` sustained — queen loss / collapse), `OVERHEATING` (`> 38.2 °C`), `BROOD_INSTABILITY` (`< 70%` in band) |
| **Nectar Flow vs. Dearth** | Computes daily median weights (filtering out midday forager departure dips and rain spikes) across recent days. | `active_nectar_flow` (`≥ +0.25 kg/day`), `DEARTH_RISK` (`≤ -0.22 kg/day`) |
| **Swarm & Theft Detection** | Inspects consecutive readings within `≤ 3.5h`. | `SWARM_SUSPECTED` (`1.2–5.0 kg` sharp persistent drop), `THEFT_OR_KNOCKDOWN` (`≥ 5.0 kg` sudden drop) |
| **Varroa Mite Forecast** | Exponential brood-cycle doubling model (`~32`-day doubling time from `last_varroa_treatment_date` & baseline wash %). | `VARROA_ELEVATED` (`≥ 2.0%`), `VARROA_CRITICAL` (`≥ 3.0%` action threshold) |
| **Effective Pollination Hours** | Hourly honeybee foraging efficiency (`temp ≥ 12 °C`, peak `18–34 °C`; `wind < 30 km/h`, peak `≤ 15 km/h`; `rain < 0.5 mm/h`; daylight only) multiplied by colony strength factor (`frames_of_bees / 8`, penalized if brood is unstable). | Used to compute **Contract Fulfillment %** and **Verification Grade** (*Verified Strong*, *Meets Standard*, *Needs Inspection*) |

---

## REST API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Service status and database row counts (`yards`, `hives`, `telemetryReadings`) |
| `GET` | `/api/v1/yards` | List all orchard pollination yards with aggregate health scores, flows, and contract values |
| `POST` | `/api/v1/yards` | Register a new orchard pollination yard (coordinates, crop, bloom window, contracted hives) |
| `GET` | `/api/v1/yards/:id/report` | Generate a live **Orchard Bloom Proof-of-Service Report** (Open-Meteo weather + flight hours + hive roster) |
| `GET` | `/api/v1/hives` | List all hives (optional `?yard_id=...` filter) with live health scores, flows, Varroa forecasts, and alerts |
| `POST` | `/api/v1/hives` | Register or update a sentinel hive |
| `GET` | `/api/v1/hives/:id/telemetry` | Fetch full time-series telemetry and computed biological analytics for one hive |
| `POST` | `/api/v1/ingest` | Ingest a single JSON telemetry object or `{ "readings": [...] }` batch (`X-API-Key` enforced once keys exist) |
| `POST` | `/api/v1/ingest/csv` | Upload Generic or BroodMinder CSV telemetry (`?yard_id=...&hive_id=...` optional) |
| `GET` | `/api/v1/sample-csv` | Download ready-to-test sample CSV (`?style=generic` or `?style=broodminder`) |
| `GET` / `POST` / `DELETE` | `/api/v1/keys` (`/api/v1/keys/:id`) | Manage SHA-256 hashed webhook API keys |
| `POST` | `/api/v1/seed` | Reset and re-seed the demo commercial pollination dataset |

---

## Orchard Proof-of-Service Bloom Reports

1. Open the **Bloom Report** tab (or click **Open Orchard Bloom Report** from any pin on the **Yard Map**).
2. Select an orchard block — HivePulse pulls recent hourly temperature, wind, and precipitation for the yard's exact GPS coordinates via Open-Meteo.
3. Click **Export / Print PDF** — dedicated `@media print` stylesheets strip navigation chrome and format a clean, multi-section grower audit ready to attach to pollination invoices.

---

## Publishing the Example GitHub Pages Site

This repo includes a standalone, zero-build static documentation & self-hosting guide in [`docs/index.html`](docs/index.html) along with a GitHub Actions workflow in [`.github/workflows/pages.yml`](.github/workflows/pages.yml).

To publish it on GitHub Pages:
1. Push this repository to GitHub (and replace `phillip8232/hivepulse` in `docs/index.html` and `README.md` with your repository path).
2. Go to **Settings → Pages** in your GitHub repo.
3. Under **Build and deployment → Source**, choose **GitHub Actions** (or **Deploy from a branch → `main` → `/docs`**).
4. Your static project landing page & full self-hosting guide will go live at `https://phillip8232.github.io/hivepulse/`.

---

## Project Structure

```text
hivepulse/
├── cloudflare.config.ts          # Cloudflare Workers, D1 binding, assets & observability config
├── migrations/
│   └── 0001_initial.sql          # SQLite schema for yards, hives, telemetry, and api_keys
├── docs/
│   └── index.html                # Standalone static GitHub Pages showcase & self-hosting guide
├── .github/workflows/
│   ├── ci.yml                    # Typecheck, Vitest, and production build checks
│   └── pages.yml                 # Automatic GitHub Pages deployment for docs/
├── src/
│   ├── shared/
│   │   ├── types.ts              # Shared TypeScript interfaces
│   │   ├── analytics.ts          # Pure biological & pollination flight-hour models
│   │   ├── analytics.test.ts     # Vitest unit test suite
│   │   └── csv.ts                # Generic & BroodMinder CSV auto-parser
│   ├── worker/
│   │   ├── index.ts              # Hono REST API routes & validation
│   │   ├── auth.ts               # Web Crypto SHA-256 API key generation & verification
│   │   ├── weather.ts            # Open-Meteo hourly orchard weather client
│   │   └── seed.ts               # Commercial pollination demo dataset generator
│   └── client/
│       ├── App.tsx               # Main dashboard shell & Hive Health tab
│       └── components/           # TelemetryCharts, YardMapTab, BloomReportTab, IngestTab, ApiDocsTab
└── LICENSE                       # MIT License
```

---

## Support This Project

HivePulse is free and MIT open source. If it saves you time during pollination season or helps you ditch a proprietary hive-scale subscription, consider supporting development on Ko-fi:

[![Support on Ko-fi](https://img.shields.io/badge/Support%20on%20Ko--fi-ko--fi.com%2Fphillip8232-D98218?style=for-the-badge&logo=ko-fi&logoColor=white)](https://ko-fi.com/phillip8232)

---

## License

Released under the [MIT License](LICENSE). Use it freely for your apiary, pollination contracts, research lab, or commercial tools.
