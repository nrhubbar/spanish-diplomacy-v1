import { describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { BattleOutcome, GameState, GradeId, TurnOutcome } from "../../main/engine/types";
import {
  affectedFaction,
  attackSucceeded,
  changedHands,
  claimants,
  decisiveBattle,
  groupBattles,
  groupTerritory,
  siteKey
} from "../../main/presentation/battle/battles";
import { chooseTarget, giveOrder, offersHere, type PlanningSession, propose, stageOf } from "../../main/state/planning";
import { army, loss, madridRepulsed, roadMeeting, side } from "../support/battleFixtures";
import { faction, spain, spainId, territory, unit, testGame, told } from "../support/support";
import { draftOf, type DraftShape, shapeOf } from "../support/drafts";

function d20(overrides: Partial<BattleOutcome> = {}): BattleOutcome {
  return {
    attacker: side(army("north-san-quintin-25", "north", "castilla-y-leon", 8)),
    attackerFactionId: faction("north"),
    column: 2,
    defender: side(army("rep-wad-ras-1", "republic", "madrid", 4)),
    demoralizedUnitIds: [],
    die: 12,
    grade: "stalemate" as GradeId,
    ground: 0,
    kind: "battle",
    losses: [],
    modifiers: [],
    oddsLabel: "2:1",
    retreats: [],
    score: 12,
    site: { kind: "assault", occupation: { kind: "held" }, territoryId: territory("madrid") },
    surrenderedUnitIds: [],
    ...overrides
  };
}

describe("d20 battles in the turn report (C14, D1)", () => {
  it("rings the defender when ground changed hands or the defenders lost more", () => {
    expect(affectedFaction(d20({ ground: 1 }))).toBe("republic");
    expect(affectedFaction(d20({ losses: [loss("rep-wad-ras-1", 300), loss("north-san-quintin-25", 100)] }))).toBe(
      "republic"
    );
    expect(affectedFaction(d20({ losses: [loss("rep-wad-ras-1", 100), loss("north-san-quintin-25", 300)] }))).toBe(
      "north"
    );
    expect(affectedFaction(d20())).toBe("north");
    // With no defenders on record the attacker is named.
    expect(affectedFaction(d20({ defender: side(), ground: "all" }))).toBe("north");
  });

  it("counts only a grade that takes the whole territory as a success", () => {
    expect(attackSucceeded(d20({ ground: "all" }))).toBe(true);
    expect(attackSucceeded(d20({ ground: 2 }))).toBe(false);
  });

  it("leads a card with the attack that went furthest: ground first, then the score", () => {
    const pushed = d20({ attackerFactionId: faction("south"), ground: 2, score: 9 });
    const checked = d20({ score: 15 });
    const outcomes = [checked, pushed] as readonly TurnOutcome[];
    const [group] = groupBattles(outcomes);
    expect(group?.battles).toHaveLength(2);
    expect(decisiveBattle(group!).battle).toBe(pushed);
    const higher = d20({ attackerFactionId: faction("south"), score: 18 });
    const [scores] = groupBattles([checked, higher]);
    expect(decisiveBattle(scores!).battle).toBe(higher);
    const taken = d20({ ground: "all", score: 1 });
    const [whole] = groupBattles([pushed, taken]);
    expect(decisiveBattle(whole!).battle).toBe(taken);
    expect(claimants(whole!)).toHaveLength(1);
  });

  it("keys a meeting on the road by both territories, with no territory and no change of hands", () => {
    expect(siteKey(roadMeeting)).toMatch(/^meeting:/u);
    const [group] = groupBattles([roadMeeting]);
    expect(group?.kind).toBe("meeting");
    expect(groupTerritory(group!)).toBeUndefined();
    expect(changedHands(group!)).toBe(false);
    const [held] = groupBattles([madridRepulsed]);
    expect(groupTerritory(held!)).toBe("madrid");
  });
});

describe("order choices at the edges (O2, C1, P6)", () => {
  const scenario = spain();
  const start = initialGameState(scenario);

  function planning(state: GameState, shape: DraftShape, factionId = "republic"): PlanningSession {
    return {
      draft: draftOf(shape),
      factionId: faction(factionId),
      game: { assignments: {}, history: [], ready: [], scenarioId: spainId, gameId: testGame, state },
      phase: "planning"
    };
  }

  it("opens no order before a place is open", () => {
    const nothing = planning(start, { selectedUnitIds: [] });
    expect(offersHere(scenario, nothing)).toEqual([]);
    expect(propose(scenario, nothing, "move")).toBe(nothing);
  });

  it("refuses a withdrawal with no way out, and plans one to a place held whole", () => {
    const trapped = propose(
      scenario,
      planning(start, { selectedTerritoryId: territory("islas-baleares"), selectedUnitIds: [unit("rep-baleares-37")] }),
      "withdraw"
    );
    expect(stageOf(trapped.draft)).toBeUndefined();
    expect(told(scenario, trapped.draft.feedback)).toMatch(/no way out through your own districts\.$/iu);
    const asturias = propose(
      scenario,
      planning(start, { selectedTerritoryId: territory("asturias"), selectedUnitIds: [unit("rep-asturian-militia")] }),
      "withdraw"
    );
    expect(stageOf(asturias.draft)).toEqual({ orderKind: "withdraw", step: "choose-destination" });
    const given = giveOrder(
      scenario,
      chooseTarget(scenario, asturias, { kind: "territory", territoryId: territory("cantabria") })
    );
    expect(shapeOf(given).orders).toEqual([
      { factionId: "republic", from: "asturias", kind: "withdraw", to: "cantabria", unitId: "rep-asturian-militia" }
    ]);
  });

  it("lists no destination that is not connected, and keeps a ride's legs", () => {
    const madrid = [unit("rep-wad-ras-1"), unit("rep-covadonga-4")];
    const choosing = propose(
      scenario,
      planning(start, { selectedTerritoryId: territory("madrid"), selectedUnitIds: madrid }),
      "move"
    );
    expect(shapeOf(choosing).stage).toEqual({ orderKind: "move", step: "choose-destination" });
    expect(chooseTarget(scenario, choosing, { kind: "territory", territoryId: territory("ceuta") })).toBe(choosing);
    // A move by rail keeps its legs.
    const ride = giveOrder(
      scenario,
      chooseTarget(scenario, choosing, { kind: "territory", territoryId: territory("valencia") })
    );
    const [first] = shapeOf(ride).orders;
    expect(first?.kind === "move" ? first.legs?.map((leg) => leg.kind) : []).toContain("rail");
  });
});
