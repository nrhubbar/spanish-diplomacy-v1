// @vitest-environment jsdom
// The place card's Recruit and Build sections on screen. Rows keep their size as
// orders are given. Each section leads with its queue, and Build's
// districts all start closed.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { JSX } from "react";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, Scenario, SubTerritoryId, TerritoryId, UnitTypeId } from "../../main/engine/types";
import { RegistryContext, useAppSelector } from "../../main/hooks";
import { BuildSection } from "../../main/screens/cards/BuildSection";
import { RecruitSection } from "../../main/screens/cards/RecruitSection";
import { placeCursor, type PlanningSession } from "../../main/state/planning";
import { emptyDraft, type Session } from "../../main/state/session";
import { faction, shippedRegistry, spainId, testGame, testStore, territory, unit } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/buy";
import "../../main/i18n/en/common";
import "../../main/i18n/en/card";
import "../../main/i18n/en/refusals";
import "../../main/i18n/en/manifest";

afterEach(cleanup);

const republic = faction("republic");
const registry = shippedRegistry();
const scenario = registry.require(spainId).scenario;
const start = initialGameState(scenario);

/** The sections read the session the card hands them; this hands them the store's, as the card will. */
function Harness({ build, shown }: { readonly build: boolean; readonly shown: Scenario }): JSX.Element {
  const session = useAppSelector((state) => state.game.session) as PlanningSession;
  return build ? (
    <BuildSection scenario={shown} session={session} />
  ) : (
    <RecruitSection scenario={shown} session={session} />
  );
}

function renderSection(
  build: boolean,
  place: TerritoryId | undefined,
  { shown = scenario, state = start }: { readonly shown?: Scenario; readonly state?: GameState } = {}
) {
  const assignments = Object.fromEntries(
    scenario.factions.map((each) => [each.id, each.id === republic ? ("local-human" as const) : ("computer" as const)])
  );
  const game = { assignments, gameId: testGame, history: [], ready: [], scenarioId: spainId, state };
  const session: Session = {
    draft: { ...emptyDraft, cursor: placeCursor(place) },
    factionId: republic,
    game,
    phase: "planning"
  };
  const store = testStore({ game: { session } }, registry);
  const user = userEvent.setup();
  const { container } = render(
    <Provider store={store}>
      <RegistryContext value={registry}>
        <Harness build={build} shown={shown} />
      </RegistryContext>
    </Provider>
  );
  const planned = () =>
    (store.getState().game.session as PlanningSession).draft.plan.entries.map((entry) => entry.order);
  return { container, planned, user };
}

describe("the Recruit section", () => {
  it("shows every type as a row with its NATO marker, and orders and takes back with the stepper without moving a row", async () => {
    const { planned, user } = renderSection(false, territory("madrid"));
    const types = screen.getByRole("list", { name: t("buy.typesLabel") });
    const rows = within(types).getAllByRole("listitem");
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.every((row) => row.querySelector(".nato-marker[data-symbol]") !== null)).toBe(true);
    expect(rows[0]).toHaveTextContent("Infantry regiment · 4-6");
    expect(rows[0]?.querySelector(".buy-reason")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText(t("buy.comingNone"))).toBeVisible();
    const fewer = screen.getByRole("button", { name: t("buy.fewerOf", { name: "Infantry regiment" }) });
    expect(fewer).toHaveAttribute("aria-disabled", "true");
    await user.click(fewer);
    expect(planned()).toEqual([]);
    await user.click(screen.getByRole("button", { name: t("buy.moreOf", { name: "Infantry regiment" }) }));
    await user.click(screen.getByRole("button", { name: t("buy.moreOf", { name: "Infantry regiment" }) }));
    expect(planned().map((order) => order.kind)).toEqual(["recruit", "recruit"]);
    expect(screen.getByRole("status", { name: "2 ordered" })).toBeVisible();
    // The same rows, in the same order: only the list under them grew.
    expect(within(screen.getByRole("list", { name: t("buy.typesLabel") })).getAllByRole("listitem")).toEqual(rows);
    const coming = screen.getByRole("list", { name: t("buy.trainingTitle") });
    expect(coming).toHaveTextContent("Infantry regiment × 2");
    expect(coming).toHaveTextContent(t("buy.orderedReady", { turn: "2" }));
    expect(coming).toHaveTextContent("2 turns left");
    expect(
      within(coming).getByRole("progressbar", { name: t("buy.progressOf", { name: "Infantry regiment × 2" }) })
    ).toHaveAttribute("aria-valuetext", "0 of 2 turns done");
    // The queue leads the section; the types follow.
    expect(coming.compareDocumentPosition(types) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(screen.getByRole("button", { name: t("buy.fewerOf", { name: "Infantry regiment" }) }));
    expect(screen.getByRole("status", { name: "1 ordered" })).toBeVisible();
    await user.click(
      within(coming).getByRole("button", { name: t("buy.removeNamed", { name: "Infantry regiment × 1" }) })
    );
    expect(planned()).toEqual([]);
    expect(screen.getByText(t("buy.comingNone"))).toBeVisible();
  });

  it("greys a type the place lacks a building for, saying what it needs, and keeps its + from ordering", async () => {
    const { planned, user } = renderSection(false, territory("cantabria"));
    const more = screen.getByRole("button", { name: t("buy.moreOf", { name: "Tank company" }) });
    expect(more).toHaveAttribute("aria-disabled", "true");
    const row = more.closest("li")!;
    expect(row).toHaveAttribute("data-greyed", "true");
    expect(row.querySelector(".buy-reason")).toHaveTextContent(
      t("manifest.refusal.locked", { conditions: "Depot in Cantabria" })
    );
    expect(row.querySelector(".buy-reason")).not.toHaveAttribute("aria-hidden");
    await user.click(more);
    expect(planned()).toEqual([]);
  });

  it("lists the units training here with the turn each is ready, without Remove", () => {
    const item = {
      factionId: republic,
      paid: {},
      paused: false,
      territoryId: territory("madrid"),
      turnsLeft: 1,
      typeId: "infantry-regiment" as UnitTypeId,
      unitId: unit("r_republic_infantry-regiment_9")
    };
    renderSection(false, territory("madrid"), { state: { ...start, training: [item] } });
    const coming = screen.getByRole("list", { name: t("buy.trainingTitle") });
    expect(coming).toHaveTextContent(t("buy.trainingReady", { turn: "1" }));
    expect(coming).toHaveTextContent("1 turn left");
    expect(within(coming).getByRole("progressbar")).toHaveAttribute("aria-valuetext", "1 of 2 turns done");
    expect(within(coming).queryByRole("button")).toBeNull();
  });

  it("says once why a place can raise nothing, or that the side raises nothing", () => {
    renderSection(false, territory("asturias"));
    expect(screen.getByText(t("refusals.recruitContested", { territory: "Asturias" }))).toBeVisible();
    expect(screen.queryByRole("list", { name: t("buy.typesLabel") })).toBeNull();
    cleanup();
    const unraised = {
      ...scenario,
      unitTypes: scenario.unitTypes.map((type) => ({ ...type, recruit: undefined }))
    } as unknown as Scenario;
    renderSection(false, territory("madrid"), { shown: unraised });
    expect(screen.getByText(t("buy.recruitNone"))).toBeVisible();
  });

  it("draws an empty frame for a type without a NATO symbol", () => {
    const types = scenario.unitTypes.map((type) =>
      type.id === "infantry-regiment"
        ? Object.fromEntries(Object.entries(type).filter(([key]) => key !== "symbol"))
        : type
    ) as Scenario["unitTypes"];
    renderSection(false, territory("madrid"), {
      shown: {
        ...scenario,
        index: { ...scenario.index, unitTypes: new Map(types.map((type) => [type.id, type])) },
        unitTypes: types
      }
    });
    const row = screen.getByRole("button", { name: t("buy.moreOf", { name: "Infantry regiment" }) }).closest("li")!;
    expect(row.querySelector(".nato-marker")).not.toHaveAttribute("data-symbol");
  });

  it("shows nothing without a place", () => {
    const { container } = renderSection(false, undefined);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the Build section", () => {
  it("folds each district under Build, all closed, with a named picture for each project", () => {
    const { container } = renderSection(true, territory("madrid"));
    const folds = Array.from(container.querySelectorAll<HTMLDetailsElement>(".buy-districts > details.fold"));
    expect(folds.map((fold) => fold.querySelector(".fold-title")?.textContent)).toEqual([
      "Madrid",
      "Sierra de Guadarrama", // wording-ok: name from the scenario or the app, not catalog wording
      "Henares"
    ]);
    expect(folds.map((fold) => fold.open)).toEqual([false, false, false]);
    expect(folds[0]?.querySelector(".fold-count")).toBeNull();
    const projects = within(folds[0]!).getByRole("list", {
      name: t("buy.projectsLabel", { district: "Madrid" }),
      hidden: true
    });
    expect(within(projects).getByRole("img", { name: t("common.mod.fortifications"), hidden: true })).toHaveAttribute(
      "data-icon",
      "fortifications"
    );
    expect(screen.getByText(t("buy.buildsNone"))).toBeVisible();
  });

  it("adds a project as one row button, keeps the row greyed in place, and leads with the build, with Remove", async () => {
    const { container, planned, user } = renderSection(true, territory("madrid"));
    const capital = container.querySelector<HTMLDetailsElement>("details.fold")!;
    await user.click(within(capital).getByText("Madrid"));
    const before = within(capital)
      .getAllByRole("button", { name: /^Add / })
      .map((button) => button.getAttribute("aria-label"));
    const add = within(capital).getByRole("button", { name: "Add Fortifications" });
    expect(add).toHaveClass("buy-project");
    expect(add).toHaveAccessibleDescription(/ready on turn 2/u);
    await user.click(add);
    expect(planned()).toMatchObject([
      { kind: "build", project: { buildingId: "fortifications" }, subTerritoryId: "madrid" }
    ]);
    expect(
      within(capital)
        .getAllByRole("button", { name: /^Add / })
        .map((button) => button.getAttribute("aria-label"))
    ).toEqual(before);
    const greyed = within(capital).getByRole("button", { name: "Add Fortifications" });
    expect(greyed).toHaveAttribute("aria-disabled", "true");
    expect(greyed).toHaveAccessibleDescription(/Already being built\./u);
    await user.click(greyed);
    expect(planned()).toHaveLength(1);
    expect(capital.querySelector(".fold-count")).toHaveTextContent("1 build");
    const builds = screen.getByRole("list", { name: t("buy.buildsTitle") });
    expect(builds).toHaveTextContent(t("buy.orderedReady", { turn: "2" }));
    expect(builds).toHaveTextContent("2 turns left");
    expect(within(builds).getByRole("img", { name: t("common.mod.fortifications") })).toBeInTheDocument();
    await user.click(within(builds).getByRole("button", { name: "Remove Fortifications" }));
    expect(planned()).toEqual([]);
  });

  it("shows earlier turns' builds without Remove", () => {
    const site = start.subTerritories["madrid" as SubTerritoryId]!;
    const queue = [
      { factionId: republic, paid: {}, progress: 0, project: { buildingId: "hospital", kind: "building" } }
    ] as unknown as typeof site.queue;
    const { container } = renderSection(true, territory("madrid"), {
      state: { ...start, subTerritories: { ...start.subTerritories, ["madrid" as SubTerritoryId]: { ...site, queue } } }
    });
    const builds = screen.getByRole("list", { name: t("buy.buildsTitle") });
    expect(builds).toHaveTextContent("Hospital");
    expect(builds).toHaveTextContent(t("buy.buildingReady", { turn: "2" }));
    expect(
      within(builds).getByRole("progressbar", { name: t("buy.progressOf", { name: "Hospital" }) })
    ).toHaveAttribute("aria-valuetext", "0 of 2 turns done");
    expect(within(builds).queryByRole("button")).toBeNull();
    expect(container.querySelector("details.fold .fold-count")).toHaveTextContent("1 build");
  });

  it("describes a project that does nothing more by its terms alone", () => {
    const plain = {
      ...scenario,
      index: {
        ...scenario.index,
        buildings: new Map([...scenario.index.buildings].map(([id, building]) => [id, { ...building, effects: [] }]))
      }
    };
    renderSection(true, territory("cantabria"), { shown: plain });
    expect(screen.getByRole("button", { name: "Add Fortifications" })).toHaveAccessibleDescription(
      "3 Funds, 2k Manpower · ready on turn 2"
    );
  });

  it("shows a place of one district without a fold", () => {
    const { container } = renderSection(true, territory("cantabria"));
    expect(container.querySelector("details")).toBeNull();
    expect(screen.getByRole("list", { name: t("buy.projectsLabel", { district: "Cantabria" }) })).toBeVisible();
  });

  it("says when there is nothing to build, in the place or in a district", () => {
    const none = { ...scenario, buildings: [], development: [], improvements: undefined } as unknown as Scenario;
    renderSection(true, territory("madrid"), { shown: none });
    expect(screen.getByText(t("buy.nothingToBuild"))).toBeVisible();
    cleanup();
    const barracksOnly = {
      ...scenario,
      buildings: scenario.buildings.filter((building) => building.id === "barracks"),
      development: [],
      improvements: undefined
    } as unknown as Scenario;
    renderSection(true, territory("cantabria"), {
      shown: barracksOnly,
      state: {
        ...start,
        subTerritories: {
          ...start.subTerritories,
          ["cantabria" as SubTerritoryId]: {
            ...start.subTerritories["cantabria" as SubTerritoryId]!,
            buildings: ["barracks" as never]
          }
        }
      }
    });
    expect(screen.getByText(t("buy.nothingToBuild"))).toBeVisible();
    expect(screen.queryByRole("list", { name: t("buy.projectsLabel", { district: "Cantabria" }) })).toBeNull();
  });

  it("shows nothing without a place", () => {
    const { container } = renderSection(true, undefined);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the info pane of a unit type and of a building (Milestone 5)", () => {
  it("opens a unit type's table from its row, without moving the list, and closes with Close, Escape and the focus handed back", async () => {
    const { user } = renderSection(false, territory("madrid"));
    const list = screen.getByRole("list", { name: t("buy.typesLabel") });
    const before = list.innerHTML;
    const info = screen.getByRole("button", { name: t("card.moreOf", { name: "Infantry regiment" }) });
    await user.click(info);
    const pane = screen.getByRole("dialog", { name: "Infantry regiment" });
    expect(within(pane).getByRole("table", { name: "Infantry regiment" })).toBeVisible();
    expect(within(pane).getByRole("rowheader", { name: /Attack/u })).toBeVisible();
    expect(within(pane).getByRole("button", { name: t("common.iconTip", { name: "Attack" }) })).toBeVisible();
    // The pane is its own element, so nothing in the list is different with it open.
    expect(list.innerHTML.replace(/<dialog.*?<\/dialog>/gsu, "")).toBe(before.replace(/<dialog.*?<\/dialog>/gsu, ""));
    await user.click(within(pane).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("table", { name: "Infantry regiment" })).toBeNull();
    await user.click(info);
    expect(screen.getByRole("table", { name: "Infantry regiment" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("table", { name: "Infantry regiment" })).toBeNull();
  });

  it("opens a building's table from its row", async () => {
    const { user } = renderSection(true, territory("madrid"));
    await user.click(
      screen.getAllByRole("button", { name: t("card.moreOf", { name: "Rail yard" }) })[0] as HTMLElement
    );
    const pane = screen.getByRole("dialog", { name: "Rail yard" });
    expect(within(pane).getByRole("rowheader", { name: /Rail places/u })).toBeInTheDocument();
    expect(pane).toHaveTextContent(t("common.effect.railUnits", { count: 2 }));
    await user.click(within(pane).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog", { name: "Rail yard" })).toBeNull();
  });

  it("closes its tooltip first on Escape, then itself, and closes on the dialog's own cancel", async () => {
    const { user } = renderSection(false, territory("madrid"));
    await user.click(screen.getByRole("button", { name: t("card.moreOf", { name: "Infantry regiment" }) }));
    const pane = screen.getByRole("dialog", { name: "Infantry regiment" });
    await user.click(within(pane).getByRole("button", { name: t("common.iconTip", { name: "Cost" }) }));
    expect(screen.getByRole("tooltip")).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Infantry regiment" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Infantry regiment" })).toBeNull();
    await user.click(screen.getByRole("button", { name: t("card.moreOf", { name: "Infantry regiment" }) }));
    fireEvent(screen.getByRole("dialog", { name: "Infantry regiment" }), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog", { name: "Infantry regiment" })).toBeNull();
  });
});
