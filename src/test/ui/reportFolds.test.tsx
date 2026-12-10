// @vitest-environment jsdom
// The turn report's folds. The score folds shut, each battle is a row that
// folds open onto its card with a mark of what it came to, and a place chosen on the map opens
// its battle; there is no separate battle view and no Next battle.
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { BattleOutcome, FactionId, GameState, GradeId, TerritoryId } from "../../main/engine/types";
import type { BattleGroup } from "../../main/presentation/battle/battles";
import { battleMark, markArt } from "../../main/presentation/battle/mark";
import { gradeFamily } from "../../main/presentation/battle/grades";
import { type ReportCard, useReportCard } from "../../main/screens/report/useReportCard";
import { madridRepulsed, roadMeeting, spainShowcaseOutcomes, threeSidedAssault } from "../support/battleFixtures";
import { faction, spain, territory } from "../support/support";

afterEach(cleanup);

const scenario = spain();
const start = initialGameState(scenario);
const north = faction("north");
const republic = faction("republic");
const showcase = spainShowcaseOutcomes();
const group = (...battles: readonly BattleOutcome[]): BattleGroup => ({
  battles: battles.map((battle, index) => ({ battle, index })),
  key: "k",
  kind: "assault"
});

describe("a battle's mark", () => {
  it("says a place taken, held, or for its attackers thrown back", () => {
    expect(battleMark(scenario, group(...threeSidedAssault), start, republic)).toBe("taken");
    expect(battleMark(scenario, group(madridRepulsed), start, republic)).toBe("held");
    expect(battleMark(scenario, group(madridRepulsed), start, north)).toBe("thrown-back");
    expect(battleMark(scenario, group(madridRepulsed), start, undefined)).toBe("held");
  });

  it("says a place still fought over, left empty, or its attackers destroyed", () => {
    const contested: Pick<GameState, "control"> = {
      control: { ...start.control, [territory("madrid")]: { factionIds: [north, republic], kind: "contested" } }
    };
    expect(battleMark(scenario, group(madridRepulsed), contested, republic)).toBe("still-fighting");
    const empty = {
      ...madridRepulsed,
      site: { kind: "assault", occupation: { kind: "left-empty" }, territoryId: territory("madrid") }
    } as BattleOutcome;
    expect(battleMark(scenario, group(empty), start, republic)).toBe("left-empty");
    const wiped = scenario.d20.grades.find((each) => gradeFamily(each) === "attacker-eliminated");
    const destroyed =
      wiped === undefined
        ? ({
            ...scenario,
            d20: {
              ...scenario.d20,
              grades: [
                ...scenario.d20.grades,
                {
                  attacker: { demoralized: "all", lossPercent: 100 },
                  defender: { demoralized: "none", lossPercent: 0, weakestDestroyed: false },
                  ground: 0,
                  id: "wiped" as GradeId,
                  name: "Wiped out"
                }
              ]
            }
          } as typeof scenario)
        : scenario;
    const grade = (wiped?.id ?? "wiped") as GradeId;
    expect(battleMark(destroyed, group({ ...madridRepulsed, grade }), start, north)).toBe("destroyed");
  });

  it("says a road won, or a meeting with no winner (both turn back), and draws every mark with outcome art", () => {
    expect(battleMark(scenario, { ...group(roadMeeting), kind: "meeting" }, start, republic)).toBe("road-won");
    const stalled = {
      ...roadMeeting,
      site: { between: [territory("navarra"), territory("pais-vasco")], kind: "meeting" }
    } as BattleOutcome;
    expect(battleMark(scenario, { ...group(stalled), kind: "meeting" }, start, republic)).toBe("no-winner");
    expect(battleMark(scenario, { ...group(stalled), kind: "meeting" }, start, north)).toBe("no-winner");
    expect(Object.keys(markArt).sort()).toEqual([
      "destroyed",
      "held",
      "left-empty",
      "no-winner",
      "road-won",
      "still-fighting",
      "taken",
      "thrown-back"
    ]);
  });
});

/** The report card alone, with its two calls as buttons, as a screen would make them. */
function Harness({
  grab,
  viewer
}: {
  readonly grab: (card: ReportCard) => void;
  readonly viewer: FactionId | undefined;
}): JSX.Element {
  const report = useReportCard({
    result: { finalState: start, outcomes: showcase },
    scenario,
    scoreState: start,
    seed: 1,
    title: "Turn report",
    viewer
  });
  grab(report);
  return <div>{report.card.body}</div>;
}

describe("the Report card's folds", () => {
  it("folds the score shut, and opens a place's battle from the map, then folds them all again", async () => {
    let report: ReportCard | undefined;
    const { container } = render(
      <Harness
        grab={(card) => {
          report = card;
        }}
        viewer={republic}
      />
    );
    expect(report?.card.footer).toBeUndefined();
    // The phone's box: the report asks for the whole stage, not the 85% of a long list.
    expect(report?.card.full).toBe(true);
    expect(report?.card.back).toBeUndefined();
    const score = container.querySelector<HTMLDetailsElement>('details.fold[data-section="score"]')!;
    expect(score.open).toBe(false);
    await userEvent.setup().click(within(score).getByText("Score"));
    expect(within(score).getByRole("list", { name: "Score" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Next battle" })).toBeNull();
    let found = false;
    act(() => {
      found = report!.openBattleAt(territory("madrid"));
    });
    expect(found).toBe(true);
    const open = [...container.querySelectorAll<HTMLDetailsElement>("details.battle-card")].filter((card) => card.open);
    expect(open).toHaveLength(1);
    expect(open[0]?.dataset["places"]).toContain("madrid");
    expect(open[0]?.querySelector(".battle-card-body")).not.toBeNull();
    act(() => {
      found = report!.openBattleAt("nowhere" as TerritoryId);
    });
    expect(found).toBe(false);
    act(() => {
      report!.closeBattle();
    });
    expect([...container.querySelectorAll<HTMLDetailsElement>("details.battle-card")].some((card) => card.open)).toBe(
      false
    );
  });

  it("scrolls a place's battle into view each time the place is asked for, and folds only that place's battle shut", () => {
    const scrolled: Element[] = [];
    // The test setup stubs scrolling: record each card asked to scroll into view.
    const scroll = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(function record(
      this: HTMLElement
    ) {
      scrolled.push(this);
    });
    let report: ReportCard | undefined;
    const { container } = render(
      <Harness
        grab={(card) => {
          report = card;
        }}
        viewer={republic}
      />
    );
    const openPlaces = (): readonly (string | undefined)[] =>
      [...container.querySelectorAll<HTMLDetailsElement>("details.battle-card")]
        .filter((card) => card.open)
        .map((card) => card.dataset["places"]);
    act(() => {
      report!.openBattleAt(territory("madrid"));
    });
    act(() => {
      report!.openBattleAt(territory("murcia"));
    });
    act(() => {
      report!.openBattleAt(territory("madrid"));
    });
    expect(scrolled.map((card) => (card as HTMLElement).dataset["places"])).toEqual(["madrid", "murcia", "madrid"]);
    expect([...openPlaces()].sort()).toEqual(["madrid", "murcia"]);
    act(() => {
      report!.closeBattleAt(territory("madrid"));
    });
    expect(openPlaces()).toEqual(["murcia"]);
    scroll.mockRestore();
  });

  it("leaves out the men lost when the report has no reader", () => {
    const { container } = render(<Harness grab={() => undefined} viewer={undefined} />);
    expect(container.querySelector(".battle-card summary .battle-loss")).toBeNull();
    expect(container.querySelector(".battle-card summary .battle-mark")).not.toBeNull();
  });
});
