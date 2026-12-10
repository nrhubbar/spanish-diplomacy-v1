import { describe, expect, it } from "vitest";
import { initialGameState } from "../../../main/engine/resolution";
import { type BattleOutcome, battleResults, type GameState, type GradeId } from "../../../main/engine/types";
import { legendEntries } from "../../../main/map/MapLegend";
import { placeOddsPlaques } from "../../../main/map/DestinationPinLayer";
import { battleRoutes, groupRoutes } from "../../../main/map/routes";
import { staticMapView } from "../../../main/map/view";
import { armyFigures } from "../../../main/presentation/card/army";
import {
  affectedFaction,
  attackLeft,
  battleKind,
  changedHands,
  claimants,
  decisiveBattle,
  groupBattles,
  groupTerritory,
  sideFactions,
  sideLosses
} from "../../../main/presentation/battle/battles";
import {
  battleSummary,
  cardFlavor,
  columnLabel,
  flavorSeed,
  flavorValues,
  formatMen,
  lostArmies,
  occupationLine,
  sentenceCase
} from "../../../main/presentation/battle/text";
import { ruleNote } from "../../../main/presentation/battle/rules";
import { chanceTone, modifierName, percent, signed } from "../../../main/presentation/battle/odds";
import { artLevel } from "../../../main/assets/outcomes/outcomeArt";
import { outcomeKeys } from "../../../main/presentation/report/outcomeKeys";
import { outcomeLine } from "../../../main/presentation/report/outcomeText";
import { territoryName } from "../../../main/presentation/words/names";
import {
  army,
  contestedEntry,
  madridRepulsed,
  roadMeeting,
  side,
  spainShowcaseOutcomes,
  standingBattle,
  surrenderAfterBattle,
  threeSidedAssault
} from "../../support/battleFixtures";
import { armyIn, faction, move, spain, territory, tiny, unit } from "../../support/support";

function shaken(
  state: GameState,
  id: string,
  change: Partial<GameState["units"][keyof GameState["units"]]> = {}
): GameState {
  const current = armyIn(state, id);
  return {
    ...state,
    units: { ...state.units, [current.id]: { ...current, morale: { demoralized: true, quietTurns: 0 }, ...change } }
  };
}

function group(outcomes: readonly BattleOutcome[]) {
  const [first] = groupBattles(outcomes);
  if (first === undefined) throw new Error("no group");
  return first;
}

describe("army figures (C4, C5, C6)", () => {
  it("prints the values that fight, the full values when they differ, and the men", () => {
    const scenario = spain();
    const state = initialGameState(scenario);
    const full = armyFigures(scenario, state, armyIn(state, "rep-wad-ras-1"));
    expect(full).toMatchObject({
      attack: 4,
      defence: 6,
      demoralized: false,
      fullAttack: 4,
      fullDefence: 6,
      reduced: false,
      strength: 550
    });
    expect(full.dugIn).toBeUndefined();

    const half = shaken(
      { ...state, fortification: { [territory("madrid")]: { factionId: faction("republic"), level: 2 } } },
      "rep-covadonga-4",
      { strength: 370 }
    );
    const figures = armyFigures(scenario, half, armyIn(half, "rep-covadonga-4"));
    expect(figures).toMatchObject({ attack: 1, defence: 2, dugIn: 2, reduced: true, strength: 370 });
  });

  it("shows works only to the faction that dug them", () => {
    const scenario = spain();
    const state = {
      ...initialGameState(scenario),
      fortification: { [territory("madrid")]: { factionId: faction("north"), level: 3 } }
    };
    expect(armyFigures(scenario, state, armyIn(state, "rep-wad-ras-1")).dugIn).toBeUndefined();
  });

  it("reads a fixture army below full strength", () => {
    const scenario = tiny();
    const state = initialGameState(scenario);
    const rangers = armyFigures(scenario, state, armyIn(state, "red-rangers"));
    expect(rangers).toMatchObject({
      attack: 3,
      defence: 4,
      fullAttack: 4,
      fullDefence: 5,
      fullStrength: 400,
      strength: 300
    });
  });
});

describe("destination odds (C15)", () => {
  it("words every kind of estimate and modifier", () => {
    expect([chanceTone(5 / 6), chanceTone(0.5), chanceTone(1 / 6)]).toEqual(["good", "even", "poor"]);
    expect([percent(0.5), percent(1 / 6), signed(2), signed(-1), signed(0)]).toEqual([
      "50%",
      "17%",
      "+2",
      "\u22121",
      "0"
    ]);
    expect(modifierName({ kind: "dug-in", level: 2, roll: -2 })).toBe("Dug in 2 (+2)");
    expect(
      modifierName({
        factionId: faction("republic"),
        kind: "faction",
        modifierId: "popular-resistance",
        name: "Popular resistance",
        role: "defence",
        roll: -1
      })
    ).toBe("Popular resistance +1");
    expect(modifierName({ halvings: 2, kind: "odds-halving", roll: -2 })).toBe("Odds below 1:1 (2 halvings)");
  });

  it("places plaques clear of counters and of each other", () => {
    const at = { x: 100, y: 100 };
    const free = placeOddsPlaques([{ at, territoryId: territory("a"), text: "2:1 \u00b7 50%" }], []);
    expect(free.get(territory("a"))?.y).toBeLessThan(at.y);
    const covered = placeOddsPlaques(
      [
        { at, territoryId: territory("a"), text: "Reinforce" },
        { at, territoryId: territory("b"), text: "Reinforce" }
      ],
      [{ height: 40, width: 200, x: 0, y: 50 }]
    );
    expect(covered.get(territory("a"))?.y).toBeGreaterThan(at.y);
    expect(covered.get(territory("b"))).toBeDefined();
  });
});

describe("battle reports (C14)", () => {
  it("names the rule each battle was fought under", () => {
    expect(
      [threeSidedAssault[0], roadMeeting, standingBattle, contestedEntry].map((entry) =>
        entry === undefined ? "" : battleKind(entry)
      )
    ).toEqual(["assault", "meeting", "standing", "entry"]);
  });

  it("groups several attackers at one place and puts places that changed hands first", () => {
    const groups = groupBattles(spainShowcaseOutcomes());
    expect(groups.map((entry) => [entry.key, entry.battles.length])).toEqual([
      ["assault:castilla-la-mancha", 2],
      ["entry:extremadura", 1],
      ["assault:murcia", 1],
      ["assault:madrid", 1],
      ["meeting:navarra:pais-vasco", 1],
      ["assault:asturias", 1]
    ]);
    expect(groups.map((entry) => changedHands(entry))).toEqual([true, true, true, false, false, false]);
    expect(groups.map(groupTerritory)).toEqual([
      "castilla-la-mancha",
      "extremadura",
      "murcia",
      "madrid",
      undefined,
      "asturias"
    ]);
    expect(battleSummary(groups)).toBe(
      "6 battles \u00b7 3 territories changed hands \u00b7 2,835 men lost \u00b7 4 units destroyed \u00b7 5 units demoralized"
    );
    expect(battleSummary(groupBattles([roadMeeting]))).toBe("1 battle \u00b7 1 unit demoralized");
  });

  it("leads a card with the battle that decided the place", () => {
    expect(decisiveBattle(group(threeSidedAssault)).battle.attackerFactionId).toBe("south");
    const held = threeSidedAssault.map((entry) => ({ ...entry, site: madridRepulsed.site }));
    expect(decisiveBattle(group(held)).battle).toMatchObject({ grade: "costly-victory" });
  });

  it("measures sides, losses, and who a result fell on", () => {
    const [north, south] = threeSidedAssault;
    if (north === undefined || south === undefined) throw new Error("fixture");
    expect(
      sideFactions(side(army("a", "north", "x", 2), army("b", "south", "x", 5), army("c", "north", "x", 4)))
    ).toEqual(["north", "south"]);
    expect([sideLosses(south, south.attacker), sideLosses(south, south.defender)]).toEqual([450, 550]);
    expect([affectedFaction(north), affectedFaction(south), affectedFaction(standingBattle)]).toEqual([
      "north",
      "republic",
      "north"
    ]);
    expect(lostArmies(surrenderAfterBattle)).toEqual(["rep-sevilla-34"]);
    expect([formatMen(1240), columnLabel(0), columnLabel(3), north.score]).toEqual(["1,240", "below 1:1", "3:1", 3]);
  });

  it("says who holds the place", () => {
    const scenario = spain();
    expect(occupationLine(scenario, madridRepulsed)).toBe("Madrid held by Republican Government.");
    expect(occupationLine(scenario, contestedEntry)).toBe("Southern Insurgent Command took Extremadura.");
    expect(
      occupationLine(scenario, {
        ...madridRepulsed,
        site: { kind: "assault", occupation: { kind: "left-empty" }, territoryId: territory("madrid") }
      })
    ).toBe("Madrid was left empty.");
    expect(occupationLine(scenario, roadMeeting)).toBe("Northern Insurgent Command won the road and moved on.");
    expect(
      occupationLine(scenario, {
        ...roadMeeting,
        site: { between: [territory("navarra"), territory("pais-vasco")], kind: "meeting" }
      })
    ).toBe("Neither side won the road. Both turned back.");
  });

  it("fills a flavor line for every result, on a territory and on the road", () => {
    const scenario = spain();
    for (const result of battleResults) {
      for (const base of [madridRepulsed, roadMeeting]) {
        const line = sentenceCase(outcomeLine(result, flavorValues(scenario, base), flavorSeed(7, 1, 3)));
        expect(line).not.toMatch(/\{|\}/);
        expect(line.charAt(0)).toBe(line.charAt(0).toUpperCase());
      }
    }
    const name = (id: string) => territoryName(scenario, territory(id));
    expect(flavorValues(scenario, roadMeeting)).toMatchObject({
      territory: `the road between ${name("navarra")} and ${name("pais-vasco")}`
    });
    expect(flavorValues(scenario, madridRepulsed)).toMatchObject({
      city: "Madrid",
      losses: 1050,
      origin: name("castilla-y-leon")
    });
    expect(
      flavorValues(scenario, {
        ...surrenderAfterBattle,
        retreats: [{ from: territory("murcia"), to: territory("valencia"), unitId: unit("rep-sevilla-34") }]
      })
    ).toMatchObject({ retreat: "Valencia" });
    expect(flavorSeed(7, 2, 5)).toBe(flavorSeed(7, 2, 5));
    expect(flavorSeed(7, 2, 5)).not.toBe(flavorSeed(7, 2, 6));
  });

  it("covers every outcome key with art and words", () => {
    expect(outcomeKeys).toHaveLength(12);
  });
});

describe("rule notes (section 1.6, C9, M27)", () => {
  const scenario = spain();
  const state = initialGameState(scenario);

  it("needs no note for a plain two-sided assault", () => {
    expect(ruleNote(scenario, state, group([madridRepulsed]))).toBeUndefined();
  });

  it("explains several attackers with the real numbers", () => {
    const note = ruleNote(scenario, state, group(threeSidedAssault));
    expect(note?.title).toBe("How a battle with several attackers is decided");
    expect(note?.steps[0]).toBe(
      "Northern Insurgent Command and Southern Insurgent Command attacked Castilla-La Mancha at once. Sides not at war with each other attacked as one, adding their attack. Sides at war split the defence in proportion to their attack, and each fought its share. Each result hit only the share of the defence it fought."
    );
    expect(note?.steps[2]).toBe("Only Southern Insurgent Command succeeded, so it claimed Castilla-La Mancha alone.");

    const failed = threeSidedAssault.map((entry) => ({
      ...entry,
      grade: "attacker-repulsed" as GradeId,
      ground: 0 as const,
      site: madridRepulsed.site
    }));
    expect(ruleNote(scenario, state, group(failed))?.steps[2]).toBe(
      "No attack succeeded, so the defenders held Madrid."
    );
  });

  it("names the claimants' remaining attack and the winner, or the tie", () => {
    const [north, south] = threeSidedAssault;
    if (north === undefined || south === undefined) throw new Error("fixture");
    const both = [{ ...north, grade: "defender-driven-out" as GradeId, ground: "all" as const }, south];
    expect(claimants(group(both))).toHaveLength(2);
    expect(attackLeft(scenario, state, south)).toBe(8);
    const gone = {
      ...state,
      units: Object.fromEntries(Object.entries(state.units).filter(([id]) => id !== "south-granada-6"))
    };
    expect(attackLeft(scenario, gone, south)).toBe(4);
    expect(ruleNote(scenario, state, group(both))?.steps[2]).toBe(
      "Several attackers succeeded. The one with the most attack left after its own losses holds the place. Attack left: Northern Insurgent Command 4 and Southern Insurgent Command 8. Southern Insurgent Command holds it. The other winners stay, and the place is contested."
    );
    const tied = both.map((entry) => ({
      ...entry,
      site: {
        kind: "assault" as const,
        occupation: { kind: "left-empty" as const },
        territoryId: territory("castilla-la-mancha")
      }
    }));
    expect(ruleNote(scenario, state, group(tied))?.steps[2]).toContain(
      "No winner was left to hold Castilla-La Mancha, so it was left empty."
    );
  });

  it("explains entries, meetings, and standing battles", () => {
    expect(ruleNote(scenario, state, group([contestedEntry]))?.steps[1]).toBe(
      "Southern Insurgent Command had the greatest attack, so it stood as defender, with its attack of 4 as its defence and no dug-in bonus. The other sides fought it, splitting that defence in proportion to their attack."
    );
    const meeting = ruleNote(scenario, state, group([roadMeeting]));
    expect(meeting?.steps[1]).toBe(
      "Northern Insurgent Command had the greater attack and attacked with 4 against a defence of 4. On the road neither side gets a dug-in or side bonus."
    );
    expect(meeting?.steps[2]).toBe(
      "Northern Insurgent Command won and carried on as if the road were clear. The other side returned to where it started."
    );
    const drawn = {
      ...roadMeeting,
      site: { between: [territory("navarra"), territory("pais-vasco")] as const, kind: "meeting" as const }
    };
    expect(ruleNote(scenario, state, group([drawn]))?.steps[2]).toBe(
      "Neither side won, so both returned to where they started."
    );
    expect(ruleNote(scenario, state, group([standingBattle]))?.steps[0]).toBe(
      "Units of Northern Insurgent Command and Republican Government were all still in Asturias after the other battles."
    );
  });
});

describe("battle routes and legend", () => {
  it("draws a battle where an army moved into one, and nothing for a standing battle", () => {
    expect(battleRoutes(madridRepulsed).map((entry) => [entry.from, entry.to, entry.kind])).toEqual([
      ["castilla-y-leon", "madrid", "battle"],
      ["castilla-y-leon", "madrid", "battle"]
    ]);
    expect(battleRoutes(roadMeeting).map((entry) => [entry.unitId, entry.from, entry.to])).toEqual([
      ["north-america-23", "navarra", "pais-vasco"],
      ["rep-basque-column", "pais-vasco", "navarra"]
    ]);
    expect(battleRoutes(contestedEntry)).toHaveLength(2);
    expect(battleRoutes(standingBattle)).toEqual([]);
  });

  it("replaces a fought move's bounce with the battle and draws arriving reinforcements", () => {
    const bounced = {
      cause: { holdingFactionIds: [faction("republic")], kind: "held" as const },
      kind: "bounced-move" as const,
      order: move("north", "north-san-marcial-22", "castilla-y-leon", "madrid")
    };
    const routes = groupRoutes(
      [],
      [
        bounced,
        madridRepulsed,
        { kind: "reinforcement-arrived", order: move("republic", "rep-otumba-9", "valencia", "castilla-la-mancha") }
      ],
      spain()
    );
    expect(routes.map((route) => [route.kind, route.from, route.to, route.count, route.battle?.result])).toEqual([
      ["moved", "valencia", "castilla-la-mancha", 1, undefined],
      ["battle", "castilla-y-leon", "madrid", 2, "attacker-attrition"]
    ]);
    expect(routes[1]?.battle?.affectedFactionId).toBe("north");
  });

  it("lists battle results, statuses, and destinations when the map shows them", () => {
    const scenario = spain();
    const state = shaken(
      {
        ...initialGameState(scenario),
        fortification: { [territory("madrid")]: { factionId: faction("republic"), level: 1 } }
      },
      "rep-otumba-9"
    );
    const entries = legendEntries(scenario, state, { ...staticMapView, outcomes: spainShowcaseOutcomes() });
    expect(entries).toEqual(
      expect.arrayContaining(["moved", "bounced", "attacker-eliminated", "defender-exchange", "demoralized", "dug-in"])
    );
    expect(legendEntries(scenario, state, { ...staticMapView, destinationIds: [territory("madrid")] })).toContain(
      "destination"
    );
    expect(legendEntries(scenario, state, staticMapView)).not.toContain("destination");
  });
});

describe("outcome art levels", () => {
  it("clamps works levels to the pips the art can show", () => {
    expect([0, 1, 2, 3, 5].map(artLevel)).toEqual([1, 1, 2, 3, 3]);
  });
});

describe("dispatch lines that agree with the headline", () => {
  const scenario = spain();
  const leftEmpty = {
    ...madridRepulsed,
    site: { kind: "assault" as const, occupation: { kind: "left-empty" as const }, territoryId: territory("madrid") }
  };

  it("never says a place left empty was taken or held", () => {
    for (const grade of scenario.d20.grades) {
      for (const seed of [0, 1, 2, 3, 4, 5]) {
        const line = cardFlavor(scenario, { ...leftEmpty, grade: grade.id }, seed);
        expect(line).not.toMatch(/\b(took|taken|occupied|now hold|held every road|changed hands|overrun|fallen)\b/i);
        expect(line).not.toMatch(/[{}]/);
      }
    }
    expect(cardFlavor(scenario, { ...leftEmpty, grade: "costly-victory" as GradeId }, 4)).toBe(
      "Madrid was left empty. The defenders were driven out, but no attacker had a unit left to hold it."
    );
  });

  it("says the place was taken only when the attackers took it", () => {
    const taken = {
      ...madridRepulsed,
      grade: "costly-victory" as GradeId,
      site: {
        kind: "assault" as const,
        occupation: { factionId: faction("north"), kind: "taken" as const },
        territoryId: territory("madrid")
      }
    };
    const lines = [0, 1, 2, 3, 4, 5, 6].map((seed) => cardFlavor(scenario, taken, seed));
    expect(lines.some((line) => /\b(took|taken|changed hands)\b/u.test(line))).toBe(true);
    const held = { ...taken, site: { ...madridRepulsed.site } };
    expect(
      [0, 1, 2, 3, 4, 5, 6]
        .map((seed) => cardFlavor(scenario, held, seed))
        .some((line) => /\b(took|taken|changed hands)\b/u.test(line))
    ).toBe(false);
  });

  it("uses the ordinary line everywhere else", () => {
    expect(cardFlavor(scenario, madridRepulsed, 4)).toBe(
      outcomeLine("attacker-attrition", flavorValues(scenario, madridRepulsed), 4)
    );
  });
});
