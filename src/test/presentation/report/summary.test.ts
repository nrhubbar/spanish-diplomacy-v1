import { describe, expect, it } from "vitest";
import { initialGameState } from "../../../main/engine/resolution";
import type { BattleOutcome, ControlChange, ScenarioId, TurnOutcome } from "../../../main/engine/types";
import { groupBattles } from "../../../main/presentation/battle/battles";
import {
  battlesWorstFirst,
  lostGroundIn,
  menLostIn,
  reportHeadline,
  sideScores
} from "../../../main/presentation/report/summary";
import { layersFor } from "../../../main/screens/shell/LayerSwitches";
import { spainShowcaseOutcomes } from "../../support/battleFixtures";
import { faction, shippedRegistry, spain, territory } from "../../support/support";

const republic = faction("republic");
const battles = (outcomes: readonly TurnOutcome[]): readonly BattleOutcome[] =>
  outcomes.filter((outcome): outcome is BattleOutcome => outcome.kind === "battle");

describe("the Report's headline (U-23)", () => {
  it("reads places taken and lost from the turn's control changes when the screen has them", () => {
    const changes: readonly ControlChange[] = [
      {
        after: { factionId: republic, kind: "controlled" },
        before: { factionId: faction("south"), kind: "controlled" },
        territoryId: territory("aragon")
      },
      {
        after: { factionIds: [republic, faction("north")], kind: "contested" },
        before: { factionId: republic, kind: "controlled" },
        territoryId: territory("madrid")
      },
      {
        after: { factionId: faction("north"), kind: "controlled" },
        before: { factionId: faction("south"), kind: "controlled" },
        territoryId: territory("galicia")
      }
    ];
    // Madrid is contested and the viewer still shares it: neither taken nor lost.
    expect(reportHeadline([], republic, changes)).toEqual({ lost: [], menLost: 0, won: ["aragon"] });
    const gone: ControlChange = {
      after: { factionIds: [faction("north"), faction("south")], kind: "contested" },
      before: { factionIds: [republic, faction("north")], kind: "contested" },
      territoryId: territory("madrid")
    };
    expect(reportHeadline([], republic, [gone]).lost).toEqual(["madrid"]);
  });

  it("reads the same places from a turn's control changes as from its battles", () => {
    const outcomes = spainShowcaseOutcomes();
    const changes = battles(outcomes).flatMap((battle): ControlChange[] => {
      if (battle.site.kind === "meeting" || battle.site.occupation.kind !== "taken") return [];
      const taker = battle.site.occupation.factionId;
      // The place was the defender's before; an empty place entered by several sides was no player's.
      const before = battle.defender.armies.find((army) => army.factionId !== taker)?.factionId ?? faction("nobody");
      return [
        {
          after: { factionId: taker, kind: "controlled" },
          before: { factionId: before, kind: "controlled" },
          territoryId: battle.site.territoryId
        }
      ];
    });
    for (const viewer of spain().factions.map((entry) => entry.id)) {
      const fromChanges = reportHeadline(outcomes, viewer, changes);
      const fromOutcomes = reportHeadline(outcomes, viewer);
      expect([viewer, [...fromChanges.won].sort(), [...fromChanges.lost].sort()]).toEqual([
        viewer,
        [...fromOutcomes.won].sort(),
        [...fromOutcomes.lost].sort()
      ]);
    }
  });

  it("reads them from battles and places taken whole otherwise, with the men lost", () => {
    const outcomes = spainShowcaseOutcomes();
    const flipped: TurnOutcome = {
      factionId: republic,
      kind: "territory-flipped",
      territoryId: territory("murcia")
    } as TurnOutcome;
    const headline = reportHeadline([...outcomes, flipped], republic);
    expect(headline.won).toContain("murcia");
    const taken = battles(outcomes).find(
      (battle) =>
        battle.site.kind !== "meeting" &&
        battle.site.occupation.kind === "taken" &&
        battle.site.occupation.factionId !== republic &&
        battle.defender.armies.some((army) => army.factionId === republic)
    );
    if (taken === undefined || taken.site.kind === "meeting")
      throw new Error("the showcase has no place taken from the Republic");
    expect(headline.lost).toContain(taken.site.territoryId);
    expect(headline.won).not.toContain(taken.site.territoryId);
    expect(headline.menLost).toBe(groupBattles(outcomes).reduce((sum, group) => sum + menLostIn(group, republic), 0));
    expect(headline.menLost).toBeGreaterThan(0);
  });

  it("counts a side's casualties and surrenders in a battle, and whether it lost its ground", () => {
    const [group] = groupBattles(spainShowcaseOutcomes()).filter((entry) => menLostIn(entry, republic) > 0);
    if (group === undefined) throw new Error("no battle with republican losses");
    const battle = group.battles[0]!.battle;
    const own = [...battle.attacker.armies, ...battle.defender.armies].find((army) => army.factionId === republic)!;
    const surrendered = {
      ...group,
      battles: [{ ...group.battles[0]!, battle: { ...battle, losses: [], surrenderedMen: { [own.unitId]: 120 } } }]
    };
    expect(menLostIn(surrendered, republic)).toBe(120);
    expect(menLostIn(group, faction("nobody"))).toBe(0);
    expect(lostGroundIn(group, faction("nobody"))).toBe(false);
  });
});

describe("the Report's battles and scores (U-23)", () => {
  it("puts ground lost first, then the most men lost, then the viewer's other battles, then the rest", () => {
    const outcomes = spainShowcaseOutcomes();
    const ordered = battlesWorstFirst(outcomes, republic);
    expect(new Set(ordered.map((group) => group.key))).toEqual(
      new Set(groupBattles(outcomes).map((group) => group.key))
    );
    const rank = ordered.map((group) => [lostGroundIn(group, republic) ? 0 : 1, menLostIn(group, republic)] as const);
    for (let index = 1; index < rank.length; index += 1) {
      const [lostBefore, menBefore] = rank[index - 1]!;
      const [lost, men] = rank[index]!;
      expect(lostBefore <= lost).toBe(true);
      if (lostBefore === lost) expect(menBefore >= men).toBe(true);
    }
    // No viewer: the turn's own order.
    expect(battlesWorstFirst(outcomes, undefined)).toEqual(groupBattles(outcomes));
  });

  it("scores every side against victory, the viewer first", () => {
    const scenario = spain();
    const scores = sideScores(scenario, initialGameState(scenario), faction("north"));
    expect(scores.map((score) => score.factionId)).toEqual([
      "north",
      ...scenario.factions.map((entry) => entry.id).filter((id) => id !== "north")
    ]);
    for (const score of scores) {
      expect(score.territories.needed).toBeGreaterThan(0);
      expect(score.cities.held).toBeGreaterThanOrEqual(0);
    }
    expect(sideScores(scenario, initialGameState(scenario), undefined)).toHaveLength(scenario.factions.length);
  });

  it("offers the Rail layer only where the scenario has rail (U-35)", () => {
    expect(layersFor(spain())).toContain("rail");
    const europe = shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;
    expect(layersFor(europe)).not.toContain("rail");
    expect(layersFor(europe)).toContain("sub-territories");
  });
});
