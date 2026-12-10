// Checks the owner-owned budgets in project/budgets.json.
//   npm run budgets:check                  the initial chunk of build/dist (run `npm run build` first)
//   npm run budgets:check -- --sim <dir>   also a harness run's summary.json
// Exits 1 when a measured budget is missed. A miss is reported to the owner, never fixed by
// raising the budget.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const budgets = JSON.parse(readFileSync("project/budgets.json", "utf8"));
const lines = [];
let missed = false;
const report = (name, ok, detail) => {
  lines.push(`${ok ? "met   " : "MISSED"} ${name}: ${detail}`);
  if (!ok) missed = true;
};

// The initial chunk: the entry module and everything the page preloads with it.
const dist = "build/dist";
const html = join(dist, "index.html");
if (!existsSync(html)) {
  console.error("budgets: build/dist/index.html is missing; run `npm run build` first.");
  process.exit(2);
}
const page = readFileSync(html, "utf8");
const scripts = [
  ...page.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+)"/g),
  ...page.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="([^"]+)"/g)
].map((match) => match[1]);
const gzipKb =
  scripts.reduce((sum, src) => sum + gzipSync(readFileSync(join(dist, src.replace(/^\//, "")))).length, 0) / 1000;
const chunk = budgets.initialChunk.maxGzipKb;
report("initial chunk", gzipKb <= chunk, `${gzipKb.toFixed(2)} kB gzip against ${chunk} kB (${scripts.join(", ")})`);

// The guard (bundle-split): the first load holds the shell only. Nothing of the game may be in it,
// or a later engine or AI feature would land in first load by accident. It reads the modules the
// build's source maps list for the initial scripts; the game loads through `src/main/runtime/seam.ts`.
const forbidden = [
  [/^src\/main\/engine\//, "src/main/engine/"],
  [/^src\/main\/ai\//, "src/main/ai/"],
  [/^src\/main\/scenarios\/schema\//, "src/main/scenarios/schema/"],
  [/^src\/main\/scenarios\/loader/, "src/main/scenarios/loader*"],
  [/^src\/main\/presentation\//, "src/main/presentation/"],
  [/^src\/main\/map\//, "src/main/map/"],
  [/^src\/main\/remote\//, "src/main/remote/"],
  [
    /^src\/main\/tutorial\/(?!eligibility\.ts$|memory\.ts$|slice\.ts$)/,
    "src/main/tutorial/ (beyond eligibility.ts, memory.ts, slice.ts)"
  ],
  [/^src\/main\/state\/(store|gameSlice|commands|planning\/)/, "the game's store, reducer and planning (state/)"],
  [/^src\/main\/runtime\/install/, "src/main/runtime/install"],
  [/(^|\/)node_modules\/zod\//, "zod"]
];
const modules = scripts.flatMap((src) => {
  const map = join(dist, `${src.replace(/^\//, "")}.map`);
  return existsSync(map)
    ? JSON.parse(readFileSync(map, "utf8")).sources.map((source) =>
        source.replace(/^(?:\.\.\/)+(?:spanish-diplomacy-v1[^/]*\/)?/, "")
      )
    : [];
});
const intruders = modules.flatMap((module) =>
  forbidden.filter(([pattern]) => pattern.test(module)).map(([, name]) => `${module} (${name})`)
);
report(
  "first load holds the shell only",
  modules.length > 0 && intruders.length === 0,
  modules.length === 0
    ? "no source maps to read (build with sourcemap)"
    : intruders.length === 0
      ? `${modules.length} modules, none of the game's`
      : `game code in first load: ${intruders.slice(0, 8).join(", ")}${intruders.length > 8 ? ` and ${intruders.length - 8} more` : ""}`
);

// The game, for information (no budget): what `loadGame()` brings in. The install chunk's static closure is
// the code; the first tap also fetches every scenario's map, scenario and plugin chunks and the
// wording (`manifestWords`), which the closure reaches by dynamic import. Both are printed.
const install = readdirSync(join(dist, "assets")).filter((name) => /^install-.*\.js$/.test(name));
if (install.length === 1) {
  const initialNames = new Set(scripts.map((src) => src.replace(/^\/assets\//, "")));
  const closure = (followDynamic) => {
    const seen = new Set();
    // Dynamic imports are followed from the install chunk only: what it asks for at once, not what a screen asks for later.
    const walk = (file, root = false) => {
      if (seen.has(file) || !existsSync(join(dist, "assets", file))) return;
      seen.add(file);
      const code = readFileSync(join(dist, "assets", file), "utf8");
      for (const [, name] of code.matchAll(/(?:^|[;\n])\s*import[^'"]*?from\s*["']\.\/([^"']+)["']/g)) walk(name);
      for (const [, name] of code.matchAll(/(?:^|[;\n])\s*import\s*["']\.\/([^"']+)["']/g)) walk(name);
      if (followDynamic && root)
        for (const [, name] of code.matchAll(/(?:\bimport\(|["'`])(?:\.\/|assets\/)([A-Za-z0-9_.-]+\.js)["'`]/g))
          walk(name);
    };
    walk(install[0], true);
    const files = [...seen].filter((name) => !initialNames.has(name));
    return {
      files,
      kb: files.reduce((sum, name) => sum + gzipSync(readFileSync(join(dist, "assets", name))).length, 0) / 1000
    };
  };
  const code = closure(false);
  const first = closure(true);
  const round = (kb) => Math.ceil((kb * 1.15) / 5) * 5;
  lines.push(`info   game chunk, static closure (${code.files.length} files): ${code.kb.toFixed(2)} kB gzip`);
  lines.push(
    `info   game on the first tap, with every scenario's map, scenario and plugin chunk and the wording (${first.files.length} files): ${first.kb.toFixed(2)} kB gzip. No budget is set; the owner may want one near ${round(first.kb)} kB (15% headroom, rounded up to 5).`
  );
  if (process.env["BUDGETS_LIST"] !== undefined) console.log(first.files.join(" "));
}

// A harness run, when one is named: the first object in its summary with games, freezes and wins.
const simIndex = process.argv.indexOf("--sim");
if (simIndex !== -1) {
  const summary = JSON.parse(readFileSync(join(process.argv[simIndex + 1], "summary.json"), "utf8"));
  const find = (value) => {
    if (value === null || typeof value !== "object") return undefined;
    if ("games" in value && "freezes" in value && "wins" in value) return value;
    for (const child of Object.values(value)) {
      const hit = find(child);
      if (hit !== undefined) return hit;
    }
    return undefined;
  };
  const metrics = find(summary);
  if (metrics === undefined) {
    console.error("budgets: no games, freezes and wins found in the summary.");
    process.exit(2);
  }
  const { games, maxFreezeRate, minWinShareOfDecided } = budgets.harness;
  const decided = metrics.decided ?? Object.values(metrics.wins).reduce((sum, entry) => sum + (entry.wins ?? entry), 0);
  report("harness games", metrics.games >= games, `${metrics.games} games against ${games}`);
  report(
    "freeze rate",
    metrics.freezes / metrics.games <= maxFreezeRate,
    `${(metrics.freezes / metrics.games).toFixed(3)} against ${maxFreezeRate}`
  );
  for (const [faction, entry] of Object.entries(metrics.wins)) {
    const wins = typeof entry === "number" ? entry : entry.wins;
    const share = decided === 0 ? 0 : wins / decided;
    report(
      `win share, ${faction}`,
      share >= minWinShareOfDecided,
      `${share.toFixed(3)} of decided games against ${minWinShareOfDecided}`
    );
  }
}

console.log(lines.join("\n"));
process.exit(missed ? 1 : 0);
