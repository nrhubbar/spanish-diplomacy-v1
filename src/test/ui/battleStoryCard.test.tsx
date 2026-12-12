// @vitest-environment jsdom
// Battles with several sides the story card, its info button, the map
// lines for units sent home or pushed back, and the crisis banner. The battles are real turns
// resolved by the engine with loaded dice (`battleStoryFixtures.ts`).
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BattleStoryOutcome, TurnOutcome } from "../../main/engine/types";
import { RouteLayer } from "../../main/map/RouteLayer";
import { groupRoutes, retreatRoutes } from "../../main/map/routes";
import { staticMapView } from "../../main/map/view";
import { crisisNotices, endedCrises } from "../../main/presentation/diplomacy/crisis";
import { CrisisBanner } from "../../main/screens/CrisisBanner";
import { accessBuild } from "../../main/presentation/screens/diplomacy/starts";
import { type ReportCard, useReportCard } from "../../main/screens/report/useReportCard";
import { crisesAt, storiesWithoutBattle, storyOfGroup } from "../../main/presentation/screens/report/stories";
import {
  everyoneAtWar,
  next,
  republic,
  rioja,
  rioja3,
  south,
  storyOf,
  turnAt,
  north
} from "../support/battleStoryFixtures";
import { initialGameState } from "../../main/engine/resolution";
import { spainM2, territory } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/crisis";
import "../../main/i18n/en/shell";
import "../../main/i18n/en/battleStory";
import "../../main/i18n/en/common";
import "../../main/i18n/en/card";

afterEach(cleanup);

/** The report card alone, as a screen would make it. */
function Harness({
  grab,
  outcomes,
  scenario,
  state,
  viewer
}: {
  readonly grab?: (card: ReportCard) => void;
  readonly outcomes: readonly TurnOutcome[];
  readonly scenario: ReturnType<typeof spainM2>;
  readonly state: ReturnType<typeof initialGameState>;
  readonly viewer: typeof republic | undefined;
}): JSX.Element {
  const report = useReportCard({
    result: { finalState: state, outcomes },
    scenario,
    scoreState: state,
    seed: 1,
    title: "Turn report",
    viewer
  });
  grab?.(report);
  return <div>{report.card.body}</div>;
}

describe("the story card in the turn report", () => {
  const split = turnAt(2, 3, [17, 17], everyoneAtWar);
  const render3 = (viewer: typeof republic | "nobody" = republic) =>
    render(
      <Harness
        outcomes={split.result.outcomes}
        scenario={split.scenario}
        state={split.result.finalState}
        viewer={viewer === "nobody" ? undefined : viewer}
      />
    );

  it("is one card for a three-sided battle, telling each side in order with the viewer's first and marked", async () => {
    const { container } = render3();
    expect(container.querySelectorAll("details.battle-card")).toHaveLength(1);
    const card = container.querySelector<HTMLDetailsElement>("details.battle-card")!;
    expect(card.dataset["sides"]).toBe("3");
    await userEvent.setup().click(within(card).getByText(/Battle for La Rioja/u));
    const sides = [...card.querySelectorAll(".battle-story-side")];
    expect(sides.map((entry) => entry.querySelector(".battle-story-faction")?.textContent)).toEqual([
      "Republican Government",
      "Northern Insurgent Command", // wording-ok: name from the scenario or the app, not catalog wording
      "Southern Insurgent Command" // wording-ok: name from the scenario or the app, not catalog wording
    ]);
    expect(sides[0]?.querySelector(".battle-story-you")?.textContent).toBe("You");
    expect(card.querySelectorAll(".battle-story-you")).toHaveLength(1);
    expect(within(card).getByText(t("battleStory.facingShare", { defence: "6", share: "3" }))).toBeVisible();
    expect(within(card).getByText(t("battleStory.endContested", { place: "La Rioja", unit: "Army r1" }))).toBeVisible();
    expect(card.querySelector(".battle-story-holder")?.textContent).toContain(
      t("battleStory.endHeld", { place: "La Rioja", unit: "Southern Insurgent Command" })
    );
    // The old note for several attackers is replaced by the info button, and the rolls fold under the story.
    expect(card.querySelector(".battle-rule")).toBeNull();
    expect(card.querySelectorAll(".battle-story-rolls .battle-engagement")).toHaveLength(2);
  });

  it("explains the rule with this battle's numbers from the info button, and closes it again", async () => {
    const { container } = render3();
    const user = userEvent.setup();
    await user.click(screen.getByText(/Battle for La Rioja/u));
    const button = container.querySelector<HTMLButtonElement>(".battle-story .icon-tip-button")!;
    expect(button).toHaveAccessibleName(t("common.iconTip", { name: t("battleStory.infoName") }));
    await user.click(button);
    const note = screen.getByRole("tooltip");
    expect(note.textContent).toContain(
      "The defence of 6 was split by attack: 4 against Southern Insurgent Command (12) and 3 against Republican Government (8)." // wording-ok: fragment or sentence assembled from catalog lines and scenario names
    );
    // The whole rule is written out in a disclosure, as a list.
    const steps = container.querySelectorAll(".battle-story-rule ol li");
    expect(steps).toHaveLength(2);
    expect(container.querySelector(".battle-story-rule summary")?.textContent).toBe(t("battleStory.infoName"));
    await user.click(button);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("keeps today's card for a two-sided battle", async () => {
    const plain = turnAt(2, 0, [17]);
    const { container } = render(
      <Harness
        outcomes={plain.result.outcomes}
        scenario={plain.scenario}
        state={plain.result.finalState}
        viewer={republic}
      />
    );
    expect(plain.result.outcomes.some((outcome) => outcome.kind === "battle-story")).toBe(false);
    await userEvent.setup().click(screen.getByText(/Battle for La Rioja/u));
    expect(container.querySelector(".battle-story")).toBeNull();
    expect(container.querySelector(".battle-occupation")).not.toBeNull();
  });

  it("shows no 'You' to a reader who is none of the sides", async () => {
    const { container } = render3("nobody");
    await userEvent.setup().click(screen.getByText(/Battle for La Rioja/u));
    expect(container.querySelector(".battle-story-you")).toBeNull();
    expect(container.querySelector(".battle-story-faction")?.textContent).toBe("Northern Insurgent Command"); // wording-ok: name from the scenario or the app, not catalog wording
  });

  it("gives a story with no roll a card of its own, which the map can open", () => {
    const story = storyOf(split.result);
    const walked: BattleStoryOutcome = {
      ...story,
      contested: true,
      groups: story.groups.map((group) => ({ ...group, battleIndex: undefined, roll: undefined })),
      site: "entry"
    } as unknown as BattleStoryOutcome;
    expect(storiesWithoutBattle([walked], [])).toHaveLength(1);
    let report: ReportCard | undefined;
    const { container } = render(
      <Harness
        grab={(card) => {
          report = card;
        }}
        outcomes={[walked]}
        scenario={split.scenario}
        state={split.result.finalState}
        viewer={republic}
      />
    );
    const card = container.querySelector<HTMLDetailsElement>("details.battle-card")!;
    expect(card.dataset["battleKind"]).toBe("entry");
    expect(card.open).toBe(false);
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    let found = false;
    act(() => {
      found = report!.openBattleAt(rioja);
    });
    expect(found).toBe(true);
    expect(container.querySelector<HTMLDetailsElement>("details.battle-card")?.open).toBe(true);
    expect(within(card).getByText(/entered La Rioja together/u)).toBeVisible();
    act(() => {
      report!.closeBattleAt(rioja);
    });
    expect(container.querySelector<HTMLDetailsElement>("details.battle-card")?.open).toBe(false);
    let elsewhere = true;
    act(() => {
      elsewhere = report!.openBattleAt(territory("navarra"));
    });
    expect(elsewhere).toBe(false);
  });

  it("words a crisis the report lists, once the treaty words have loaded", async () => {
    const combined = turnAt(2, 3, [17]);
    render(
      <Harness
        outcomes={combined.result.outcomes}
        scenario={combined.scenario}
        state={combined.result.finalState}
        viewer={republic}
      />
    );
    expect(await screen.findByText(/Crisis in La Rioja: Republican Government stayed in ground/u)).toBeInTheDocument();
  });
});

describe("map lines for units sent home or pushed back", () => {
  const defended = turnAt(3, 3, [2, 2], everyoneAtWar);

  it("draws a route from the battle to where each unit went, in its side's colour", () => {
    const entries = defended.result.outcomes.flatMap(retreatRoutes);
    expect(entries.map((entry) => [entry.unitId, entry.from, entry.to, entry.kind])).toEqual(
      expect.arrayContaining([["r1", "la-rioja", "pais-vasco", "retreat"]])
    );
    const groups = groupRoutes([], defended.result.outcomes).filter((route) => route.kind === "retreat");
    expect(groups.map((route) => [route.factionId, route.from, route.to, route.count])).toEqual([
      ["republic", "la-rioja", "pais-vasco", 3],
      ["south", "la-rioja", "castilla-y-leon", 3]
    ]);
    const view = { ...staticMapView, outcomes: defended.result.outcomes };
    render(
      <svg>
        <RouteLayer
          anchor={(id) => ({ x: id.length * 20, y: id.length * 5 })}
          factionColor={(id) => (id === "republic" ? "hsla(0, 100%, 50%, 1)" : "hsla(120, 100%, 50%, 1)")}
          unit={1}
          view={view}
        />
      </svg>
    );
    const lines = [...document.querySelectorAll<SVGGElement>("[data-route-kind='retreat']")];
    expect(lines).toHaveLength(2);
    expect(lines[0]?.getAttribute("style")).toContain("--route-color: hsla(0, 100%, 50%, 1)");
    expect(lines[0]?.querySelector(".map-route-head")).not.toBeNull();
    expect(lines[0]?.querySelector(".map-route-line")?.getAttribute("stroke-dasharray")).not.toBeNull();
    expect(lines[0]?.querySelector(".map-outcome-retreat")).not.toBeNull();
  });

  it("draws nothing for units that stayed, guests, or a battle with no story", () => {
    // Both attackers win and stay; only the defender, pushed back by its shares, gets a line.
    const held = turnAt(2, 3, [17, 17], everyoneAtWar);
    expect(held.result.outcomes.flatMap(retreatRoutes)).toEqual([
      { factionId: "north", from: "la-rioja", kind: "retreat", to: "navarra", unitId: "n1" }
    ]);
    const story = storyOf(defended.result);
    const stayed = {
      ...story,
      armies: story.armies.map((army) => ({ ...army, ending: { kind: "home", to: story.territoryId } }))
    } as unknown as BattleStoryOutcome;
    expect(retreatRoutes(stayed)).toEqual([]);
    expect(retreatRoutes(defended.result.outcomes.find((outcome) => outcome.kind === "battle") as TurnOutcome)).toEqual(
      []
    );
  });
});

describe("the crisis banner", () => {
  const begun = turnAt(2, 3, [17]);
  const open = begun.result.finalState.diplomacy?.crises ?? [];

  it("says who, where, by when and what settles it, with buttons that open the place and draw up Military Access", async () => {
    const onDraw = vi.fn();
    const onOpenPlace = vi.fn();
    render(
      <CrisisBanner onDraw={onDraw} onOpenPlace={onOpenPlace} open={open} scenario={begun.scenario} viewer={republic} />
    );
    const banner = screen.getByRole("region", { name: t("crisis.region") });
    expect(within(banner).getByText(t("crisis.title", { place: "La Rioja" }))).toBeVisible();
    expect(within(banner).getByText(t("crisis.briefOpen", { when: "Turn 2 · Early August 1936" }))).toBeVisible();
    const user = userEvent.setup();
    await user.click(within(banner).getByText(t("crisis.title", { place: "La Rioja" })));
    expect(banner.textContent).toContain(
      "before the end of Turn 2 · Early August 1936" // wording-ok: fragment or sentence assembled from catalog lines and scenario names
    );
    expect(banner.textContent).toContain(
      "Otherwise you will be at war with Southern Insurgent Command." // wording-ok: fragment or sentence assembled from catalog lines and scenario names
    );
    await user.click(within(banner).getByRole("button", { name: t("crisis.openPlaceLabel", { place: "La Rioja" }) }));
    expect(onOpenPlace).toHaveBeenCalledWith("la-rioja");
    await user.click(
      within(banner).getByRole("button", { name: t("crisis.drawOtherLabel", { holder: "Southern Insurgent Command" }) })
    );
    expect(onDraw).toHaveBeenCalledWith(
      expect.objectContaining({ counterpart: "south", status: "open", viewerHolds: false })
    );
  });

  it("shows an ended crisis once, with how it ended and no way to draw up access", async () => {
    const board = next(begun.result);
    const war = crisisNotices(begun.scenario, republic, [], []);
    expect(war).toEqual([]);
    const ended = turnAt(2, 3, [17]);
    const outcomes: readonly TurnOutcome[] = [{ crisis: open[0]!, how: "war", kind: "crisis-ended" }];
    render(
      <CrisisBanner
        ended={endedCrises(outcomes)}
        onDraw={vi.fn()}
        onOpenPlace={vi.fn()}
        open={[]}
        scenario={ended.scenario}
        viewer={south}
      />
    );
    expect(screen.getByText(t("crisis.endedTitle", { place: "La Rioja" }))).toBeVisible();
    expect(screen.getByText(t("crisis.briefWar"))).toBeVisible();
    await userEvent.setup().click(screen.getByText(t("crisis.endedTitle", { place: "La Rioja" })));
    expect(screen.getByText(/not settled in time/u)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Military Access/u })).toBeNull();
    expect(board.turnNumber).toBe(2);
  });

  it("is not there for a side outside the crisis, or without a crisis", () => {
    const { container } = render(
      <CrisisBanner onDraw={vi.fn()} onOpenPlace={vi.fn()} open={open} scenario={begun.scenario} viewer={north} />
    );
    expect(container.querySelector(".crisis-banner")).toBeNull();
    expect(rioja3(1, 1).scenario.id).toBeDefined();
  });
});

describe("drawing up Military Access for a crisis", () => {
  const [crisis] = turnAt(2, 3, [17]).result.finalState.diplomacy?.crises ?? [];
  if (crisis === undefined) throw new Error("Expected a crisis.");
  const { scenario } = rioja3(2, 3);

  it("fills the builder for the holder to offer it, and for the other side to ask for it", () => {
    expect(accessBuild(scenario, south, crisis)).toMatchObject({
      asks: [],
      others: ["republic"],
      offers: [{ from: "south", to: "republic", type: "passage" }]
    });
    expect(accessBuild(scenario, republic, crisis)).toMatchObject({
      asks: [{ from: "south", to: "republic", type: "passage" }],
      others: ["south"],
      offers: []
    });
  });

  it("opens a plain treaty when the scenario's treaties cannot carry Military Access", () => {
    const plain = { ...scenario, diplomacy: { ...scenario.diplomacy!, clauses: [] } };
    expect(accessBuild(plain, south, crisis)).toMatchObject({ asks: [], offers: [], others: ["republic"] });
    const none = { ...scenario, diplomacy: undefined } as unknown as typeof scenario;
    expect(accessBuild(none, south, crisis).offers).toEqual([]);
  });
});

describe("several crises, the plain-talks label, a mixed turn and a story without its battle", () => {
  const begun = turnAt(2, 3, [17]);
  const story = storyOf(begun.result);
  const first = story.crises![0]!;
  const second = { ...first, other: north };

  it("tells every crisis a combined operation began, not only the story's first", async () => {
    const outcomes: readonly TurnOutcome[] = [...begun.result.outcomes, { crisis: second, kind: "crisis-started" }];
    expect(crisesAt(outcomes, story)).toEqual([first, second]);
    const { container } = render(
      <Harness outcomes={outcomes} scenario={begun.scenario} state={begun.result.finalState} viewer={republic} />
    );
    await userEvent.setup().click(screen.getByText(/Battle for La Rioja/u));
    const holder = container.querySelector(".battle-story-holder")?.textContent ?? "";
    expect(holder).toContain("Republican Government stayed without Military Access"); // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    expect(holder).toContain("Northern Insurgent Command stayed without Military Access"); // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    expect(container.querySelectorAll(".battle-story-rule ol li").length).toBe(5);
  });

  it("words the button as plain talks where treaties cannot carry Military Access, or where the builder is closed", () => {
    const open = [first];
    expect(crisisNotices(begun.scenario, republic, open)[0]?.drawLabel).toBe(
      t("crisis.drawOther", { holder: "Southern Insurgent Command" })
    );
    expect(crisisNotices(begun.scenario, republic, open, [], false)[0]?.drawLabel).toBe(
      t("crisis.talks", { counterpart: "Southern Insurgent Command" })
    );
    expect(crisisNotices(begun.scenario, south, open, [], false)[0]?.drawLabel).toBe(
      t("crisis.talks", { counterpart: "Republican Government" })
    );
    const plain = { ...begun.scenario, diplomacy: { ...begun.scenario.diplomacy!, clauses: [] } };
    expect(crisisNotices(plain, south, open)[0]?.drawLabel).toBe(
      t("crisis.talks", { counterpart: "Republican Government" })
    );
  });

  it("keeps a story's card and an ordinary battle's card apart in one turn", () => {
    const split = turnAt(2, 3, [17, 17], everyoneAtWar);
    const plain = turnAt(2, 0, [17]).result.outcomes.find((outcome) => outcome.kind === "battle") as unknown as Extract<
      TurnOutcome,
      { kind: "battle" }
    >;
    const elsewhere = { ...plain, site: { ...plain.site, territoryId: territory("navarra") } } as TurnOutcome;
    const told = storyOf(split.result);
    const shifted = {
      ...told,
      groups: told.groups.map((group) => ({ ...group, battleIndex: (group.battleIndex ?? 0) + 1 }))
    } as BattleStoryOutcome;
    const outcomes = [
      elsewhere,
      ...split.result.outcomes.map((outcome) => (outcome.kind === "battle-story" ? shifted : outcome))
    ];
    const { container } = render(
      <Harness outcomes={outcomes} scenario={split.scenario} state={split.result.finalState} viewer={republic} />
    );
    const cards = [...container.querySelectorAll("details.battle-card")];
    expect(cards).toHaveLength(2);
    expect(cards.map((card) => card.getAttribute("data-sides")).sort()).toEqual(["2", "3"]);
    expect(storiesWithoutBattle(outcomes, [])).toHaveLength(1);
  });

  it("gives a story whose roll is not among the turn's battles a card of its own", () => {
    const lost = {
      ...story,
      groups: story.groups.map((group) => ({ ...group, battleIndex: 99 }))
    } as BattleStoryOutcome;
    expect(storiesWithoutBattle([lost], [])).toHaveLength(1);
    expect(
      storyOfGroup([lost], { battles: [{ battle: undefined as never, index: 0 }], key: "k", kind: "assault" })
    ).toBeUndefined();
  });
});

describe("what the story shows of other sides is what the old card shows", () => {
  it("names a unit's retreat or return only where the battle's own retreat or origin names it", () => {
    const { result } = turnAt(3, 3, [2, 2], everyoneAtWar);
    const told = storyOf(result);
    const battles = result.outcomes.filter(
      (outcome): outcome is Extract<TurnOutcome, { kind: "battle" }> => outcome.kind === "battle"
    );
    const origins = new Map(
      battles.flatMap((battle) => battle.attacker.armies.map((army) => [army.unitId, army.from] as const))
    );
    const retreats = new Map(
      battles.flatMap((battle) => battle.retreats.map((retreat) => [retreat.unitId, retreat.to] as const))
    );
    for (const army of told.armies) {
      if (army.ending.kind === "home") expect(army.ending.to).toBe(origins.get(army.unitId));
      if (army.ending.kind === "pushed-back") expect(army.ending.to).toBe(retreats.get(army.unitId));
    }
    // Every side's men lost is the sum of the old card's per-unit losses, plus surrenders it never counted away.
    for (const side of told.sides) {
      const ids = new Set(told.armies.filter((army) => army.factionId === side.factionId).map((army) => army.unitId));
      const men = battles
        .flatMap((battle) => battle.losses)
        .filter((loss) => ids.has(loss.unitId))
        .reduce((sum, loss) => sum + loss.men, 0);
      expect(side.menLost).toBeGreaterThanOrEqual(men);
    }
  });
});
