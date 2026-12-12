import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { installabilityProblems } from "../scripts/check-installable.mjs";

const scripts = new URL("../scripts/", import.meta.url).pathname;

/** Runs publish-site.sh with a stub `aws` that records its arguments. */
function publish(): string[] {
  const dir = mkdtempSync(join(tmpdir(), "publish-"));
  const dist = join(dir, "dist");
  mkdirSync(dist);
  for (const f of ["index.html", "sw.js", "manifest.webmanifest"]) writeFileSync(join(dist, f), "x");
  const outputs = join(dir, "outputs.json");
  writeFileSync(
    outputs,
    JSON.stringify({ SpanishDiplomacySite: { BucketName: "bkt", DistributionId: "DIST", SiteUrl: "https://x/" } })
  );
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const log = join(dir, "aws.log");
  writeFileSync(
    join(bin, "aws"),
    `#!/usr/bin/env bash\necho "$*" >> "${log}"\n[[ "$*" == *create-invalidation* ]] && echo INV\nexit 0\n`,
    { mode: 0o755 }
  );
  const r = spawnSync("bash", [join(scripts, "publish-site.sh"), outputs, dist], {
    env: { ...process.env, PATH: `${bin}:${process.env["PATH"] ?? ""}`, STAGE: "prod" },
    encoding: "utf8"
  });
  assert.equal(r.status, 0, r.stderr);
  return readFileSync(log, "utf8").trim().split("\n");
}

test("publishing keeps hashed assets immutable and the service worker and manifest no-cache", () => {
  const calls = publish();
  const immutableSync = calls.find((c) => c.includes("immutable") && c.includes("--exclude *.html"))!;
  assert.ok(immutableSync.includes("--exclude *.map"), "source maps are not uploaded");
  assert.ok(immutableSync.includes("--exclude sw.js") && immutableSync.includes("--exclude manifest.webmanifest"));
  const sw = calls.find((c) => c.startsWith("s3 cp") && c.includes("/sw.js"))!;
  assert.match(sw, /--cache-control no-cache --content-type application\/javascript/);
  const manifest = calls.find((c) => c.startsWith("s3 cp") && c.includes("/manifest.webmanifest"))!;
  assert.match(manifest, /--cache-control no-cache --content-type application\/manifest\+json/);
  assert.equal(
    calls.filter((c) => c.includes("immutable") && c.includes("sw.js") && !c.includes("--exclude sw.js")).length,
    0
  );
  const icons = calls.find((c) => c.includes("--include icons/*"))!;
  assert.match(icons, /--cache-control public, max-age=3600/);
  assert.ok(immutableSync.includes("--exclude icons/*"));
  // sw.js and the manifest go up after the hashed assets and the HTML.
  const at = (needle: string): number => calls.findIndex((c) => c.includes(needle));
  assert.ok(
    at("--include *.html") < at("/sw.js") &&
      at("--exclude *.html") < at("--include *.html") &&
      at("--include *.html") < at("/manifest.webmanifest")
  );
  const invalidation = calls.find((c) => c.includes("create-invalidation"))!;
  assert.ok(
    invalidation.includes("/sw.js") &&
      invalidation.includes("/manifest.webmanifest") &&
      invalidation.includes("/index.html") &&
      invalidation.includes("/icons/*")
  );
});

test("the installability check wants a service worker and a manifest with name, icons, start_url and display", () => {
  const dist = (files: Record<string, string>): string => {
    const dir = mkdtempSync(join(tmpdir(), "dist-"));
    for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
    return dir;
  };
  const manifest = { name: "n", icons: [{ src: "i.png" }], start_url: "/", display: "standalone" };
  assert.deepEqual(installabilityProblems(dist({ "sw.js": "", "manifest.webmanifest": JSON.stringify(manifest) })), []);
  assert.deepEqual(installabilityProblems(dist({})), ["sw.js is missing", "manifest.webmanifest is missing"]);
  assert.deepEqual(installabilityProblems(dist({ "sw.js": "", "manifest.webmanifest": "{" })), [
    "manifest.webmanifest is not valid JSON"
  ]);
  assert.deepEqual(installabilityProblems(dist({ "sw.js": "", "manifest.webmanifest": "null" })), [
    "manifest.webmanifest is not an object"
  ]);
  assert.deepEqual(
    installabilityProblems(dist({ "sw.js": "", "manifest.webmanifest": JSON.stringify({ name: "n", icons: [] }) })),
    ["manifest has no start_url", "manifest has no display", "manifest has no icons"]
  );
});
