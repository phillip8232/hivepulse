import type { CloudflareConfig } from "@cloudflare/vite-plugin";

export default {
  worker: {
    name: "hivepulse",
    entrypoint: "./src/worker/index.ts",
    compatibilityDate: "2026-12-15",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      DB: {
        type: "d1",
        name: "hivepulse-db",
        id: "00000000-0000-0000-0000-000000000001",
      },
    },
    observability: {
      enabled: true,
      logs: {
        enabled: true,
        headSamplingRate: 1,
      },
      traces: {
        enabled: true,
        headSamplingRate: 0.1,
      },
    },
  },
} satisfies CloudflareConfig;
