import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.AI_GOVERNANCE_PORT ?? 3068);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;

/**
 * KAN-152 · IA segura y avisos legales. La API se simula con page.route, así que
 * no necesita backend. Forma parte del gate del ERP (`yarn e2e:ai-governance`):
 * en CI arranca su propio `next dev` (mismo modo que el resto del gate, donde el
 * navegador llama al origen local y la simulación no choca con CORS).
 */
export default defineConfig({
  testDir: ".",
  outputDir: "../../../test-results/ai-governance",
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? "line" : "list",
  use: {
    baseURL,
    viewport: { width: 1440, height: 1000 },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `yarn dev --port ${PORT}`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        env: { NEXT_PUBLIC_APPLICATION_CODE: "erp" },
      },
});
