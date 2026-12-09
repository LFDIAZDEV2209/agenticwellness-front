import { defineConfig } from "@playwright/test";
import base from "./playwright.config";
const server = base.webServer;
if (!server || Array.isArray(server))
  throw new Error("Expected one ERP test server");
const baseURL = "http://localhost:5311";
export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: "appointments-hidden.spec.ts",
  use: { ...base.use, baseURL },
  webServer: {
    ...server,
    command: "yarn dev --port 5311",
    url: baseURL,
    reuseExistingServer: false,
    env: {
      ...server.env,
      NEXT_PUBLIC_APPOINTMENTS_ENABLED:
        process.env.AWA111_TEST_BUILD_ENABLED === "true" ? "true" : "false",
      APPOINTMENTS_RUNTIME_ENABLED: "false",
    },
  },
});
