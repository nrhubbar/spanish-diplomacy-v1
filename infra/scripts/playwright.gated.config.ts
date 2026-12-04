import { defineConfig } from "@playwright/test";
import base from "../../playwright.config.ts";

// The root config for the smoke test against a deployed site that needs the dev gate's cookies:
// no local web server, and the signed cookies from gate-cookies.mjs as storage state. The audio
// preferences the root config seeds belong to its local origin and are not needed here.
export default defineConfig({
  ...base,
  testDir: "../../e2e",
  globalSetup: undefined,
  webServer: undefined,
  outputDir: "../../build/e2e/test-results",
  reporter: [["list"], ["html", { open: "never", outputFolder: "../../build/e2e/playwright-report" }]],
  use: { ...base.use, storageState: process.env["GATE_STORAGE_STATE"] }
});
