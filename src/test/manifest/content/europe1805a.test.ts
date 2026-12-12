import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describeManifestContent, scenarioOf, slotBuildingChecks } from "./support";

const sides = ["france", "united-kingdom", "austria", "russia", "prussia"];

describeManifestContent("Europe 1805, the five great powers", sides, { itemRange: [20, 36], ownItemsOnly: true });

describe("Europe 1805: the shared parts", () => {
  it("has a common branch with about six items, some tradeable", () => {
    const manifest = scenarioOf("third-coalition-1805").manifest;
    const common = (manifest?.items ?? []).filter((item) => item.kind === "common");
    expect(common.length).toBeGreaterThanOrEqual(5);
    expect(common.length).toBeLessThanOrEqual(24);
    expect(common.some((item) => item.tradeable)).toBe(true);
    expect(common.some((item) => !item.tradeable)).toBe(true);
    expect(manifest?.slots).toEqual({ base: 1, max: 2 });
  });

  it("has a slot building every side can build in its capital", () => {
    const scenario = scenarioOf("third-coalition-1805");
    expect(
      slotBuildingChecks(
        scenario,
        scenario.factions.map((faction) => faction.id)
      )
    ).toEqual([]);
    expect(scenario.buildings.some((building) => building.id === "war-ministry")).toBe(true);
  });

  it("keeps contested items in the rivalry file, not in a side's file", () => {
    const dir = "src/scenarios/third-coalition-1805/manifest";
    for (const name of readdirSync(dir).filter((entry) => entry.endsWith(".json") && entry !== "common.json")) {
      const part = JSON.parse(readFileSync(`${dir}/${name}`, "utf8")) as { items: { kind: string; id: string }[] };
      for (const entry of part.items)
        expect(
          name.startsWith("rivalry-")
            ? entry.kind === "contested" && entry.id.startsWith("rivalry-")
            : entry.kind !== "contested",
          `${name}: ${entry.id}`
        ).toBe(true);
    }
  });

  it("closes the common items to the sides that had no such thing", () => {
    const manifest = scenarioOf("third-coalition-1805").manifest;
    const find = (id: string) => manifest?.items.find((item) => item.id === id);
    for (const id of ["common-semaphore-telegraph", "common-vaccination", "common-corps-organisation"]) {
      for (const closed of ["serbia", "morocco", "barbary-regencies"])
        expect(find(id)?.factions?.includes(closed as never), `${id} ${closed}`).toBe(false);
    }
    expect(find("common-conscription-rolls")?.factions?.includes("united-kingdom" as never)).toBe(false);
    expect(find("rivalry-british-subsidy")?.factions).toEqual(["austria", "russia", "sweden", "naples"]);
  });

  it("matches the assembler: scenario.json holds what the part files make", () => {
    const printed = JSON.parse(
      execFileSync(process.execPath, ["scripts/build-manifest-1805.mjs", "--print"], { encoding: "utf8" })
    ) as unknown;
    const shipped = (
      JSON.parse(readFileSync("src/scenarios/third-coalition-1805/scenario.json", "utf8")) as { manifest: unknown }
    ).manifest;
    expect(shipped).toEqual(printed);
  });

  it("leaves the scenario file exactly as the assembler would write it", () => {
    expect(() =>
      execFileSync(process.execPath, ["scripts/build-manifest-1805.mjs", "--check"], {
        encoding: "utf8",
        stdio: "pipe"
      })
    ).not.toThrow();
  });
});
