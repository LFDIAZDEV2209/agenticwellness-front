import { defineConfig } from "@playwright/test";

/** KAN-189 · Suscripciones: servidor ERP existente y transporte HTTP sintético (sin datos compartidos). */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "subscriptions.spec.ts",
  outputDir: "test-results/subscriptions",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3062",
    headless: true,
    viewport: { width: 1440, height: 900 },
    locale: "es-CO",
    timezoneId: "America/Bogota",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
