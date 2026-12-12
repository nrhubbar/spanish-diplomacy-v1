import { describe, expect, it } from "vitest";
import { foughtAfter, haveFought } from "../../main/engine/fought";
import { buildingTargets } from "../../main/engine/manifest/effects";
import { leafMet } from "../../main/engine/manifest/conditions";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import { entropyRolls } from "../../main/engine/rolls";
import type { FactionId, GameState, ManifestEffect, MoveOrder, Scenario, UnitId } from "../../main/engine/types";
import { viewFor } from "../../main/engine/visibility";
import { effectText } from "../../main/presentation/manifest/items";
import { shippedRegistry, spain } from "../support/support";
import { blue, put, red, scenario, start, submissions } from "./helpers";
import { t } from "../../main/i18n";
import "../../main/i18n/en/manifest";
import "../../main/i18n/en/card";

const near = { kind: "enemy-next-to-seat" } as const;
const sides = (scene: Scenario, state: GameState): readonly FactionId[] =>
  scene.factions.filter((faction) => leafMet(scene, state, faction.id, near)).map((faction) => faction.id);

describe("enemy-next-to-seat is for real trouble", () => {
  it("is true for no side on turn 1 of either shipped scenario", () => {
    for (const id of ["spanish-civil-war-1936", "third-coalition-1805"]) {
      const scene = shippedRegistry().require(id as never).scenario;
      expect(sides(scene, initialGameState(scene)), id).toEqual([]);
    }
  });

  it("becomes true when a side that has fought you stands next to your seat by land, and not before", () => {
    const scene = spain();
    const state = initialGameState(scene);
    const victim = scene.factions[0]!;
    const seat = victim.seatTerritoryId!;
    const approach = (scene.index.neighbors.get(seat) ?? []).find((neighbor) => neighbor.kind === "land")!.territoryId;
    const other = scene.factions.find((faction) => faction.id !== victim.id)!;
    const unit = Object.values(state.units).find(
      (entry) =>
        entry.factionId === other.id &&
        scene.index.unitTypes.get((scene.index.units.get(entry.id) ?? { type: "" as never }).type as never)?.kind ===
          "ground"
    )!;
    const placed: GameState = { ...state, units: put(state.units, unit.id, { ...unit, territoryId: approach }) };
    expect(leafMet(scene, placed, victim.id, near)).toBe(false);
    expect(leafMet(scene, { ...placed, fought: [[victim.id, other.id]] }, victim.id, near)).toBe(true);
    // A side that holds ground that was yours at the start is hostile without a battle.
    const taken = scene.subTerritories.find((sub) => sub.startHolder === victim.id)!.id;
    const holding = {
      ...placed,
      subTerritories: put(placed.subTerritories, taken, { ...placed.subTerritories[taken]!, holder: other.id })
    } as GameState;
    expect(leafMet(scene, holding, victim.id, near)).toBe(true);
  });

  it("a sea neighbour does not count, and neither does a side with no quarrel", () => {
    const away = put(start().units, "red-rangers", {
      ...start().units["red-rangers" as UnitId]!,
      territoryId: "westfold"
    });
    const state: GameState = {
      ...start(),
      units: put(away, "red-guard", { ...start().units["red-guard" as UnitId]!, territoryId: "isle" })
    };
    // Red's army is on the isle, across the sea from Blue's seat at the harbour; they have not fought.
    expect(leafMet(scenario, { ...state, fought: [[red, blue]] }, blue, near)).toBe(false);
    const land: GameState = {
      ...start(),
      units: put(start().units, "red-guard", { ...start().units["red-guard" as UnitId]!, territoryId: "lowlands" }),
      fought: [[red, blue]]
    };
    expect(leafMet(scenario, land, blue, near)).toBe(true);
    expect(leafMet(scenario, { ...land, fought: undefined } as unknown as GameState, blue, near)).toBe(false);
  });

  it("an attack on a neighbour of the seat makes it true, and the record of who fought is public", () => {
    const move: MoveOrder = {
      factionId: red,
      from: "highlands" as never,
      kind: "move",
      to: "harbor" as never,
      unitId: "red-rangers" as UnitId
    };
    const result = resolveTurn(scenario, start(), submissions([move]), entropyRolls(new Uint8Array(32).fill(2)));
    expect(result.finalState.fought).toEqual([[red, blue]]);
    // Red's army stands at the foot of Blue's seat after the attack (its survivors, or the next that comes).
    const after = { ...result.finalState, turnNumber: 2 };
    expect(
      leafMet(
        scenario,
        {
          ...after,
          units: put(after.units, "red-guard", { ...start().units["red-guard" as UnitId]!, territoryId: "lowlands" })
        },
        blue,
        near
      )
    ).toBe(true);
    expect(viewFor(scenario, result.finalState, red).fought).toEqual([[red, blue]]);
    expect(viewFor(scenario, result.finalState, undefined).fought).toEqual([[red, blue]]);
    expect(haveFought(result.finalState, blue, red)).toBe(true);
    expect(haveFought(start(), blue, red)).toBe(false);
    // Each pair is recorded once, however many battles follow.
    expect(foughtAfter(scenario, result.finalState, result.outcomes).fought).toEqual([[red, blue]]);
  });
});

describe("a granted building is one building", () => {
  const effect = (
    change: Partial<Extract<ManifestEffect, { kind: "grant-building" }>> = {}
  ): Extract<ManifestEffect, { kind: "grant-building" }> => ({
    at: ["westfold"],
    buildingId: "barracks" as never,
    kind: "grant-building",
    ...change
  });
  const withSites = (buildings: Readonly<Record<string, readonly string[]>>): GameState => ({
    ...start(),
    subTerritories: Object.fromEntries(
      Object.entries(start().subTerritories).map(([id, site]) => [
        id,
        buildings[id] === undefined ? site : { ...site, buildings: buildings[id] }
      ])
    ) as never
  });

  it("goes to the capital part when it lacks the building, else the first part that does", () => {
    expect(buildingTargets(scenario, withSites({ "west-town-quarter": [] }), red, effect())).toEqual({
      ready: true,
      sites: ["west-town-quarter"]
    });
    expect(buildingTargets(scenario, withSites({ "west-town-quarter": ["barracks"] }), red, effect())).toEqual({
      ready: true,
      sites: ["west-hills"]
    });
  });

  it("is ready with nothing to give when every part has it, and waits when the side holds none", () => {
    expect(
      buildingTargets(
        scenario,
        withSites({ "west-town-quarter": ["barracks"], "west-hills": ["barracks"] }),
        red,
        effect()
      )
    ).toEqual({ ready: true, sites: [] });
    expect(buildingTargets(scenario, start(), blue, effect())).toEqual({ ready: false, sites: [] });
  });

  it("takes the first listed territory the side holds, and builds in every part only when asked to", () => {
    const first = buildingTargets(scenario, start(), red, effect({ at: ["harbor", "highlands", "westfold"] }));
    expect(first.sites.length).toBe(1);
    expect(scenario.index.subTerritories.get(first.sites[0]!)?.territoryId).toBe("highlands");
    expect(
      buildingTargets(scenario, withSites({ "west-town-quarter": [] }), red, effect({ each: true })).sites
    ).toEqual(["west-town-quarter", "west-hills"]);
  });

  it("is worded as one building, one of several places, or each part", () => {
    expect(effectText(scenario, effect())).toBe(t("card.pieceAt", { place: "Westfold", type: "Barracks" }));
    expect(effectText(scenario, effect({ at: ["westfold", "highlands"] }))).toBe(
      t("manifest.gives.buildingFirst", { building: "Barracks", places: "Westfold and Highlands" })
    );
    expect(effectText(scenario, effect({ each: true }))).toBe(
      t("manifest.gives.buildingEach", { building: "Barracks", places: "Westfold" })
    );
  });

  it("the rally is worded as morale, not Manpower", () => {
    expect(effectText(scenario, { kind: "rally" })).toBe(t("manifest.gives.rally"));
  });
});

describe("holding a territory that starts contested, and naming a district or a city", () => {
  const contested = (): GameState => start();
  const grantUnits = (at: string[]) => ({
    ...scenario,
    manifest: {
      ...scenario.manifest!,
      items: scenario.manifest!.items.map((entry) =>
        entry.id === "volunteers"
          ? {
              ...entry,
              effects: [{ at, count: 1, kind: "grant-units" as const, unitTypeId: "foot" as never }] as never
            }
          : entry
      )
    }
  });

  it("a side holds a contested territory when it holds its capital part, and a side that only contests it does not", () => {
    const state = contested();
    expect(state.control["isle" as never]).toMatchObject({ kind: "contested" });
    const holds = (who: FactionId): boolean =>
      leafMet(scenario, state, who, { kind: "holds-territory", territoryId: "isle" as never });
    // Blue holds the isle's capital part; red holds only the cove.
    expect([holds(blue), holds(red)]).toEqual([true, false]);
    expect(
      buildingTargets(scenario, state, red, { at: ["isle"], buildingId: "barracks" as never, kind: "grant-building" })
    ).toEqual({ ready: false, sites: [] });
  });

  it("its units arrive there for the side holding the capital", () => {
    const scene = { ...grantUnits(["isle"]) };
    const items = scene.manifest.items.map((entry) =>
      entry.id === "volunteers" ? { ...entry, factions: [blue, red], aid: undefined } : entry
    ) as never;
    const open = { ...scene, manifest: { ...scene.manifest, items } } as Scenario;
    const working = (who: FactionId): GameState => ({
      ...start(),
      manifest: {
        ...start().manifest!,
        factions: put(start().manifest!.factions, who, {
          done: {},
          progress: { volunteers: 1 },
          slots: ["volunteers", null]
        })
      }
    });
    const landed = (who: FactionId) =>
      Object.values(
        resolveTurn(open, working(who), submissions([]), entropyRolls(new Uint8Array(32))).finalState.units
      ).some((unit) => unit.id.startsWith(`r_${who}_foot`));
    expect([landed(blue), landed(red)]).toEqual([true, false]);
  });

  it("an item may build exactly at a district or a city it names", () => {
    const grant = (at: string[]) => ({ at, buildingId: "barracks" as never, kind: "grant-building" as const });
    expect(buildingTargets(scenario, start(), red, grant(["isle-cove"]))).toEqual({
      ready: true,
      sites: ["isle-cove"]
    });
    expect(buildingTargets(scenario, start(), blue, grant(["isle-cove"]))).toEqual({ ready: false, sites: [] });
    expect(buildingTargets(scenario, start(), blue, grant(["port-town"]))).toEqual({ ready: true, sites: [] });
    expect(buildingTargets(scenario, start(), red, grant(["west-town"]))).toEqual({ ready: true, sites: [] });
    expect(buildingTargets(scenario, start(), blue, grant(["lowlands"]))).toEqual({ ready: true, sites: ["lowlands"] });
    expect(effectText(scenario, grant(["isle-cove", "port-town"]) as ManifestEffect)).toBe(
      t("manifest.gives.buildingFirst", { building: "Barracks", places: "isle-cove and Port Town" })
    );
  });
});
