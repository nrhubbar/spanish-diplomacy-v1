// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { requireFaction } from "../../main/engine/lookup";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState } from "../../main/engine/types";
import { victoryProgress } from "../../main/engine/victory";
import { RegistryContext } from "../../main/hooks";
import { loadPackage, PackageValidationError } from "../../main/scenarios/loader";
import { briefingAutoOpened, briefingSlice } from "../../main/state/briefingSlice";
import { exitGame, startGame } from "../../main/state/gameActions";
import { selectVictoryStanding } from "../../main/state/selectors";
import { emptyDraft } from "../../main/state/session";
import tinyMap from "../fixtures/scenarios/tiny-front/map.json";
import tinyScenario from "../fixtures/scenarios/tiny-front/scenario.json";
import { city, faction, spain, spainId, territory, testRegistry, testStore, tiny, testGame } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/shell";
import "../../main/i18n/en/home";
import "../../main/i18n/en/app";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

describe("briefing data", () => {
  const assetPaths = new Set([
    "src/test/fixtures/scenarios/tiny-front/geometry.svg",
    "src/test/fixtures/scenarios/tiny-front/foot.svg"
  ]);
  const load = (scenarioDocument: unknown) => () =>
    loadPackage({
      assetPaths,
      mapDocument: tinyMap,
      mapPath: "map.json",
      scenarioDocument,
      scenarioPath: "scenario.json"
    });

  it("gives every faction of every package an objective and a first-turn hint", () => {
    for (const summary of testRegistry().list()) {
      for (const entry of testRegistry().require(summary.id).scenario.factions) {
        expect(entry.briefing.objective.length, `${summary.id}/${entry.id}`).toBeGreaterThan(0);
        // The tutorial (unlisted) words its hint as an instruction.
        if (summary.listed) expect(entry.briefing.firstTurnHint, `${summary.id}/${entry.id}`).toMatch(/\?$/);
      }
    }
  });

  it("rejects a faction without a briefing, or with empty text (L1)", () => {
    const withoutBriefing = structuredClone(tinyScenario);
    const factions = withoutBriefing.factions.map(({ briefing, ...rest }, index) =>
      index === 0 ? rest : { ...rest, briefing }
    );
    expect(load({ ...withoutBriefing, factions })).toThrow(/factions\.0\.briefing/);

    const emptyHint = structuredClone(tinyScenario);
    for (const entry of emptyHint.factions) entry.briefing.firstTurnHint = "";
    expect(load(emptyHint)).toThrow(PackageValidationError);
  });

  it("states victory numbers in objectives that match the scenario's thresholds", () => {
    for (const summary of testRegistry().list()) {
      const scenario = testRegistry().require(summary.id).scenario;
      for (const entry of scenario.factions) {
        const standing = selectVictoryStanding(scenario, initialGameState(scenario), entry.id);
        for (const [kind, measure] of [
          ["territories", standing.territories],
          ["cities", standing.cities]
        ] as const) {
          const stated = new RegExp(`(\\d+) of (\\d+) ${kind}`).exec(entry.briefing.objective);
          if (stated === null) continue;
          expect([Number(stated[1]), Number(stated[2])], `${summary.id}/${entry.id} ${kind}`).toEqual([
            measure.needed,
            measure.total
          ]);
        }
      }
    }
  });
});

describe("victory standing selector", () => {
  it("matches the engine's victory progress for every faction", () => {
    for (const scenario of [spain(), tiny()]) {
      const state = initialGameState(scenario);
      for (const entry of victoryProgress(scenario, state)) {
        const standing = selectVictoryStanding(scenario, state, entry.factionId);
        expect(standing.territories).toMatchObject({
          held: entry.territoriesControlled,
          needed: entry.territoryThreshold
        });
        expect(standing.cities).toMatchObject({ held: entry.citiesControlled, needed: entry.cityThreshold });
      }
    }
  });

  it("measures Spain against 10 of 18 territories and 19 of 25 cities", () => {
    const standing = selectVictoryStanding(spain(), initialGameState(spain()), faction("republic"));
    expect(standing.territories).toMatchObject({ needed: 10, total: 18 });
    expect(standing.cities).toMatchObject({ needed: 19, total: 25 });
  });

  it("follows live control, counting only victory territories and cities", () => {
    const scenario = tiny();
    const start = initialGameState(scenario);
    const state: GameState = {
      ...start,
      cityControl: { ...start.cityControl, [city("port-town")]: faction("red") },
      control: { ...start.control, [territory("harbor")]: { factionId: faction("red"), kind: "controlled" } }
    };
    const before = selectVictoryStanding(scenario, start, faction("red"));
    const after = selectVictoryStanding(scenario, state, faction("red"));
    expect(after.territories.held).toBe(before.territories.held + 1);
    expect(after.cities.held).toBe(before.cities.held + 1);
    expect(after).toMatchObject({ cities: { needed: 2, total: 2 }, territories: { needed: 3, total: 5 } });
    expect(victoryProgress(scenario, state)[0]).toMatchObject({
      citiesControlled: after.cities.held,
      territoriesControlled: after.territories.held
    });
  });

  it("refuses a faction the scenario does not have", () => {
    expect(() => selectVictoryStanding(tiny(), initialGameState(tiny()), faction("green"))).toThrow("Unknown faction");
  });
});

describe("briefing slice (B4)", () => {
  const reduce = briefingSlice.reducer;

  it("records each player once and forgets them when a game starts or ends", () => {
    const once = reduce(undefined, briefingAutoOpened(faction("red")));
    const twice = reduce(once, briefingAutoOpened(faction("red")));
    expect(twice).toBe(once);
    const both = reduce(twice, briefingAutoOpened(faction("blue")));
    expect(both.autoOpenedFor).toEqual(["red", "blue"]);
    expect(reduce(both, startGame()).autoOpenedFor).toEqual([]);
    expect(reduce(both, exitGame()).autoOpenedFor).toEqual([]);
  });
});

function renderApp(store = testStore(), path = "/") {
  const user = userEvent.setup();
  const view = render(
    <Provider store={store}>
      <RegistryContext value={testRegistry()}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </RegistryContext>
    </Provider>
  );
  return { store, unmount: view.unmount, user };
}

const region = (territoryId: string): Element => {
  const element = document.querySelector(`.map-region[data-territory-id="${territoryId}"]`);
  if (element === null) throw new Error(`No region ${territoryId}`);
  return element;
};

const briefingOf = (factionId: string) => requireFaction(spain(), faction(factionId)).briefing;

describe("Briefing view", () => {
  afterEach(cleanup);

  /** Opens the Briefing from Menu, at the top bar's right, in Menu's own dialog. */
  const moreButton = (): HTMLElement => within(screen.getByRole("banner")).getByRole("button", { name: "Menu" });
  async function openBriefing(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
    await user.click(moreButton());
    await user.click(screen.getByRole("button", { name: t("shell.more.briefing") }));
    return screen.getByRole("dialog", { name: t("shell.more.briefing") });
  }

  it("never opens by itself (U-7), and opens from Menu with the objective, progress, report and controls", async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole("button", { name: "Local" }));
    await user.click(screen.getByRole("button", { name: /^Start (as |the campaign)/u }));
    await screen.findByRole("application", { name: /map/u });
    expect(screen.queryByRole("complementary")).toBeNull();
    const briefing = await openBriefing(user);
    expect(moreButton()).toHaveAttribute("aria-expanded", "true");
    expect(within(briefing).getByText(briefingOf("republic").objective)).toBeVisible();
    expect(within(briefing).getByText(briefingOf("republic").firstTurnHint)).toBeVisible();
    expect(within(briefing).getByRole("meter", { name: /^Territories: \d+ held, 10 of 18 needed$/ })).toBeVisible();
    // Spain's goal is ten territories with Madrid among them: no cities meter, the goal's parts instead.
    expect(within(briefing).queryByRole("meter", { name: /^Cities/ })).toBeNull();
    expect(within(briefing).getByText(/hold Madrid$/u)).toBeVisible();
    // The rules are said once, on the Rules page under More.
    expect(within(briefing).queryByRole("heading", { name: "How battles work" })).toBeNull();
    expect(within(briefing).getByRole("heading", { name: t("home.settingsScreen.mapControls") })).toBeVisible();
    // Reading content with no controls: the body is a tab stop so the keyboard can scroll it.
    expect(briefing.querySelector(".card-body")).toHaveAttribute("tabindex", "0");
  });

  it("goes back to Menu, and closes for the map, where a place opens its card", async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole("button", { name: "Local" }));
    await user.click(screen.getByRole("button", { name: /^Start (as |the campaign)/u }));
    await screen.findByRole("application", { name: /map/u });
    const briefing = await openBriefing(user);
    await user.click(within(briefing).getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("dialog", { name: "Menu" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: t("shell.more.briefing") }));
    await user.click(
      within(screen.getByRole("dialog", { name: t("shell.more.briefing") })).getByRole("button", { name: "Close" })
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(region("madrid"));
    expect(
      within(screen.getByRole("complementary", { name: "Madrid" })).getByRole("heading", { name: "Madrid" })
    ).toBeVisible();
  });

  it("leaves out the first-turn report after turn 1", async () => {
    const state = { ...initialGameState(spain()), turnNumber: 2 };
    const game = {
      assignments: { [faction("republic")]: "local-human" as const },
      history: [],
      ready: [],
      scenarioId: spainId,
      gameId: testGame,
      state
    };
    const { user } = renderApp(
      testStore({ game: { session: { draft: emptyDraft, factionId: faction("republic"), game, phase: "planning" } } }),
      "/orders"
    );
    await screen.findByRole("application", { name: /map/u });
    const briefing = await openBriefing(user);
    expect(within(briefing).getByRole("heading", { name: t("app.briefing.objective") })).toBeVisible();
    expect(within(briefing).queryByRole("heading", { name: t("app.briefing.report") })).not.toBeInTheDocument();
  });

  it("shares one list of map controls with Settings", async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole("button", { name: "Settings" }));
    const settingsHints = within(screen.getByRole("main"))
      .getAllByRole("listitem")
      .slice(0, 3)
      .map((item) => item.textContent);
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getByRole("button", { name: "Local" }));
    await user.click(screen.getByRole("button", { name: /^Start (as |the campaign)/u }));
    await screen.findByRole("application", { name: /map/u });
    const briefing = await openBriefing(user);
    const controls = within(briefing).getByRole("heading", {
      name: t("home.settingsScreen.mapControls")
    }).parentElement;
    if (controls === null) throw new Error("No map controls section");
    expect(
      within(controls)
        .getAllByRole("listitem")
        .map((item) => item.textContent)
    ).toEqual(settingsHints);
  });
});
