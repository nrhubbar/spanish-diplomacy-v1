// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, TurnOutcome } from "../../main/engine/types";
import { victoryProgress } from "../../main/engine/victory";
import { RegistryContext } from "../../main/hooks";
import type { GameView, TurnReport } from "../../main/game/types";
import type { Session } from "../../main/state/session";
import { groupBattles } from "../../main/presentation/battle/battles";
import { battlesWorstFirst } from "../../main/presentation/report/summary";
import { spainShowcaseOutcomes } from "../support/battleFixtures";
import {
  armyIn,
  faction,
  move,
  spain,
  spainId,
  territory,
  testRegistry,
  testStore,
  testGame
} from "../support/support";
import { draftOf } from "../support/drafts";
import { t } from "../../main/i18n";
import "../../main/i18n/en/summary";
import "../../main/i18n/en/app";
import "../../main/i18n/en/battle";
import "../../main/i18n/en/common";
import "../../main/i18n/en/card";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

function record(state: GameState): GameView {
  return {
    assignments: {
      [faction("republic")]: "local-human",
      [faction("north")]: "computer",
      [faction("south")]: "computer"
    },
    history: [],
    ready: [],
    scenarioId: spainId,
    gameId: testGame,
    state
  };
}

// A wide screen: the card is docked and keeps its body while a destination is chosen.
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    addEventListener: vi.fn(),
    matches: true,
    media: query,
    removeEventListener: vi.fn()
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function renderSession(session: Session, path: string) {
  const user = userEvent.setup();
  const store = testStore({ game: { session } });
  const view = render(
    <Provider store={store}>
      <RegistryContext value={testRegistry()}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </RegistryContext>
    </Provider>
  );
  return { user, view };
}

function resolution(outcomes: readonly TurnOutcome[]): Session {
  const scenario = spain();
  const state = initialGameState(scenario);
  const result: TurnReport = {
    cityChanges: [],
    controlChanges: [],
    subTerritoryChanges: [],
    finalState: state,
    outcomes,
    progress: victoryProgress(scenario, state),
    submittedOrders: [],
    turnNumber: state.turnNumber
  };
  return { game: record(state), phase: "resolution", result };
}

/** Spain at turn 2 with Covadonga demoralized at half strength and Madrid dug in. */
function shakenMadrid(): GameState {
  const base = initialGameState(spain());
  const covadonga = armyIn(base, "rep-covadonga-4");
  return {
    ...base,
    fortification: { [territory("madrid")]: { factionId: faction("republic"), level: 2 } },
    turnNumber: 2,
    units: {
      ...base.units,
      [covadonga.id]: { ...covadonga, morale: { demoralized: true, quietTurns: 0 }, strength: 370 }
    }
  };
}

describe("turn report battle cards", () => {
  afterEach(cleanup);

  it("lists the battles worst first, each a row that folds open onto its card, with no Next battle", async () => {
    const { user } = renderSession(resolution(spainShowcaseOutcomes()), "/resolution");
    await screen.findByRole("application", { name: /map/ });
    const report = screen.getByRole("complementary", { name: t("summary.turnReport") });
    expect(within(report).getByRole("heading", { name: t("summary.battles") })).toBeVisible();
    expect(within(report).getByText(/^6 battles . 3 territories changed hands/)).toBeVisible();
    const rows = [...report.querySelectorAll<HTMLDetailsElement>(".report-battle-list > li > details.battle-card")];
    expect(rows.map((row) => row.dataset["battle"])).toEqual(
      battlesWorstFirst(spainShowcaseOutcomes(), faction("republic")).map((group) => group.key)
    );
    expect(rows.every((row) => !row.open && row.querySelector(".battle-card-body") === null)).toBe(true);
    expect(
      rows.every((row) => row.querySelector("summary .battle-emblem svg") !== null && row.dataset["mark"] !== undefined)
    ).toBe(true);
    expect(rows[0]?.querySelector("summary")).toHaveTextContent(/You lost [\d,]+ m[ae]n/u);
    expect(rows[0]?.querySelector("summary .battle-mark")?.textContent).toMatch(
      /^(Taken|Held|Thrown back|Still fighting|Attackers destroyed|Left empty|Road won|Both turned back)$/u
    );
    await user.click(rows[0]!.querySelector("summary")!);
    expect(rows[0]!.open).toBe(true);
    expect(rows[0]!.querySelector(".battle-card-body")).not.toBeNull();
    await user.click(rows[1]!.querySelector("summary")!);
    expect(rows.filter((row) => row.open)).toHaveLength(2);
    expect(within(report).queryByRole("button", { name: "Next battle" })).toBeNull();
    expect(screen.getByRole("complementary", { name: t("summary.turnReport") })).toBeVisible();
    await user.click(rows[0]!.querySelector("summary")!);
    expect(rows[0]!.querySelector(".battle-card-body")).toBeNull();
  });

  it("gives every attack its sides, odds, die, named modifiers, and effects", async () => {
    const { user } = renderSession(resolution(spainShowcaseOutcomes()), "/resolution");
    await screen.findByRole("application", { name: /map/ });
    const threeSided = groupBattles(spainShowcaseOutcomes()).find((group) => group.battles.length === 2)!;
    const card = document.querySelector(`.battle-card[data-battle="${threeSided.key}"]`);
    if (card instanceof HTMLElement) await user.click(card.querySelector("summary")!);
    if (!(card instanceof HTMLElement)) throw new Error("no three-sided card");
    const scope = within(card);
    expect(card.querySelector(".battle-title")).toHaveTextContent(/ · Costly victory$/);
    expect(scope.getByText(/attack: Attacker repulsed$/)).toBeVisible();
    expect(scope.getAllByRole("rowheader", { name: t("card.dieWorks", { level: "1" }) })).toHaveLength(2);
    expect(scope.getAllByRole("rowheader", { name: "Popular resistance" })).toHaveLength(2);
    expect(scope.getByRole("rowheader", { name: t("common.mod.below", { count: 1 }) })).toBeVisible();
    expect(scope.getAllByRole("table", { name: t("app.ledger.dieModifiers") })).toHaveLength(2);
    expect(
      scope.getByText(t("battle.effect.destroyed", { men: "550", unit: "Wad-Ras Infantry Regiment No. 1" }))
    ).toBeVisible();
    expect(card.querySelector(".battle-flavor")?.textContent).toMatch(/\S/);
    const rule = scope.getByText(t("battle.assaultTitle"));
    await userEvent.setup().click(rule);
    expect(scope.getByText(/Only Southern Insurgent Command succeeded/)).toBeVisible();
  });

  it("reads the same flavor lines in a replay of the same game", async () => {
    const first = renderSession(resolution(spainShowcaseOutcomes()), "/resolution");
    await screen.findByRole("application", { name: /map/ });
    await first.user.click(document.querySelector<HTMLElement>(".battle-card summary")!);
    const lines = [...document.querySelectorAll(".battle-flavor")].map((element) => element.textContent);
    expect(lines).toHaveLength(1);
    first.view.unmount();
    const second = renderSession(resolution(spainShowcaseOutcomes()), "/resolution");
    await screen.findByRole("application", { name: /map/ });
    await second.user.click(document.querySelector<HTMLElement>(".battle-card summary")!);
    expect([...document.querySelectorAll(".battle-flavor")].map((element) => element.textContent)).toEqual(lines);
  });

  it("lists statuses and draws battle medallions on the map", async () => {
    const outcomes: readonly TurnOutcome[] = [
      ...spainShowcaseOutcomes(),
      {
        capturedByFactionId: faction("north"),
        cause: { holdingFactionIds: [faction("north")], kind: "held" },
        kind: "disbanded-move",
        men: 500,
        order: move("republic", "rep-catalan-columns", "catalunya", "aragon")
      }
    ];
    renderSession(resolution(outcomes), "/resolution");
    await screen.findByRole("application", { name: /map/ });
    const report = screen.getByRole("complementary", { name: t("summary.turnReport") });
    for (const label of ["Surrendered (1)", "Bounced (1)", "Recovered (1)", "Reinforcement arrived (1)"]) {
      expect(within(report).getByText(label)).toBeVisible();
    }
    expect(within(report).getByText(/recovered its morale in Valencia/)).toBeVisible();
    expect(document.querySelectorAll(".map-outcome-battle").length).toBeGreaterThanOrEqual(6);
    expect(document.querySelector('.map-outcome-battle[data-battle-result="both-demoralized"]')).not.toBeNull();
  });

  it("leaves the report as it was when no battle was fought", async () => {
    renderSession(
      resolution([
        {
          factionId: faction("republic"),
          kind: "no-move",
          unitId: armyIn(initialGameState(spain()), "rep-wad-ras-1").id
        }
      ]),
      "/resolution"
    );
    await screen.findByRole("application", { name: /map/ });
    expect(screen.getByText(t("summary.noBattles"))).toBeVisible();
    expect(screen.queryByRole("button", { name: "Next battle" })).toBeNull();
    expect(screen.getByRole("heading", { name: t("summary.happened") })).toBeVisible();
  });
});

describe("planning with strength and morale", () => {
  afterEach(cleanup);

  const planning = (): Session => ({
    draft: draftOf({ selectedUnitIds: [] }),
    factionId: faction("republic"),
    game: record(shakenMadrid()),
    phase: "planning"
  });

  it("prints the side's sums on its marker, and a tap on it opens the place", async () => {
    const { user } = renderSession(planning(), "/orders");
    await screen.findByRole("application", { name: /map/ });
    const marker = document.querySelector<HTMLElement>('.map-marker[data-territory-id="madrid"]')!;
    // Zoomed in far enough, the marker reads attack-defence with no count of units (map-levels).
    const surface = document.querySelector<HTMLElement>(".map-surface")!;
    for (let press = 0; press < 40 && marker.querySelector(".map-marker-row") === null; press += 1)
      fireEvent.keyDown(surface, { key: "+" });
    expect(marker.querySelector(".map-marker-row")?.textContent).toMatch(/^\d+-\d+$/u);
    expect(marker).toHaveAccessibleName(/^Madrid\. Republican Government: \d+ units, attack \d+, defence \d+$/u);
    // A tap on the marker opens its place's card.
    await user.click(marker);
    expect(screen.getByRole("complementary", { name: "Madrid" })).toBeVisible();
  });
});
