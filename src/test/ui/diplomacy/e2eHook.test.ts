// diplomacy-ui: the browser tests' hook on the store (`window.__e2eStore`) is behind `import.meta.env.MODE === "e2e"`, a compile-time constant: a production build holds none of it.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const assets = "build/dist/assets";

describe("the e2e store hook", () => {
  it.skipIf(!existsSync(assets))("is not in the production bundle", () => {
    const files = readdirSync(assets).filter((name) => name.endsWith(".js"));
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) expect(readFileSync(`${assets}/${name}`, "utf8"), name).not.toContain("__e2eStore");
    for (const name of files) expect(readFileSync(`${assets}/${name}`, "utf8"), name).not.toContain("__e2eAdvise");
    for (const name of files) expect(readFileSync(`${assets}/${name}`, "utf8"), name).not.toContain("__e2eSeed");
  });
});
