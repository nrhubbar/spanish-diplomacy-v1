// manifest-ui: the drawing library is not in the first load, and a game with no Manifest block loads nothing of it.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chooseViewMode } from "../../../main/screens/manifest/viewMode";
import { worldCard } from "../../../main/screens/shell/TopCards";
import { selectWorldTab } from "../../../main/screens/shell/worldTab";
import { spainWithoutManifest } from "../../support";
import { front, planningStore, red, resetScreen, started } from "./harness";

const loaded = vi.hoisted(() => ({ library: false }));
vi.mock("@xyflow/react", async (importActual) => {
  loaded.library = true;
  return importActual();
});

afterEach(() => { cleanup(); resetScreen(); loaded.library = false; });

const root = resolve("src/main");

/** The files a module reaches by static imports only: `import()` is a boundary the bundler splits at. */
function staticGraph(entry: string): ReadonlySet<string> {
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/^(?:import|export)\s[^;]*?from\s+"([^"]+)"|^import\s+"([^"]+)"/gmu)) {
      const specifier = match[1] ?? match[2] ?? "";
      if (!specifier.startsWith(".")) {
        seen.add(specifier);
        continue;
      }
      const base = join(dirname(file), specifier);
      const found = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
      if (found !== undefined) visit(found);
    }
  };
  visit(entry);
  return seen;
}

describe("the first load", () => {
  const graph = staticGraph(join(root, "main.tsx"));

  it("reaches no drawing library and none of the Manifest screen's tree", () => {
    expect(graph.size).toBeGreaterThan(100);
    expect([...graph].filter((file) => file.includes("@xyflow"))).toEqual([]);
    expect(graph.has(join(root, "screens/manifest/ManifestTree.tsx"))).toBe(false);
    expect(graph.has(join(root, "screens/manifest/ManifestScreen.tsx"))).toBe(false);
  });

  it("reaches the library only through the one file that imports it, and that is reached only dynamically", () => {
    const importing = [...graph].filter((file) => file.startsWith(root)).filter((file) => readFileSync(file, "utf8").includes("@xyflow"));
    expect(importing).toEqual([]);
    expect(readFileSync(join(root, "screens/manifest/ManifestScreen.tsx"), "utf8")).toContain('import("./ManifestTree")');
    expect(readFileSync(join(root, "screens/shell/WorldTabs.tsx"), "utf8")).toContain('import("./world/ManifestSlot")');
  });
});

describe("loading", () => {
  const open = (scenario = front) => {
    const store = planningStore();
    render(<Provider store={store}>{worldCard({ scenario, state: started(), viewer: red }, "World").body}</Provider>);
  };

  it("loads nothing of it for a game with no Manifest block: the tab is not there, Standing opens", () => {
    render(<>{worldCard({ scenario: spainWithoutManifest(), state: started(), viewer: undefined }, "World").body}</>);
    expect(screen.queryByRole("tab", { name: "Manifest" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Standing" })).toHaveAttribute("aria-selected", "true");
    expect(loaded.library).toBe(false);
    selectWorldTab("manifest");
    expect(loaded.library).toBe(false);
  });

  it("loads the library only when the tree is shown: not for Standing, not for the list", async () => {
    selectWorldTab("standing");
    open();
    expect(loaded.library).toBe(false);
    cleanup();
    chooseViewMode("list");
    selectWorldTab("manifest");
    open();
    expect(await screen.findByRole("group", { name: "Manifest items" })).toBeInTheDocument();
    expect(loaded.library).toBe(false);
  });

  it("loads it for the tree", async () => {
    chooseViewMode("tree");
    selectWorldTab("manifest");
    open();
    expect(await screen.findByRole("group", { name: /^Manifest tree/u })).toBeInTheDocument();
    expect(loaded.library).toBe(true);
  });
});
