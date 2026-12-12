import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildSync } from "esbuild";
import { lambdaExternals } from "../lib/game-lambda.ts";

/**
 * What each Lambda ships. The local platform (in-memory store, the in-process socket, the `Dev <name>`
 * sign-in) and test helpers exist for `npm run dev:server` and the tests: none may be reachable from
 * an entry, or the dev sign-in could be one import away from production.
 */
const entries = ["authorizer", "http", "purge", "socket", "turn", "worker"];
/** The socket pair is built from the socket-only slice: no scenarios, no engine, no zod, and small. */
const socketOnly = new Set(["authorizer", "socket"]);
/** Bytes each bundle may reach: about a quarter above what it is today, so growth is noticed but a dependency bump is not a failure. */
// The three that carry the scenarios grew from 1.4 to 1.76 MB when the Manifest content (422 items for Europe 1805, 52 for Spain 1936) was added to the data; the cap is now 10 MB (the owner's choice, 2026-12-04; it was 2.1 MB before), room for more scenario data. It still fails if the web app, map art or the local platform get in.
const caps: Readonly<Record<string, number>> = {
  authorizer: 300_000,
  http: 10_000_000,
  purge: 10_000_000,
  socket: 300_000,
  turn: 10_000_000,
  worker: 10_000_000
};

for (const name of entries) {
  test(`the ${name} Lambda's bundle holds no local platform, no dev sign-in and no test code`, () => {
    const out = mkdtempSync(join(tmpdir(), `bundle-${name}-`));
    const file = `${out}/index.js`;
    const result = buildSync({
      bundle: true,
      entryPoints: [new URL(`../../src/server/lambda/${name}.ts`, import.meta.url).pathname],
      external: [...lambdaExternals],
      format: "cjs",
      logLevel: "silent",
      metafile: true,
      minify: true,
      outfile: file,
      platform: "node",
      target: "node22"
    });
    assert.equal(result.errors.length, 0);
    const inputs = Object.keys(result.metafile.inputs);
    if (socketOnly.has(name)) {
      assert.ok(
        inputs.some((input) => input.endsWith("src/server/app/socket.ts")),
        "the socket application is in it"
      );
      assert.ok(
        inputs.some((input) => input.endsWith("src/server/platform/cloud/socket.ts")),
        "the cloud socket slice is in it"
      );
      for (const input of inputs)
        assert.ok(
          !/src\/scenarios\/|src\/main\/(engine|ai|game|scenarios)\/|node_modules\/zod\/|app\/index\.ts|platform\/cloud\/index\.ts/u.test(
            input
          ),
          `${input} is in a socket bundle`
        );
    } else {
      assert.ok(
        inputs.some((input) => input.endsWith("src/server/app/index.ts")),
        "the application is in it"
      );
      assert.ok(
        inputs.some((input) => input.endsWith("src/server/platform/cloud/index.ts")),
        "the cloud platform is in it"
      );
    }
    for (const input of inputs) {
      assert.ok(!input.includes("platform/local"), `${input} is the local platform`);
      assert.ok(!input.includes("src/test/") && !input.includes("scripts/"), `${input} is test or script code`);
      assert.ok(!input.endsWith("store/memory.ts"), `${input} is the in-memory store`);
      assert.ok(!input.includes("infra/node_modules"), input);
    }
    const text = readFileSync(file, "utf8");
    // The sign-in's pattern and its subject prefix.
    assert.ok(!text.includes("(?:Dev )?") && !text.includes("dev-${"), "the dev sign-in is in the bundle");
    assert.ok(statSync(file).size < (caps[name] ?? 0), `the bundle is ${String(statSync(file).size)} bytes`);
    rmSync(out, { force: true, recursive: true });
  });
}
