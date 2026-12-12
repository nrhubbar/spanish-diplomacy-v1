import { describe, expect, it } from "vitest";
import { capitalOf } from "../../../main/engine/lookup";
import { initialGameState } from "../../../main/engine/resolution";
import type { GameState, Refusal, SubTerritoryId, SubTerritoryState, TerritoryId } from "../../../main/engine/types";
import { blockKindOf, blockKinds, blockText, blockView } from "../../../main/presentation/card/unitBlock";
import { forceBlocks, type PlanningSession, unitBlockReason } from "../../../main/state/planning";
import { faction, spainWithAir, territory, testGame, unit } from "../../support/support";
import { draftOf } from "../../support/drafts";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/refusals";
import "../../../main/i18n/en/unitBlock";

/** Why a unit can't join the move being planned. */

const scenario = spainWithAir();
const republic = faction("republic");
const madrid = territory("madrid");
const valencia = territory("valencia");
const station = (territoryId: TerritoryId): SubTerritoryId => capitalOf(scenario, territoryId) as SubTerritoryId;

/** Two places at Madrid and two a step away, so three units can't ride together. */
function withStations(state: GameState): GameState {
  const subTerritories: Record<string, SubTerritoryState> = { ...state.subTerritories };
  for (const [id, rail] of Object.entries({ "castilla-la-mancha": 1, madrid: 1 })) {
    const capital = station(territory(id));
    subTerritories[capital] = { ...(subTerritories[capital] as SubTerritoryState), buildings: [], rail };
  }
  return { ...state, subTerritories };
}

const crowded = withStations(initialGameState(scenario));
const regiments = [unit("rep-wad-ras-1"), unit("rep-covadonga-4"), unit("rep-madrid-security")] as const;

function session(state: GameState = crowded, selected: TerritoryId = valencia): PlanningSession {
  return {
    draft: draftOf({ selectedTerritoryId: selected, selectedUnitIds: [] }),
    factionId: republic,
    game: { assignments: {}, history: [], ready: [], scenarioId: scenario.id, gameId: testGame, state },
    phase: "planning"
  };
}

describe("why a unit can't join the move being planned", () => {
  it("names the trains' room as what leaves a unit behind, and no reason for those that go", () => {
    const given = session();
    const blocked = forceBlocks(scenario, given, valencia);
    const [first, second] = regiments;
    expect(blocked.has(first)).toBe(false);
    expect(blocked.has(second)).toBe(false);
    const reason = unitBlockReason(scenario, given, regiments[2], valencia);
    expect(reason).toMatchObject({ boarding: station(madrid), code: "rail-full", left: 0 });
    expect(blockView(scenario, reason as Refusal)).toEqual({ kind: "rail", text: "Madrid is out of train capacity" });
    expect(unitBlockReason(scenario, given, first, valencia)).toBeUndefined();
  });

  it("is the same answer the rest of the card asks for, kept for the plan", () => {
    const given = session();
    expect(forceBlocks(scenario, given, valencia)).toBe(forceBlocks(scenario, given, valencia));
  });

  it("gives another side's unit, and a unit already in the place, no reason", () => {
    const given = session();
    expect(unitBlockReason(scenario, given, unit("nat-valladolid-column"), valencia)).toBeUndefined();
    // Madrid's own units are the ones sent from there, so a move to Madrid lists none of them.
    expect(forceBlocks(scenario, session(crowded, madrid), madrid).has(regiments[0])).toBe(false);
  });

  it("holds no ground unit's order type back when no move is being planned, until its type takes no Move order", () => {
    const given = session();
    expect(unitBlockReason(scenario, given, regiments[0])).toBeUndefined();
    const types = new Map(scenario.index.unitTypes);
    for (const [id, type] of types) types.set(id, { ...type, orders: type.orders.filter((order) => order !== "move") });
    const still = { ...scenario, index: { ...scenario.index, unitTypes: types } };
    expect(unitBlockReason(still, given, regiments[0])).toEqual({ code: "unit-cannot-move" });
    // With a move being planned, the unit that can't move is the first thing said of it.
    expect(forceBlocks(still, session({ ...crowded }), valencia).get(regiments[0])).toEqual({
      code: "unit-cannot-move"
    });
  });

  it("says a partly filled train in its own words", () => {
    const refusal: Refusal = { boarding: station(madrid), code: "rail-full", left: 1, places: 2 };
    expect(blockText(scenario, refusal)).toBe(t("unitBlock.railShort", { left: 1, territory: "Madrid" }));
    expect(blockText(scenario, { ...refusal, left: 3 })).toBe(
      t("unitBlock.railShort", { left: 3, territory: "Madrid" })
    );
    expect(blockText(scenario, { code: "out-of-reach" })).toBe(t("refusals.outOfReach"));
  });

  it("gives every refusal of a move an icon, and the rest the plain one", () => {
    const kinds: readonly (readonly [Refusal["code"], string])[] = [
      ["rail-full", "rail"],
      ["no-rail-line", "norail"],
      ["no-rail-to-capital", "norail"],
      ["out-of-reach", "reach"],
      ["march-neighbours-only", "reach"],
      ["motor-too-far", "reach"],
      ["target-out-of-range", "reach"],
      ["not-connected", "reach"],
      ["no-border-from-pocket", "reach"],
      ["enemy-ground-on-the-way", "reach"],
      ["demoralized-attack", "morale"],
      ["motor-needs-road", "road"],
      ["motor-needs-trucks", "road"],
      ["motor-pass-closed", "road"],
      ["motor-contested-ground", "road"],
      ["foot-only", "road"],
      ["cannot-fight-alone", "fight"],
      ["port-full", "sea"],
      ["lane-used", "sea"],
      ["lane-port-not-held", "sea"],
      ["no-sea-lane", "sea"],
      ["sea-closed", "sea"],
      ["grounded-by-weather", "weather"],
      ["unit-cannot-move", "immobile"],
      ["support-full", "cap"],
      ["one-order-per-unit", "other"]
    ];
    for (const [code, kind] of kinds) expect(blockKindOf({ code } as Refusal), code).toBe(kind);
    expect(new Set(kinds.map(([, kind]) => kind))).toEqual(new Set(blockKinds));
  });
});
