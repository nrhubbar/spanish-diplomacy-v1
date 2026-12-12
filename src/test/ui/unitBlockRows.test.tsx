// @vitest-environment jsdom
// A unit that can't join the move is greyed with the reason's icon,
// the tooltip says why, and the unit's info pane has the reason as a row.
import { capitalOf } from "../../main/engine/lookup";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockIcon } from "../../main/components/icons/blockIcons";
import { initialGameState } from "../../main/engine/resolution";
import { unitName } from "../../main/presentation/words/names";
import type { GameState, SubTerritoryId, SubTerritoryState, TerritoryId, UnitId } from "../../main/engine/types";
import { blockKinds } from "../../main/presentation/card/unitBlock";
import { UnitDetails } from "../../main/screens/cards/UnitDetails";
import { UnitList } from "../../main/screens/cards/UnitList";
import { ForceFolds } from "../../main/screens/cards/ProposalCards";
import { forceBlocks, type PlanningSession, placeForces } from "../../main/state/planning";
import { emptyDraft, type Session } from "../../main/state/session";
import { faction, shippedRegistry, spainId, testGame, testStore, territory, unit } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/unitBlock";

afterEach(cleanup);

const registry = shippedRegistry();
const scenario = registry.require(spainId).scenario;
const republic = faction("republic");
const madrid = territory("madrid");
const valencia = territory("valencia");

function crowded(): GameState {
  const opening = initialGameState(scenario);
  const subTerritories: Record<string, SubTerritoryState> = { ...opening.subTerritories };
  for (const [id, rail] of Object.entries({ "castilla-la-mancha": 1, madrid: 1 })) {
    const capital = capitalOf(scenario, territory(id)) as SubTerritoryId;
    subTerritories[capital] = { ...(subTerritories[capital] as SubTerritoryState), buildings: [], rail };
  }
  return { ...opening, subTerritories, turnNumber: 2 };
}

function planning(subject: TerritoryId = valencia) {
  const assignments = Object.fromEntries(
    scenario.factions.map((each) => [each.id, each.id === republic ? ("local-human" as const) : ("computer" as const)])
  );
  const game = { assignments, gameId: testGame, history: [], ready: [], scenarioId: spainId, state: crowded() };
  const session: Session = {
    draft: { ...emptyDraft, cursor: { subject: { kind: "place", territoryId: subject } } },
    factionId: republic,
    game,
    phase: "planning"
  };
  const store = testStore({ game: { session } }, registry);
  return { session: store.getState().game.session as PlanningSession, store };
}

describe("units that can't join the move", () => {
  it("draws an icon for each reason, a slash through the thing that stops it", () => {
    const { container } = render(
      <>
        {blockKinds.map((kind) => (
          <BlockIcon key={kind} kind={kind} />
        ))}
      </>
    );
    expect(Array.from(container.querySelectorAll("svg")).map((icon) => icon.getAttribute("data-icon"))).toEqual(
      blockKinds.map((kind) => `block-${kind}`)
    );
  });

  it("greys a blocked row with its icon, names the reason on the icon, and leaves it unticked", async () => {
    const user = userEvent.setup();
    const onTick = vi.fn();
    const rows = [
      { detail: "Infantry", name: "First", unitId: unit("first") },
      { detail: "Infantry", name: "Second", unitId: unit("second") }
    ];
    const blocked = new Map([[unit("second"), { kind: "rail" as const, text: "Madrid is out of train capacity" }]]);
    const { container } = render(
      <UnitList blocked={blocked} details={(id) => <p>Table of {id}</p>} label="Units" onTick={onTick} rows={rows} />
    );
    const [first, second] = Array.from(container.querySelectorAll("li"));
    expect(first).not.toHaveAttribute("data-blocked");
    expect(second).toHaveAttribute("data-blocked", "rail");
    expect(within(second!).getByRole("checkbox", { name: "Second" })).toBeDisabled();
    expect(within(first!).getByRole("checkbox", { name: "First" })).toBeEnabled();
    expect(within(first!).queryByRole("button", { name: /Can't join/u })).toBeNull();
    await user.click(
      within(second!).getByRole("button", { name: t("unitBlock.railFull", { territory: "Can't join: Madrid" }) })
    );
    expect(screen.getByRole("tooltip")).toHaveTextContent(t("unitBlock.railFull", { territory: "Madrid" }));
    expect(within(second!).getByRole("button", { name: /Can't join/u })).toHaveAttribute(
      "aria-describedby",
      screen.getByRole("tooltip").id
    );
    expect(
      within(second!)
        .getByRole("button", { name: /Can't join/u })
        .querySelector("[data-icon='block-rail']")
    ).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(onTick).not.toHaveBeenCalled();
  });

  it("shows the reason as a row of the unit's table, and no row for a unit that can join", () => {
    const { session, store } = planning();
    const props = { scenario, session, unitId: unit("rep-madrid-security") };
    const { container } = render(
      <Provider store={store}>
        <UnitDetails block={{ kind: "rail", text: "Madrid is out of train capacity" }} {...props} />
      </Provider>
    );
    const row = container.querySelector("tr[data-stat='blocked']");
    expect(row).toHaveTextContent(t("unitBlock.rowTitle"));
    expect(row).toHaveTextContent(t("unitBlock.railFull", { territory: "Madrid" }));
    expect(within(row as HTMLElement).getByRole("rowheader")).toBeVisible();
    cleanup();
    const plain = render(
      <Provider store={store}>
        <UnitDetails {...props} />
      </Provider>
    );
    expect(plain.container.querySelector("tr[data-stat='blocked']")).toBeNull();
  });

  it("lists a place's trains-full units greyed in its Invade rows, and a place that sends none still has its section", () => {
    const { session, store } = planning();
    const forces = placeForces(scenario, session, valencia);
    const [leftBehind] = [...forceBlocks(scenario, session, valencia).keys()].filter(
      (id) => session.game.state.units[id]?.territoryId === madrid
    );
    expect(forces.find((force) => force.from === madrid)?.unitIds).not.toContain(leftBehind);
    render(
      <Provider store={store}>
        <ForceFolds forces={forces} picked={new Set()} scenario={scenario} session={session} target={valencia} />
      </Provider>
    );
    const section = screen.getAllByRole("list", { name: "From Madrid" })[0] as HTMLElement;
    const left = within(section).getByRole("checkbox", { name: unitName(scenario, leftBehind as UnitId) });
    expect(left).toBeDisabled();
    expect(
      within(section).getAllByRole("button", { name: t("unitBlock.railFull", { territory: "Can't join: Madrid" }) })
    ).not.toHaveLength(0);
    expect(
      within(section)
        .getAllByRole("checkbox")
        .filter((box) => !(box as HTMLInputElement).disabled)
    ).toHaveLength(forces.find((force) => force.from === madrid)?.unitIds.length ?? 0);
    // The unit's info pane says it too, in its table; a unit that can join has no such row.
    fireEvent.click(
      within(section).getByRole("button", { name: `Details of ${unitName(scenario, leftBehind as UnitId)}` })
    );
    expect(section.querySelectorAll("tr[data-stat='blocked']")).toHaveLength(1);
    fireEvent.click(within(section).getAllByRole("button", { name: /^Details of / })[0] as HTMLElement);
    expect(section.querySelectorAll("tr[data-stat='blocked']").length).toBeLessThanOrEqual(1);
    // Without a target, only the forces are listed, as before.
    cleanup();
    render(
      <Provider store={store}>
        <ForceFolds forces={forces} picked={new Set()} scenario={scenario} session={session} />
      </Provider>
    );
    expect(screen.queryByRole("button", { name: /^Can't join/u })).toBeNull();
  });

  it("shows a place that can send no unit at all, only because the trains are full, as a section of greyed units", () => {
    const { session, store } = planning();
    render(
      <Provider store={store}>
        <ForceFolds forces={[]} picked={new Set()} scenario={scenario} session={session} target={valencia} />
      </Provider>
    );
    const section = screen.getAllByRole("list", { name: "From Madrid" })[0] as HTMLElement;
    expect(within(section).queryByRole("button", { name: /^Add Madrid/u })).toBeNull();
    expect(
      within(section)
        .getAllByRole("checkbox")
        .every((box) => (box as HTMLInputElement).disabled)
    ).toBe(true);
  });
});
