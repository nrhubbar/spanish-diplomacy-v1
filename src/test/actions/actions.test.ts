// What a place or a unit offers, each action available or refused with its one reason,
// judged against the plan.
import { describe, expect, it } from "vitest";
import { actionsFor, type ActionOffer, isMissionAction } from "../../main/engine/actions";
import { plannedSpend } from "../../main/engine/economy/catalogue";
import { upkeepProblem } from "../../main/engine/economy/upkeep";
import { replenishQuote } from "../../main/engine/recruitment/replenish";
import { recruitSlots } from "../../main/engine/recruitment/sites";
import { initialGameState } from "../../main/engine/resolution";
import type {
  FactionId,
  GameState,
  Order,
  Scenario,
  ScenarioId,
  ResourceId,
  TerritoryId,
  UnitId,
  UnitState,
  UnitTypeId,
  WeatherId
} from "../../main/engine/types";
import { faction, shippedRegistry, spainWithAir, territory, tiny, unit } from "../support/support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const north = faction("north");
const south = faction("south");
const madrid = territory("madrid");

function offersAt(
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  planned: readonly Order[] = [],
  unitIds?: readonly UnitId[]
): ReadonlyMap<ActionOffer["kind"], ActionOffer> {
  const subject =
    unitIds === undefined ? { kind: "place" as const, territoryId } : { kind: "place" as const, territoryId, unitIds };
  return new Map(actionsFor(scenario, state, factionId, subject, planned).map((offer) => [offer.kind, offer]));
}

function codeOf(offer: ActionOffer | undefined): string | undefined {
  return offer?.availability.ok === false
    ? offer.availability.refusal.code
    : offer?.availability.ok === true
      ? "ok"
      : undefined;
}

function withUnit(state: GameState, id: string, change: Partial<UnitState>): GameState {
  const current = state.units[unit(id)];
  if (current === undefined) throw new Error(`No unit ${id}.`);
  return { ...state, units: { ...state.units, [unit(id)]: { ...current, ...change } } };
}

describe("an aircraft's missions", () => {
  it("are offered in the order its type lists them: the first is its default (playtest note 4)", () => {
    const retype = (missions: readonly ("patrol" | "support")[]): typeof scenario => {
      const change = <
        T extends {
          readonly id: string;
          readonly air?: {
            readonly range: number;
            readonly missions: readonly ("raid" | "patrol" | "support" | "recon")[];
          };
        }
      >(
        type: T
      ): T =>
        type.id === "fighter-squadron" && type.air !== undefined ? { ...type, air: { ...type.air, missions } } : type;
      return {
        ...scenario,
        index: {
          ...scenario.index,
          unitTypes: new Map([...scenario.index.unitTypes].map(([id, type]) => [id, change(type)]))
        },
        unitTypes: scenario.unitTypes.map(change)
      };
    };
    const kindsOf = (shown: typeof scenario): readonly string[] =>
      actionsFor(shown, start, republic, { kind: "unit", unitId: unit("rep-ni52-fighters") }, [])
        .map((offer) => offer.kind)
        .filter((kind) => kind === "patrol" || kind === "support");
    expect(kindsOf(scenario)).toEqual(["support", "patrol"]);
    expect(kindsOf(retype(["patrol", "support"]))).toEqual(["patrol", "support"]);
    expect(kindsOf(retype(["support", "patrol"]))).toEqual(["support", "patrol"]);
  });
});

describe("a mixed selection's missions", () => {
  it("lists the default first by the types' average place, whichever aircraft comes first", () => {
    const retype = (lists: Readonly<Record<string, readonly ("raid" | "patrol" | "support")[]>>): typeof scenario => {
      const change = <
        T extends {
          readonly id: string;
          readonly air?: {
            readonly range: number;
            readonly missions: readonly ("raid" | "patrol" | "support" | "recon")[];
          };
        }
      >(
        type: T
      ): T => {
        const missions = lists[type.id];
        return missions !== undefined && type.air !== undefined ? { ...type, air: { ...type.air, missions } } : type;
      };
      return {
        ...scenario,
        index: {
          ...scenario.index,
          unitTypes: new Map([...scenario.index.unitTypes].map(([id, type]) => [id, change(type)]))
        },
        unitTypes: scenario.unitTypes.map(change)
      };
    };
    const kindsOf = (shown: typeof scenario): readonly string[] =>
      actionsFor(shown, start, republic, { kind: "place", territoryId: madrid }, [])
        .map((offer) => offer.kind)
        .filter((kind) => kind === "patrol" || kind === "support" || kind === "raid");
    expect(kindsOf(scenario)).toEqual(["support", "patrol", "raid"]);
    // Fighters lead with Patrol, bombers with Raid: Air Support, last for both, comes last.
    expect(
      kindsOf(retype({ "bomber-squadron": ["raid", "support"], "fighter-squadron": ["patrol", "support"] }))
    ).toEqual(["patrol", "raid", "support"]);
  });
});

describe("a place the faction holds", () => {
  it("offers its units' actions, the aircraft's missions, a general's Sack, Reinforce, Recruit and Build", () => {
    const offers = actionsFor(scenario, start, republic, { kind: "place", territoryId: madrid }, []);
    expect(offers.map((offer) => [offer.kind, codeOf(offer)])).toEqual([
      ["move", "ok"],
      ["dig-in", "ok"],
      ["replenish", "full-strength"],
      ["disband", "ok"],
      ["sack", "ok"],
      ["support", "ok"],
      ["patrol", "ok"],
      ["raid", "ok"],
      ["reinforce", "ok"],
      ["recruit", "ok"],
      ["build", "ok"]
    ]);
    const byKind = new Map(offers.map((offer) => [offer.kind, offer]));
    // Aircraft fly on their own; the general goes with the army but never disbands.
    expect(byKind.get("move")?.unitIds).toEqual([
      "rep-wad-ras-1",
      "rep-covadonga-4",
      "rep-madrid-security",
      "rep-madrid-sierra-column",
      "rep-general-miaja"
    ]);
    expect(byKind.get("disband")?.unitIds).not.toContain("rep-general-miaja");
    expect(byKind.get("disband")?.loses).toBe("units");
    expect(byKind.get("sack")).toEqual({
      availability: { ok: true },
      kind: "sack",
      loses: "units",
      unitIds: ["rep-general-miaja"]
    });
    // Each mission is offered for the aircraft whose type flies it.
    expect(byKind.get("patrol")?.unitIds).toEqual(["rep-ni52-fighters"]);
    expect(byKind.get("support")?.unitIds).toEqual(["rep-ni52-fighters", "rep-breguet-bombers"]);
    expect(byKind.get("raid")?.unitIds).toEqual(["rep-breguet-bombers"]);
    expect(byKind.get("recruit")?.unitIds).toEqual([]);
    // Reinforce counts units of other territories that can reach it, never Madrid's own.
    expect(byKind.get("reinforce")?.unitIds.length).toBeGreaterThan(0);
    expect(byKind.get("reinforce")?.unitIds.some((id) => start.units[id]?.territoryId === madrid)).toBe(false);
  });

  it("applies to the units chosen, when some are", () => {
    const offers = offersAt(start, republic, madrid, [], [unit("rep-wad-ras-1"), unit("rep-ni52-fighters")]);
    expect(offers.get("move")?.unitIds).toEqual(["rep-wad-ras-1"]);
    expect(offers.get("patrol")?.unitIds).toEqual(["rep-ni52-fighters"]);
    expect(offers.get("support")?.unitIds).toEqual(["rep-ni52-fighters"]);
    expect(offers.has("raid")).toBe(false);
    expect(offers.has("sack")).toBe(false);
  });

  it("warns that moving every unit out gives up the works, and not while one stays", () => {
    const dug: GameState = {
      ...start,
      fortification: { ...start.fortification, [madrid]: { factionId: republic, level: 2 } }
    };
    expect(offersAt(start, republic, madrid).get("move")?.loses).toBeUndefined();
    // Aircraft stay at their base, and hold the works as any unit does.
    expect(offersAt(dug, republic, madrid).get("move")?.loses).toBeUndefined();
    const grounded: readonly Order[] = ["rep-ni52-fighters", "rep-breguet-bombers"].map((id): Order => ({
      factionId: republic,
      kind: "disband",
      unitId: unit(id)
    }));
    expect(offersAt(dug, republic, madrid, grounded).get("move")?.loses).toBe("works");
    expect(offersAt(dug, republic, madrid, grounded, [unit("rep-wad-ras-1")]).get("move")?.loses).toBeUndefined();
    // The rest already ordered out: the last one leaving gives the works up.
    const others: readonly Order[] = [
      "rep-covadonga-4",
      "rep-madrid-security",
      "rep-madrid-sierra-column",
      "rep-general-miaja"
    ].map((id): Order => ({
      factionId: republic,
      from: madrid,
      kind: "move",
      to: territory("castilla-la-mancha"),
      unitId: unit(id)
    }));
    expect(offersAt(dug, republic, madrid, [...others, ...grounded], [unit("rep-wad-ras-1")]).get("move")?.loses).toBe(
      "works"
    );
  });

  it("refuses Dig in when every unit is demoralized, and digs in only the healthy ones", () => {
    const demoralized = { morale: { demoralized: true, quietTurns: 0 } };
    let state = withUnit(start, "rep-otumba-9", demoralized);
    expect(offersAt(state, republic, territory("valencia")).get("dig-in")?.unitIds).toEqual(["rep-guadalajara-10"]);
    state = withUnit(state, "rep-guadalajara-10", demoralized);
    expect(codeOf(offersAt(state, republic, territory("valencia")).get("dig-in"))).toBe("dig-in-demoralized");
  });

  it("offers Replenish to the units that need men and that the money left pays for", () => {
    const worn = withUnit(withUnit(start, "rep-otumba-9", { strength: 1 }), "rep-guadalajara-10", { strength: 1 });
    const valencia = territory("valencia");
    expect(offersAt(worn, republic, valencia).get("replenish")).toEqual({
      availability: { ok: true },
      kind: "replenish",
      unitIds: ["rep-otumba-9", "rep-guadalajara-10"]
    });
    const broke: GameState = { ...worn, treasuries: { ...worn.treasuries, [republic]: { funds: 0, manpower: 0 } } };
    expect(codeOf(offersAt(broke, republic, valencia).get("replenish"))).toBe("resources-short");
    // The plan's recruits spend every point there is.
    const spent: readonly Order[] = [
      { factionId: republic, kind: "recruit", territoryId: madrid, unitTypeId: "infantry-regiment" as UnitTypeId }
    ];
    const exact: GameState = { ...worn, treasuries: { ...worn.treasuries, [republic]: plannedSpend(scenario, spent) } };
    expect(codeOf(offersAt(exact, republic, valencia).get("replenish"))).toBe("ok");
    expect(codeOf(offersAt(exact, republic, valencia, spent).get("replenish"))).toBe("resources-short");
  });

  it("refuses Replenish when next turn's upkeep would run short", () => {
    // The South has no Manpower income: paying for men leaves nothing for next turn's upkeep.
    const worn = withUnit(start, "south-legion", { strength: 1 });
    const quote = replenishQuote(scenario, worn, worn.units[unit("south-legion")]!)!;
    const paysOnly: GameState = {
      ...worn,
      carry: {},
      treasuries: { ...worn.treasuries, [south]: { funds: 99, manpower: quote.cost["manpower" as ResourceId] ?? 0 } }
    };
    const order: Order = { factionId: south, kind: "replenish", unitId: unit("south-legion") };
    expect(upkeepProblem(scenario, paysOnly, south, [order])?.code).toBe("upkeep-short");
    expect(
      offersAt(paysOnly, south, territory("ceuta"), [], [unit("south-legion")]).get("replenish")?.availability
    ).toEqual({ ok: false, refusal: { code: "upkeep-short", resourceIds: ["manpower"] } });
  });

  it("says why a unit type can't replenish or disband, naming a general's reason last", () => {
    const offers = offersAt(start, north, territory("navarra"), [], [unit("north-general-mola")]);
    expect(codeOf(offers.get("replenish"))).toBe("type-cannot-replenish");
    expect(codeOf(offers.get("disband"))).toBe("type-cannot-disband");
    expect(codeOf(offers.get("sack"))).toBe("ok");
  });

  it("refuses Recruit once the plan fills the territory's slots", () => {
    const slots = recruitSlots(scenario, start, madrid);
    const recruit = (n: number): readonly Order[] =>
      Array.from({ length: n }, (): Order => ({
        factionId: republic,
        kind: "recruit",
        territoryId: madrid,
        unitTypeId: scenario.unitTypes[0]!.id
      }));
    expect(codeOf(offersAt(start, republic, madrid, recruit(slots - 1)).get("recruit"))).toBe("ok");
    expect(offersAt(start, republic, madrid, recruit(slots)).get("recruit")?.availability).toEqual({
      ok: false,
      refusal: { code: "recruit-slots-full", slots }
    });
  });
});

describe("contested ground", () => {
  const asturias = territory("asturias");

  it("offers Withdraw and refuses Move, Dig in, Replenish, Recruit and Build there", () => {
    const offers = offersAt(start, republic, asturias);
    expect([...offers].map(([kind, offer]) => [kind, codeOf(offer)])).toEqual(
      [
        ["move", "move-in-contested-ground"],
        ["withdraw", "ok"],
        ["dig-in", "move-in-contested-ground"],
        ["replenish", "replenish-contested"],
        ["disband", "ok"],
        ["invade", "ok"],
        ["reinforce", "ok"],
        ["recruit", "recruit-contested"],
        ["build", "build-contested"]
      ].filter(([kind]) => offers.has(kind as ActionOffer["kind"]))
    );
    expect(offers.has("withdraw")).toBe(true);
    expect(offers.has("invade") && offers.has("reinforce")).toBe(true);
  });

  it("refuses Withdraw when no district leads out", () => {
    // Every neighbour taken from the Republic: nowhere held whole to go.
    const cut: GameState = {
      ...start,
      subTerritories: Object.fromEntries(
        Object.entries(start.subTerritories).map(([id, site]) => {
          const sub = scenario.index.subTerritories.get(id as never);
          return [
            id,
            sub !== undefined && sub.territoryId !== asturias && site.holder === republic
              ? { ...site, holder: north }
              : site
          ];
        })
      )
    };
    expect(codeOf(offersAt(cut, republic, asturias).get("withdraw"))).toBe("withdraw-no-way-out");
  });
});

describe("a place the faction does not hold", () => {
  it("offers Invade alone, refused when no force can reach it", () => {
    const ceuta = territory("ceuta");
    const offers = actionsFor(scenario, start, north, { kind: "place", territoryId: ceuta }, []);
    expect(offers.map((offer) => offer.kind)).toEqual(["invade"]);
    expect(offers[0]?.availability).toEqual({ ok: false, refusal: { code: "out-of-reach" } });
    expect(offers[0]?.unitIds).toEqual([]);
  });

  it("offers Invade with the units that can reach an enemy neighbour", () => {
    const offers = offersAt(start, republic, territory("castilla-y-leon"));
    expect([...offers.keys()]).toEqual(["invade"]);
    expect(offers.get("invade")?.unitIds).toContain("rep-wad-ras-1");
  });
});

describe("a unit", () => {
  it("an aircraft rebases, flies each of its missions, or disbands", () => {
    const offers = actionsFor(scenario, start, republic, { kind: "unit", unitId: unit("rep-breguet-bombers") }, []);
    expect(offers.map((offer) => [offer.kind, codeOf(offer)])).toEqual([
      ["move", "ok"],
      ["support", "ok"],
      ["raid", "ok"],
      ["disband", "ok"]
    ]);
  });

  it("a general has his army's actions and Sack, and nothing of the place's", () => {
    const offers = actionsFor(scenario, start, republic, { kind: "unit", unitId: unit("rep-general-miaja") }, []);
    expect(offers.map((offer) => offer.kind)).toEqual(["move", "dig-in", "replenish", "disband", "sack"]);
    expect(offers.every((offer) => offer.unitIds.every((id) => id === "rep-general-miaja"))).toBe(true);
  });

  it("offers nothing for another faction's unit, or one not on the board", () => {
    expect(actionsFor(scenario, start, republic, { kind: "unit", unitId: unit("north-general-mola") }, [])).toEqual([]);
    expect(actionsFor(scenario, start, republic, { kind: "unit", unitId: unit("nobody") }, [])).toEqual([]);
  });

  it("an aircraft is grounded by the weather, and needs an airfield", () => {
    const zones = Object.fromEntries((scenario.weather?.zones ?? []).map((zone) => [zone.id, "rain" as WeatherId]));
    const rained: GameState = { ...start, weather: { outcomes: zones, roll: 15 } };
    const fly = (state: GameState, id: string): string | undefined =>
      codeOf(actionsFor(scenario, state, republic, { kind: "unit", unitId: unit(id) }, [])[0]);
    expect(fly(rained, "rep-catalan-recon")).toBe("grounded-by-weather");
    const away = withUnit(start, "rep-catalan-recon", { territoryId: territory("castilla-la-mancha") });
    expect(fly(away, "rep-catalan-recon")).toBe("no-airfield");
  });
});

describe("Europe 1805", () => {
  const europe = (): Scenario => shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;

  it("offers no missions, and no Withdraw outside contested ground", () => {
    const world = europe();
    const state = initialGameState(world);
    for (const { id } of world.factions.slice(0, 6)) {
      const places = new Set(
        Object.values(state.units)
          .filter((each) => each.factionId === id)
          .map((each) => each.territoryId)
      );
      for (const territoryId of places) {
        const kinds = actionsFor(world, state, id, { kind: "place", territoryId }, []).map((offer) => offer.kind);
        expect(kinds.filter(isMissionAction)).toEqual([]);
        expect(kinds).toContain("move");
      }
    }
  });
});

describe("a scenario without recruiting, an economy or districts", () => {
  it("offers the units' actions and Reinforce only", () => {
    const world = tiny();
    const state = initialGameState(world);
    const offers = actionsFor(world, state, faction("red"), { kind: "place", territoryId: territory("westfold") }, []);
    expect(offers.map((offer) => offer.kind)).toEqual(["move", "dig-in", "disband", "reinforce"]);
  });
});
