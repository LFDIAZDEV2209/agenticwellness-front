import { defineConfig } from "@playwright/test";

// KAN-152: servidor propio en background (puerto 3068); la API se simula con page.route.
export default defineConfig({
  testDir: ".",
  outputDir: "../../../test-results/ai-governance",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3068",
    viewport: { width: 1440, height: 1000 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
