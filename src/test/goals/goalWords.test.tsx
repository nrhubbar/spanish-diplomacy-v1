// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { Goal, ManifestCondition, ManifestLeaf, Scenario } from "../../main/engine/types";
import {
  endRuleText,
  goalConditionText,
  goalCount,
  goalLines,
  goalSentence,
  victoryText
} from "../../main/presentation/turn/goals";
import { conditionText } from "../../main/presentation/manifest/items";
import { sideScores } from "../../main/presentation/report/summary";
import { turnCard } from "../../main/screens/shell/TopCards";
import { Scores } from "../../main/screens/report/useReportCard";
import { faction, spain, tiny } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/summary";
import "../../main/i18n/en/goals";
import "../../main/i18n/en/manifest";
import "../../main/i18n/en/card";

const leaf = (kind: string, data: object = {}): ManifestLeaf => ({ kind, ...data }) as ManifestLeaf;
const withGoals = (goals: Readonly<Record<string, Goal>>, endTurn?: number, base: Scenario = tiny()): Scenario => ({
  ...base,
  victory: { ...base.victory, goals: goals, ...(endTurn === undefined ? {} : { endTurn }) }
});

describe("goals in words", () => {
  const scenario = tiny();
  const goal = (condition: ManifestCondition): string => goalConditionText(scenario, condition, faction("blue"));
  const need = (condition: ManifestCondition): string => conditionText(scenario, condition);

  it("words every leaf as a thing to do, with no ids", () => {
    expect(goal(leaf("holds-count", { count: 10 }))).toBe("hold 10 territories");
    expect(goal(leaf("holds-count", { count: 1 }))).toBe("hold 1 territory");
    expect(goal(leaf("holds-count", { count: 1, of: ["highlands"] }))).toBe("hold Highlands");
    expect(goal(leaf("holds-count", { count: 1, of: ["highlands", "harbor"] }))).toMatch(
      /^hold 1 of Highlands and Harbo/
    );
    expect(goal(leaf("side-holds-at-most", { count: 1, faction: "blue" }))).toBe(
      t("goals.sideAtMost", { count: 1, side: "Blue Union" })
    );
    expect(goal(leaf("side-holds-at-most", { count: 0, faction: "blue", of: ["harbor"] }))).toMatch(
      /^keep Blue Union to 0 of Harbo.* or fewer$/
    );
    expect(goal(leaf("side-alive"))).toBe("survive");
    expect(goal(leaf("side-alive", { faction: "blue" }))).toBe(t("goals.sideAlive", { side: "Blue Union" }));
    expect(goal(leaf("side-gone", { faction: "blue" }))).toBe(t("goals.sideGone", { side: "Blue Union" }));
    expect(goal(leaf("treaty-in-force", { clause: "non-aggression", with: "blue" }))).toBe(
      t("goals.treaty", { clause: "non-aggression", side: "Blue Union" })
    );
    expect(goal(leaf("trust-at-least", { value: 60, with: "blue" }))).toBe(
      t("goals.trust", { side: "Blue Union", value: "60" })
    );
    expect(
      goal({
        kind: "any-of",
        of: [leaf("side-gone", { faction: "blue" }), leaf("treaty-in-force", { clause: "subsidy", with: "blue" })]
      })
    ).toBe("drive Blue Union off the map or keep a treaty with Blue Union that has a subsidy"); // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    expect(goal(leaf("holds-territory", { territoryId: "isle" }))).toBe(
      `hold ${scenario.index.territories.get("isle" as never)?.name ?? ""}`
    );
    expect(goal(leaf("turn-at-least", { turn: 9 }))).toBe(t("goals.turnAtLeast", { turn: "9" }));
    expect(goal(leaf("turn-at-most", { turn: 9 }))).toBe("by turn 9");
    expect(goal(leaf("enemy-next-to-seat"))).toBe(t("goals.enemyNext", { faction: "Blue Union" }));
    expect(goal(leaf("holds-airfield"))).toBe(t("goals.holdsAirfield"));
    expect(goal(leaf("holds-city", { cityId: "port-town" }))).toMatch(/^hold /);
    // Never an id on screen.
    expect(goal(leaf("holds-city", { cityId: "atlantis" }))).toBe(t("goals.holdsTerritory", { territory: "a city" }));
  });

  it("words the Manifest leaves as things to do as well", () => {
    const spanish = spain();
    const item = spanish.manifest?.items[0];
    const building = spanish.buildings[0];
    const type = spanish.unitTypes[0];
    const say = (condition: ManifestCondition): string => goalConditionText(spanish, condition, faction("republic"));
    expect(say(leaf("item-done", { itemId: item?.id }))).toBe(`finish ${item?.name ?? ""}`);
    expect(say(leaf("item-excluded", { itemId: item?.id }))).toBe(`have ${item?.name ?? ""} closed off`);
    expect(say(leaf("unlocked", { unitTypeId: type?.id }))).toBe(`unlock ${type?.name ?? ""}`);
    expect(say(leaf("holds-airfield", { territoryId: "madrid" }))).toBe(
      t("goals.holdsAirfieldIn", { territory: "Madrid" })
    );
    expect(say(leaf("has-building", { buildingId: building?.id }))).toBe(`have ${building?.name ?? ""}`);
    expect(say(leaf("has-building", { buildingId: building?.id, territoryId: "madrid" }))).toBe(
      `have ${building?.name ?? ""} in Madrid`
    );
  });

  it("words the new leaves in a Manifest requirement too", () => {
    expect(need(leaf("holds-count", { count: 3 }))).toBe(
      t("manifest.need.holdsTerritory", { territory: "3 territories" })
    );
    expect(need(leaf("holds-count", { count: 1, of: ["highlands"] }))).toBe(
      t("manifest.need.holdsTerritory", { territory: "Highlands" })
    );
    expect(need(leaf("holds-count", { count: 1, of: ["highlands", "westfold"] }))).toMatch(/^you hold 1 of /);
    expect(need(leaf("side-holds-at-most", { count: 2, faction: "blue" }))).toBe(
      t("manifest.need.sideAtMost", { count: 2, side: "Blue Union" })
    );
    expect(need(leaf("side-holds-at-most", { count: 0, faction: "blue", of: ["harbor"] }))).toMatch(
      /^Blue Union holds 0 of /
    );
    expect(need(leaf("side-alive"))).toBe(t("manifest.need.selfAlive"));
    expect(need(leaf("side-alive", { faction: "blue" }))).toBe(t("manifest.need.sideAlive", { side: "Blue Union" }));
    expect(need(leaf("side-gone", { faction: "blue" }))).toBe(t("manifest.need.sideGone", { side: "Blue Union" }));
    expect(need(leaf("treaty-in-force", { clause: "trade-agreement", with: "blue" }))).toBe(
      t("manifest.need.treaty", { clause: "a trade agreement", side: "Blue Union" })
    );
    expect(need(leaf("trust-at-least", { value: 60, with: "blue" }))).toBe(
      t("manifest.need.trust", { side: "Blue Union", value: "60" })
    );
  });

  it("lists a goal's conditions with whether each holds, and a count short of its number with how many are held", () => {
    const scenario = withGoals({
      red: {
        ends: true,
        requires: [
          leaf("holds-count", { count: 3 }),
          leaf("holds-count", { count: 1, of: ["westfold"] }),
          leaf("holds-count", { count: 1, of: ["harbor"] })
        ]
      }
    });
    const state = initialGameState(scenario);
    expect(goalLines(scenario, state, faction("red"))).toEqual([
      { holds: false, text: "hold 3 territories (2 now)" },
      { holds: true, text: "hold Westfold" },
      { holds: false, text: expect.stringMatching(/^hold Harbo/) }
    ]);
    expect(goalCount(scenario, state, faction("red"))).toEqual({ held: 1, of: 3 });
    // Blue has no goal: the share rule, in one line.
    expect(goalLines(scenario, state, faction("blue"))).toEqual([
      { holds: false, text: "hold 3 of the 5 territories, or 2 of the 2 cities" }
    ]);
    expect(goalSentence(scenario, faction("blue"))).toBe(
      "Hold 3 of the 5 territories, or 2 of the 2 cities." // wording-ok: fragment or sentence assembled from catalog lines and scenario names
    );
    expect(goalSentence(withGoals({ red: { ends: false, requires: [leaf("side-alive")] } }), faction("red"))).toBe(
      t("goals.lineHoldOut", { conditions: "Survive" })
    );
  });

  it("says Spain's goal in one line", () => {
    expect(goalSentence(spain(), faction("republic"))).toBe("Hold 10 territories and hold Madrid."); // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
  });

  it("names every winner, or says nobody won", () => {
    expect(victoryText(scenario, { ended: "goal", factionIds: [faction("red")] })).toEqual({
      line: "Red League reached its goal.",
      title: "Red League wins"
    });
    expect(victoryText(scenario, { ended: "goal", factionIds: [faction("red"), faction("blue")] })).toEqual({
      line: "Red League and Blue Union reached their goals.",
      title: "Red League and Blue Union share victory"
    });
    expect(victoryText(scenario, { ended: "end-turn", factionIds: [faction("blue")] }).line).toBe(
      t("summary.lastTurnWon", { count: 1, winners: "Blue Union" })
    );
    expect(victoryText(scenario, { ended: "end-turn", factionIds: [] })).toEqual({
      line: "The game reached its last turn and no faction held its goal, so nobody won.",
      title: "Nobody wins"
    });
  });

  it("says when the game ends", () => {
    expect(endRuleText(scenario)).not.toMatch(/turn/);
    expect(endRuleText(withGoals({}, 20))).toMatch(/after turn 20 at the latest/);
  });
});

describe("goals on screen", () => {
  it("ticks each condition of the viewer's goal in the turn chip's panel", () => {
    const scenario = withGoals(
      {
        red: {
          ends: true,
          requires: [leaf("holds-count", { count: 3 }), leaf("holds-count", { count: 1, of: ["westfold"] })]
        }
      },
      12
    );
    render(<>{turnCard({ scenario, state: initialGameState(scenario), viewer: faction("red") }).body}</>);
    const items = screen.getAllByRole("listitem").filter((item) => item.closest(".goal-list") !== null);
    expect(items.map((item) => item.textContent)).toEqual([
      t("goals.now", { held: "2", text: `○${t("goals.notHeld")}: ${t("goals.holdsCount", { count: 3 })}` }),
      "✓Done: hold Westfold" // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    ]);
    expect(screen.getByText(/after turn 12 at the latest/)).toBeVisible();
    // A side with a goal of its own has no share meters.
    expect(document.querySelector(".briefing-progress")).toBeNull();
  });

  it("keeps the meters for a side playing for the share rule", () => {
    const scenario = tiny();
    render(<>{turnCard({ scenario, state: initialGameState(scenario), viewer: faction("red") }).body}</>);
    expect(document.querySelector(".briefing-progress")).not.toBeNull();
  });

  it("shows each side's goal in one line in Sides", () => {
    const scenario = spain();
    const state = initialGameState(scenario);
    render(<Scores scenario={scenario} state={state} viewer={faction("north")} />);
    expect(screen.getAllByText("Hold 10 territories and hold Madrid.")).toHaveLength(3); // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    const north = sideScores(scenario, state, faction("north"))[0];
    expect(north?.goal).toEqual({ held: 0, of: 2 });
    expect(screen.getAllByText(/of 2 parts of the goal met/)).toHaveLength(3);
  });
});
