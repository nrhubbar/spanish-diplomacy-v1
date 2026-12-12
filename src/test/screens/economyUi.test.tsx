// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it } from "vitest";
import { TopBar } from "../../main/screens/shell/TopBar";
import { initialGameState } from "../../main/engine/resolution";
import type { BuildOrder, GameState, SubTerritoryId } from "../../main/engine/types";
import { viewFor } from "../../main/engine/visibility";
import { RegistryContext } from "../../main/hooks";
import { clickMapTerritory, endTurn, queueBuildOrder, removeFromPlan } from "../../main/state/gameActions";
import { entriesOfKind, plannedBuilds, type PlanningSession } from "../../main/state/planning";
import { emptyDraft } from "../../main/state/session";
import { faction, spain, spainId, territory, testRegistry, testStore, testGame, told } from "../support/support";
import { unfortified } from "../support/pinned";
import { t } from "../../main/i18n";
import "../../main/i18n/en/shell";
import "../../main/i18n/en/app";
import "../../main/i18n/en/refusals";

afterEach(cleanup);

const barcelona = "barcelona" as SubTerritoryId;
const fortify = (factionId = "republic"): BuildOrder => ({
  factionId: faction(factionId),
  kind: "build",
  project: { buildingId: "fortifications" as never, kind: "building" },
  subTerritoryId: barcelona
});

/** A Spain game with the Republic planning and the other two factions run by the computer. */
function planning(state: GameState = unfortified(initialGameState(spain()))) {
  const game = {
    assignments: {
      [faction("republic")]: "local-human" as const,
      [faction("north")]: "computer" as const,
      [faction("south")]: "computer" as const
    },
    history: [],
    ready: [],
    scenarioId: spainId,
    gameId: testGame,
    state
  };
  return testStore({
    game: { session: { draft: emptyDraft, factionId: faction("republic"), game, phase: "planning" } }
  });
}

const session = (store: ReturnType<typeof planning>): PlanningSession =>
  store.getState().game.session as PlanningSession;

describe("planned Build orders", () => {
  it("survive opening other places, and go into the submission at End Turn", () => {
    const store = planning();
    store.dispatch(queueBuildOrder(fortify()));
    store.dispatch(clickMapTerritory(territory("madrid")));
    store.dispatch(clickMapTerritory(territory("catalunya")));
    expect(plannedBuilds(session(store))).toEqual([fortify()]);
    store.dispatch(endTurn());
    const after = store.getState().game.session;
    expect(after.phase).toBe("resolution");
    if (after.phase !== "resolution") return;
    expect(
      after.result.outcomes.some(
        (outcome) => outcome.kind === "build-queued" && outcome.order.subTerritoryId === barcelona
      )
    ).toBe(true);
  });

  it("refuse an order that is invalid or no longer fits, with the reason", () => {
    const store = planning();
    store.dispatch(queueBuildOrder(fortify()));
    store.dispatch(queueBuildOrder(fortify()));
    expect(plannedBuilds(session(store))).toHaveLength(1);
    expect(told(spain(), session(store).draft.feedback)).toBe(t("refusals.alreadyQueued"));
    store.dispatch(queueBuildOrder({ ...fortify(), subTerritoryId: "sevilla" as SubTerritoryId }));
    expect(told(spain(), session(store).draft.feedback)).toMatch(/not yours/);
    store.dispatch(
      removeFromPlan(
        entriesOfKind(session(store).draft.plan, "build")
          .slice(0, 1)
          .map((entry) => entry.key)
      )
    );
    expect(plannedBuilds(session(store))).toEqual([]);
  });
});

describe("the Funds and Manpower chips", () => {
  it("show balances with next turn's income, and hide other balances in the detail", async () => {
    const store = planning();
    const scenario = spain();
    const state = viewFor(scenario, initialGameState(scenario), faction("republic"));
    render(
      <Provider store={store}>
        <RegistryContext value={testRegistry()}>
          <TopBar
            menuOpen={false}
            onMenu={() => undefined}
            onOpen={() => undefined}
            scenario={scenario}
            state={state}
            viewer={faction("republic")}
          />
        </RegistryContext>
      </Provider>
    );
    const funds = screen.getByRole("button", { name: /^Funds 40 \+17\.5 ?next turn$/ });
    // Manpower reads through its display scale, as in the approved capture ("Manpower 18k").
    const manpower = screen.getByRole("button", { name: /^Manpower 10k \+3\.5k ?next turn$/ });
    await userEvent.click(manpower);
    expect(screen.getByRole("region", { name: "Manpower detail" })).toHaveTextContent(
      "Manpower: 10k \u00b7 +3.5k next turn" // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
    );
    expect(screen.getByRole("region", { name: "Manpower detail" })).toHaveTextContent(
      t("app.chip.hold", { held: "10k", inFull: " (10,000)" })
    );
    await userEvent.click(funds);
    expect(funds).toHaveAttribute("aria-expanded", "true");
    const detail = screen.getByRole("region", { name: "Funds detail" });
    expect(within(detail).getByRole("list", { name: t("app.chip.others") })).toHaveTextContent(
      "Northern Insurgent Commandhidden" // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
    );
    // The top bar's other buttons: whose turn it is (with the side's flag) and its date, then World and Menu.
    expect(screen.getByRole("banner", { name: /^Republican Government, Turn 1/u })).toHaveTextContent(
      /^REP 1 \u00b7 Late July 1936/u
    );
    // Named by what it shows (WCAG 2.5.3, label in name).
    expect(screen.getByRole("button", { name: "REP 1 \u00b7 Late July 1936" }).querySelector(".flag")).not.toBeNull(); // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
    expect(screen.getByRole("button", { name: t("shell.top.world") })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-haspopup", "dialog");
  });

  it("render nothing without a viewer", () => {
    const store = planning();
    const scenario = spain();
    render(
      <Provider store={store}>
        <RegistryContext value={testRegistry()}>
          <TopBar
            menuOpen={false}
            onMenu={() => undefined}
            onOpen={() => undefined}
            scenario={scenario}
            state={initialGameState(scenario)}
          />
        </RegistryContext>
      </Provider>
    );
    expect(screen.queryByRole("button", { name: /^Funds/ })).toBeNull();
    // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
    expect(screen.getByRole("button", { name: "1 \u00b7 Late July 1936" })).toHaveTextContent(
      // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
      /^1 \u00b7 Late July 1936$/u
    );
  });
});
