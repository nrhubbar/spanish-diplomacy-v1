import { defineConfig } from "vitest/config";
import { resolveTarget } from "./integration/support/env.ts";

/**
 * The headless API suite (integration/README.md): `npm run test:api` (local server, started by
 * the global setup) and `npm run test:api:dev` (the deployed dev stage). Not part of `test:unit`
 * or the coverage gate: its files end in `.api.ts`, which the unit config does not pick up.
 */
const target = resolveTarget(process.env);

if (target.kind === "skip") {
  // One clear line, then an empty, passing run: the dev stage has no test users yet.
  console.log(`[api-integration] SKIPPED: ${target.reason}.`);
  // In GitHub Actions this shows as a yellow warning on the run, so a skipped dev API suite is not mistaken for a pass.
  if (process.env["GITHUB_ACTIONS"] === "true") {
    console.log(`::warning title=Dev API tests skipped::The dev API integration tests did not run: ${target.reason}.`);
  }
  process.exitCode = 0;
}

export default defineConfig({
  test:
    target.kind === "skip"
      ? { include: [], passWithNoTests: true }
      : {
          environment: "node",
          // A deployed stage throttles at 10 calls a second for everyone: the suites take turns there.
          fileParallelism: target.kind !== "dev",
          globalSetup: ["integration/global-setup.ts"],
          hookTimeout: 180_000,
          include: ["integration/suites/**/*.api.ts"],
          pool: "forks",
          reporters: ["default"],
          setupFiles: ["integration/setup.ts"],
          // One test is a whole game or a turn clock: far more than a unit. Generous, because a busy machine runs it slowly and a longer limit only lengthens a test that would fail.
          testTimeout: 300_000
        }
});
