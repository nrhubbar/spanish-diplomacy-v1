// Installability check for a site build: the web app manifest and the service worker must exist at
// the root, and the manifest must be JSON with a name, icons, a start_url and a display mode.
// Usage: node infra/scripts/check-installable.mjs [dist-dir]   (default build/dist)
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** @returns {string[]} what is wrong; empty when the build is installable */
export function installabilityProblems(dist) {
  const problems = [];
  if (!existsSync(join(dist, "sw.js"))) problems.push("sw.js is missing");
  const path = join(dist, "manifest.webmanifest");
  if (!existsSync(path)) return [...problems, "manifest.webmanifest is missing"];
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return [...problems, "manifest.webmanifest is not valid JSON"];
  }
  if (typeof manifest !== "object" || manifest === null) return [...problems, "manifest.webmanifest is not an object"];
  for (const key of ["name", "start_url", "display"]) {
    if (typeof manifest[key] !== "string" || manifest[key] === "") problems.push(`manifest has no ${key}`);
  }
  if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) problems.push("manifest has no icons");
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const problems = installabilityProblems(process.argv[2] ?? "build/dist");
  if (problems.length > 0) {
    for (const problem of problems) console.error(`::error::${problem}`);
    process.exit(1);
  }
  console.log("Build is installable: manifest and service worker present.");
}
