// Prints the balance audit for both scenarios: every Manifest item's chosen price against the price table's
// suggestion (outliers marked), the same effect priced differently on different sides, each side's
// affordability and pace, and the trust and trade arithmetic. Plays no game and never runs the simulator.
//   node scripts/audit-prices.mjs            the whole report
//   node scripts/audit-prices.mjs prices     one section: prices, cross, pace or trust
// It runs the balance tests (src/test/balance) with AUDIT_PRINT=1 and prints what they emit; the exit code is
// the tests' (non-zero when an item is outside the tolerance).
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sections = {
  cross: ["CROSS-BEGIN", "CROSS-END"],
  pace: ["PACE-BEGIN", "PACE-END"],
  prices: ["AUDIT-BEGIN", "AUDIT-END"],
  trust: ["TRUST-BEGIN", "TRUST-END"]
};
const wanted = process.argv[2];
if (wanted !== undefined && !(wanted in sections)) {
  console.error(`Unknown section "${wanted}". Choose one of: ${Object.keys(sections).join(", ")}.`);
  process.exit(2);
}

const run = spawnSync("npx", ["vitest", "run", "src/test/balance", "--coverage.enabled=false", "--reporter=dot"], {
  cwd: root,
  encoding: "utf8",
  env: { ...process.env, AUDIT_PRINT: "1" },
  maxBuffer: 64 * 1024 * 1024
});
const text = `${run.stdout}\n${run.stderr}`;
for (const [name, [begin, end]] of Object.entries(sections)) {
  if (wanted !== undefined && wanted !== name) continue;
  for (const match of text.matchAll(new RegExp(`${begin}\\n([\\s\\S]*?)\\n${end}`, "g"))) console.log(`${match[1]}\n`);
}
if (run.status !== 0)
  console.error(
    text
      .split("\n")
      .filter((line) => /FAIL|Error|expected/.test(line))
      .join("\n")
  );
process.exit(run.status ?? 1);
