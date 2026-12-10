// @vitest-environment jsdom
// manifest-ui: the drawing library is not in the first load, and a game with no Manifest block loads nothing of it.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import { worldCard } from "../../../main/screens/shell/TopCards";
import { type ManifestViewMode, type WorldTab, worldTabChosen } from "../../../main/state/uiSlice";
import { spainWithoutManifest } from "../../support/support";
import { front, planningStore, red, resetScreen, started } from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/shell";
import "../../../main/i18n/en/manifestScreen";

const loaded = vi.hoisted(() => ({ library: false }));
vi.mock("@xyflow/react", async (importActual) => {
  loaded.library = true;
  return importActual();
});

afterEach(() => {
  cleanup();
  resetScreen();
  loaded.library = false;
});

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
      const found = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find(
        (candidate) => existsSync(candidate) && statSync(candidate).isFile()
      );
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
    const importing = [...graph]
      .filter((file) => file.startsWith(root))
      .filter((file) => readFileSync(file, "utf8").includes("@xyflow"));
    expect(importing).toEqual([]);
    expect(readFileSync(join(root, "screens/manifest/ManifestScreen.tsx"), "utf8")).toContain(
      'import("./ManifestTree")'
    );
    expect(readFileSync(join(root, "screens/shell/WorldTabs.tsx"), "utf8")).toContain('import("./world/ManifestSlot")');
  });
});

describe("loading", () => {
  const open = (tab: WorldTab, view?: ManifestViewMode, scenario = front) => {
    const store = planningStore(started(), view);
    store.dispatch(worldTabChosen(tab));
    render(<Provider store={store}>{worldCard({ scenario, state: started(), viewer: red }, "World").body}</Provider>);
  };

  it("loads nothing of it for a game with no Manifest block: the tab is not there, Standing opens", () => {
    render(
      <Provider store={planningStore()}>
        {worldCard({ scenario: spainWithoutManifest(), state: started(), viewer: undefined }, "World").body}
      </Provider>
    );
    expect(screen.queryByRole("tab", { name: "Manifest" })).toBeNull();
    expect(screen.getByRole("tab", { name: t("shell.world.standing") })).toHaveAttribute("aria-selected", "true");
    expect(loaded.library).toBe(false);
  });

  it("loads the library only when the tree is shown: not for Standing, not for the list", async () => {
    open("standing");
    expect(loaded.library).toBe(false);
    cleanup();
    open("manifest", "list");
    expect(await screen.findByRole("group", { name: t("manifestScreen.listLabel") })).toBeInTheDocument();
    expect(loaded.library).toBe(false);
  });

  it("loads it for the tree", async () => {
    open("manifest", "tree");
    expect(await screen.findByRole("group", { name: /^Manifest tree/u })).toBeInTheDocument();
    expect(loaded.library).toBe(true);
  });
});
