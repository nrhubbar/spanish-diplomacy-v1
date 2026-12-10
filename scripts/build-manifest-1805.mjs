// Assembles the Manifest block of Europe 1805 from its parts and writes it into scenario.json.
//   manifest/common.json          the common branch and the slot defaults
//   manifest/rivalry-<card>.json  contested items (branch `rivalry`, ids `rivalry-...`), one file per content card
//   manifest/<faction-id>.json    one side: { factionId, branches, items, plan: { id, items }, sources }
// Run with `npm run manifest:build:1805`. `--check` writes nothing and exits 1 if scenario.json differs;
// `--print` prints the assembled block. The order is fixed (common first, then sides in the scenario's own
// faction order), so a rerun gives no diff.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const scenarioPath = join(root, "src/scenarios/third-coalition-1805/scenario.json");
const partsDir = join(root, "src/scenarios/third-coalition-1805/manifest");

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

/** The scenario file is written with ASCII escapes (as Python's json.dumps does), so a rerun keeps the diff small. */
export const render = (document) =>
  `${JSON.stringify(document, null, 2).replace(/[\u0080-￿]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`)}\n`;

const dedupe = (list, key) => {
  const seen = new Set();
  return list.filter((entry) => {
    const id = key(entry);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
};

/**
 * Merges common.json, every rivalry file and every `<faction-id>.json` present into one `manifest` block, and collects
 * the book sources the files declare (`sources: [{id, title, url?}]`, in any file, cited from any file) into the
 * scenario's own `sources` list. Returns `{ block, sources }`.
 */
export function assemble(document, dir = partsDir) {
  const common = existsSync(join(dir, "common.json"))
    ? readJson(join(dir, "common.json"))
    : { branches: [], items: [], sources: [] };
  const order = document.factions.map((faction) => faction.id);
  const known = new Set(order);
  const names = readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort();
  const rivalries = names.filter((name) => name.startsWith("rivalry-")).map((name) => readJson(join(dir, name)));
  const sides = names
    .filter((name) => name !== "common.json" && !name.startsWith("rivalry-"))
    .map((name) => ({ name, part: readJson(join(dir, name)) }));
  for (const { name, part } of sides) {
    if (part.factionId !== name.slice(0, -5) || !known.has(part.factionId))
      throw new Error(`${name}: factionId must be the file name and a faction of the scenario`);
  }
  sides.sort((a, b) => order.indexOf(a.part.factionId) - order.indexOf(b.part.factionId));
  const parts = [common, ...rivalries, ...sides.map((side) => side.part)];
  const branches = dedupe(
    parts.flatMap((part) => part.branches ?? []),
    (branch) => branch.id
  );
  const items = parts.flatMap((part) => part.items ?? []);
  const defined = new Set(branches.map((branch) => branch.id));
  for (const item of items)
    if (!defined.has(item.branch))
      throw new Error(`item "${item.id}" is in branch "${item.branch}", which no file defines`);
  const declared = new Map();
  for (const part of parts) {
    for (const source of part.sources ?? []) {
      const earlier = declared.get(source.id);
      if (earlier !== undefined && JSON.stringify(earlier) !== JSON.stringify(source))
        throw new Error(`source "${source.id}" is declared twice with different text`);
      declared.set(source.id, source);
    }
  }
  const block = {
    branches,
    items,
    plans: sides
      .filter((side) => side.part.plan !== undefined)
      .map((side) => ({ id: side.part.plan.id, factionId: side.part.factionId, items: side.part.plan.items })),
    slots: common.slots ?? { base: 1, max: 2 },
    sources: []
  };
  if (common.note !== undefined) block.note = common.note;
  // The scenario's own sources stay in place; the declared ones follow them, in file order.
  const sources = [...document.sources.filter((source) => !declared.has(source.id)), ...declared.values()];
  return { block, sources };
}

export const assembleBlock = (document, dir = partsDir) => assemble(document, dir).block;

export const withBlock = (document, block, sources = document.sources) => ({ ...document, sources, manifest: block });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = readFileSync(scenarioPath, "utf8");
  const document = JSON.parse(text);
  const { block, sources } = assemble(document);
  if (process.argv.includes("--print")) {
    process.stdout.write(`${JSON.stringify(block, null, 2)}\n`);
  } else {
    const next = render(withBlock(document, block, sources));
    if (process.argv.includes("--check")) {
      if (next !== text) {
        console.error("scenario.json is out of date: run npm run manifest:build:1805");
        process.exit(1);
      }
    } else if (next !== text) {
      writeFileSync(scenarioPath, next);
      console.log(`wrote the manifest block: ${block.items.length} items, ${block.plans.length} plans`);
    } else {
      console.log("scenario.json is up to date");
    }
  }
}
