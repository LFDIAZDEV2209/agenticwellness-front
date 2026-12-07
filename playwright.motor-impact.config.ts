import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:51495";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "motor-parameter-impact.spec.ts",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 12_000 },
  use: {
    baseURL,
    locale: "es-CO",
    timezoneId: "America/Bogota",
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node node_modules/next/dist/bin/next dev --webpack -H 127.0.0.1 -p 51495",
    url: baseURL + "/login",
    env: { NEXT_PUBLIC_GATEWAY_URL: baseURL, NEXT_TELEMETRY_DISABLED: "1" },
    timeout: 180_000,
  },
});
