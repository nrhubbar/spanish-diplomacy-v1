// Fails when a shipped .js file still points at a source map: maps are built (sourcemap: "hidden")
// but must not be referenced, so browsers never fetch them. Usage: node scripts/check-no-sourcemap-refs.mjs [dist-dir]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

function jsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(path);
    return /\.(?:js|mjs)$/u.test(entry.name) ? [path] : [];
  });
}

const dist = process.argv[2] ?? "build/dist";
const offenders = jsFiles(dist).filter((file) => /^\/\/[#@] sourceMappingURL=/mu.test(readFileSync(file, "utf8")));
if (offenders.length > 0) {
  console.error(`::error::These files reference a source map:\n${offenders.join("\n")}`);
  process.exit(1);
}
console.log(`No source map references in ${dist}.`);
