import { describe, expect, it } from "vitest";
import { goalStandings, namedGround, pressingRivals, reachesWith, withTaken } from "../../main/ai/alarm";
import { assess } from "../../main/ai/assessment";
import { scoreTreaty } from "../../main/ai/diplomacy/score";
import { treatyViewFor } from "../../main/ai/diplomacy/facts";
import { holdsWhole } from "../../main/engine/partition/holders";
import type { FactionId, GameState, Goal, ManifestLeaf, Scenario, TerritoryId } from "../../main/engine/types";
import { faction, spain, territory, tiny, withUnits } from "../support/support";

const red = faction("red");
const blue = faction("blue");
const leaf = (kind: string, data: object = {}): ManifestLeaf => ({ kind, ...data }) as ManifestLeaf;
const withGoals = (goals: Readonly<Record<string, Goal>>, base: Scenario = tiny()): Scenario => ({
  ...base,
  victory: { ...base.victory, goals: goals }
});
const standingOf = (scenario: Scenario, state: GameState, id: FactionId) =>
  goalStandings(scenario, state).find((entry) => entry.factionId === id)!;

/** Blue plays for its two territories and the highlands, Red's: one capture short. */
const highlandsGoal: Goal = {
  ends: true,
  requires: [leaf("holds-count", { count: 3 }), leaf("holds-count", { count: 1, of: ["highlands"] })]
};

describe("computer players read goals", () => {
  it("counts steps short as the captures the unmet ground conditions need, at least", () => {
    const scenario = withGoals({
      blue: highlandsGoal,
      red: { ends: true, requires: [leaf("holds-count", { count: 5 }), leaf("turn-at-least", { turn: 9 })] }
    });
    const state = withUnits(scenario, []);
    expect(standingOf(scenario, state, blue)).toMatchObject({ holds: false, stepsShort: 1 });
    expect(standingOf(scenario, state, red)).toMatchObject({ holds: false, stepsShort: 3 });
    const either = withGoals({
      red: {
        ends: true,
        requires: [
          {
            kind: "any-of",
            of: [leaf("side-gone", { faction: "blue" }), leaf("side-holds-at-most", { count: 1, faction: "blue" })]
          },
          leaf("holds-territory", { territoryId: "isle" }),
          leaf("holds-city", { cityId: "port-town" })
        ]
      }
    });
    // Blue holds two whole and a share of the isle: one capture caps it; the isle and the port town are one each.
    expect(standingOf(either, state, red).stepsShort).toBe(1);
    // A side without a goal is as short of the share rule as before: three territories needed, two held.
    expect(standingOf(either, state, blue)).toMatchObject({ holds: false, stepsShort: 1 });
  });

  it("raises no alarm for a goal that waits on something capture cannot close, but counts the ground of an any-of", () => {
    const steps = (requires: Goal["requires"], turnNumber = 1): number => {
      const scenario = withGoals({ blue: { ends: true, requires } });
      return standingOf(scenario, { ...withUnits(scenario, []), turnNumber }, blue).stepsShort;
    };
    const treaty = leaf("treaty-in-force", { clause: "non-aggression", with: "red" });
    // Blue holds two whole: the count is met, the treaty is not.
    expect(steps([leaf("holds-count", { count: 2 }), treaty])).toBe(Number.POSITIVE_INFINITY);
    expect(steps([leaf("holds-count", { count: 3 }), leaf("trust-at-least", { value: 90, with: "red" })])).toBe(
      Number.POSITIVE_INFINITY
    );
    // Either drive Red off the map (two whole territories and a share of the isle) or the treaty: the ground way counts.
    expect(steps([{ kind: "any-of", of: [leaf("side-gone", { faction: "red" }), treaty] }])).toBe(3);
    // Time closes a turn-at-least; a passed turn-at-most never closes.
    expect(steps([leaf("holds-count", { count: 3 }), leaf("turn-at-least", { turn: 9 })])).toBe(1);
    expect(steps([leaf("holds-count", { count: 3 }), leaf("turn-at-most", { turn: 2 })], 3)).toBe(
      Number.POSITIVE_INFINITY
    );
    const blocked = withGoals({ blue: { ends: true, requires: [leaf("holds-count", { count: 2 }), treaty] } });
    const state = withUnits(blocked, []);
    expect(pressingRivals(blocked, state, red, assess(blocked, state, red).profile).has(blue)).toBe(false);
  });

  it("counts a leaf one capture closes as one step, inside an any-of with leaves capture cannot close too", () => {
    const spanish = spain();
    const north = faction("north");
    const steps = (requires: Goal["requires"]): number => {
      const scenario = withGoals({ north: { ends: true, requires } }, spanish);
      return standingOf(scenario, withUnits(scenario, []), north).stepsShort;
    };
    const building = spanish.buildings[0]?.id ?? "";
    expect(steps([leaf("holds-airfield", { territoryId: "valencia" })])).toBe(1);
    expect(steps([leaf("has-building", { buildingId: building, territoryId: "valencia" })])).toBe(1);
    // Mixed: a treaty, an item, or Madrid: the capture of Madrid is the way, one step.
    expect(
      steps([
        {
          kind: "any-of",
          of: [
            leaf("treaty-in-force", { clause: "non-aggression", with: "republic" }),
            leaf("item-done", { itemId: spanish.manifest?.items[0]?.id }),
            leaf("holds-territory", { territoryId: "madrid" })
          ]
        }
      ])
    ).toBe(1);
    expect(
      steps([
        {
          kind: "any-of",
          of: [
            leaf("trust-at-least", { value: 90, with: "republic" }),
            leaf("unlocked", { unitTypeId: spanish.unitTypes[0]?.id })
          ]
        }
      ])
    ).toBe(Number.POSITIVE_INFINITY);
  });

  it("sees the capture that would complete a rival's airfield goal", () => {
    const spanish = spain();
    const state = withUnits(spanish, []);
    const airbases = new Set(
      spanish.buildings
        .filter((building) =>
          building.effects.some((effect) => effect.kind === "airbase" || effect.kind === "all-weather-airbase")
        )
        .map((building) => building.id)
    );
    const site = spanish.subTerritories.find(
      (sub) => state.subTerritories[sub.id]?.buildings.some((id) => airbases.has(id)) === true
    );
    expect(site).toBeDefined();
    const holder = state.subTerritories[site!.id]!.holder;
    const rival = spanish.factions.map((entry) => entry.id).find((id) => id !== holder)!;
    const scenario = withGoals(
      { [rival]: { ends: true, requires: [leaf("holds-airfield", { territoryId: site!.territoryId })] } },
      spanish
    );
    const standing = standingOf(scenario, state, rival);
    expect(standing.stepsShort).toBe(1);
    expect(reachesWith(scenario, state, standing, [site!.territoryId])).toBe(true);
  });

  it("knows which captures would complete a rival's goal, and which ground a goal names", () => {
    const scenario = withGoals({ blue: highlandsGoal });
    const state = withUnits(scenario, []);
    const blueStanding = standingOf(scenario, state, blue);
    expect(reachesWith(scenario, state, blueStanding, [territory("highlands")])).toBe(true);
    expect(reachesWith(scenario, state, blueStanding, [territory("westfold")])).toBe(false);
    expect(reachesWith(scenario, state, { ...blueStanding, stepsShort: 2 }, [territory("highlands")])).toBe(false);
    expect(reachesWith(scenario, state, { ...blueStanding, holds: true }, [territory("highlands")])).toBe(false);
    expect([...namedGround(scenario, blue)]).toEqual(["highlands"]);
    expect(namedGround(scenario, red).size).toBe(0);
    const cities = withGoals({
      red: {
        ends: true,
        requires: [
          {
            kind: "any-of",
            of: [leaf("holds-territory", { territoryId: "isle" }), leaf("holds-city", { cityId: "port-town" })]
          }
        ]
      }
    });
    expect([...namedGround(cities, red)].sort()).toEqual(["harbor", "isle"]);
  });

  it("raises no alarm for a goal that never ends the game, held or not", () => {
    const scenario = withGoals({
      blue: { ends: false, requires: [leaf("side-alive"), leaf("holds-count", { count: 1, of: ["highlands"] })] }
    });
    const state = withUnits(scenario, []);
    expect(standingOf(scenario, state, blue).stepsShort).toBe(Number.POSITIVE_INFINITY);
    expect(pressingRivals(scenario, state, red, assess(scenario, state, red).profile).has(blue)).toBe(false);
    expect(namedGround(scenario, blue).size).toBe(0);
  });

  it("takes divided ground whole, every part and every city in it", () => {
    const scenario = spain();
    const state = withUnits(scenario, []);
    const after = withTaken(scenario, state, faction("north"), [territory("madrid")]);
    expect(holdsWhole(scenario, after, territory("madrid"), faction("north"))).toBe(true);
    expect(
      scenario.cities
        .filter((city) => city.territoryId === "madrid")
        .every((city) => after.cityControl[city.id] === "north")
    ).toBe(true);
  });

  it("defends a territory its rival's goal names: its stake is raised and it is critical when the rival can reach it", () => {
    const placed: readonly (readonly [string, string, string])[] = [
      ["blue-marines", "blue", "harbor"],
      ["red-rangers", "red", "highlands"]
    ];
    // Without its goal Blue would need every territory, so taking the highlands alone would not win it the game.
    const plain: Scenario = { ...tiny(), victory: { ...tiny().victory, cityShare: 1, territoryShare: 1 } };
    const goals = withGoals({ blue: highlandsGoal }, plain);
    const before = assess(plain, withUnits(plain, placed), red);
    const after = assess(goals, withUnits(goals, placed), red);
    expect(after.stake(territory("highlands"))).toBeGreaterThan(before.stake(territory("highlands")));
    expect(after.isCritical(territory("highlands"))).toBe(true);
    expect(before.isCritical(territory("highlands"))).toBe(false);
    expect(pressingRivals(goals, withUnits(goals, placed), red, after.profile).has(blue)).toBe(true);
    // Ground no goal names keeps its stake.
    expect(after.stake(territory("westfold"))).toBe(before.stake(territory("westfold")));
  });

  it("will not hand a side the ground that completes its goal", () => {
    const scenario = spain();
    const north = faction("north");
    const republic = faction("republic");
    const start = withUnits(scenario, []);
    // The North holds Madrid and eight more whole; the Republic would hand it a ninth.
    const victoryGround = scenario.territories.filter((entry) => entry.countsForVictory).map((entry) => entry.id);
    const objectives = new Set(scenario.index.factions.get(republic)?.objectiveTerritoryIds ?? []);
    const handed = victoryGround.find((id) => id !== "madrid" && !objectives.has(id)) as TerritoryId;
    const northGround = [
      territory("madrid"),
      ...victoryGround.filter((id) => id !== "madrid" && id !== handed).slice(0, 8)
    ];
    const state = withTaken(scenario, start, north, northGround);
    const handing = withTaken(scenario, state, republic, [handed]);
    const draft = {
      clauses: [{ from: republic, territoryId: handed, to: north, type: "hand-ground" as const }],
      lifetime: 2,
      parties: [republic, north]
    };
    const score = scoreTreaty(treatyViewFor(scenario, handing, republic), republic, draft);
    expect(score.reasons.some((reason) => reason.code === "veto-victory")).toBe(true);
    // One short of ten even with it: no veto on victory grounds.
    const fewer = withTaken(scenario, start, north, northGround.slice(0, 8));
    const short = scoreTreaty(
      treatyViewFor(scenario, withTaken(scenario, fewer, republic, [handed]), republic),
      republic,
      draft
    );
    expect(short.reasons.some((reason) => reason.code === "veto-victory")).toBe(false);
  });
});
