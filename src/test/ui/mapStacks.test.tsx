// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, Scenario, UnitId } from "../../main/engine/types";
import { openStacks, unitAt } from "../../main/map/stacks";
import { UnitStackLayer } from "../../main/map/UnitStackLayer";
import { cardWords } from "../../main/presentation/card/unitCard";
import { type MapView, staticMapView } from "../../main/map/view";
import { mapWords } from "../../main/screens/MapScreenFrame";
import { turnCard } from "../../main/screens/shell/TopCards";
import { turnChipLabel } from "../../main/presentation/screens/shell/turnChip";
import { faction, spain, territory, tiny, unit } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/calendar";
import "../../main/i18n/en/shell";

afterEach(cleanup);

const republic = faction("republic");
const unitsIn = (game: GameState, place: string): readonly UnitId[] =>
  Object.values(game.units)
    .filter((each) => each.territoryId === territory(place))
    .map((each) => each.id);

describe("the stacks the map opens", () => {
  const scenario = spain();
  const game = initialGameState(scenario);

  it("opens nothing with no place chosen and nothing selected", () => {
    expect(openStacks(scenario, game, staticMapView, republic)).toEqual([]);
  });

  it("opens the chosen place, the viewer's side first, glowing the selected units, ticking only the viewer's own", () => {
    const own = unitsIn(game, "madrid");
    const view: MapView = {
      ...staticMapView,
      onToggleUnit: () => undefined,
      selectedTerritoryId: territory("madrid"),
      selectedUnitIds: new Set(own.slice(0, 1))
    };
    const [madrid, ...others] = openStacks(scenario, game, view, republic);
    expect(others).toEqual([]);
    expect(madrid?.territoryId).toBe("madrid");
    expect(madrid?.sides[0]?.factionId).toBe(republic);
    const units = madrid?.sides.flatMap((side) => side.units) ?? [];
    expect(units.map((each) => each.unitId)).toEqual(own);
    expect(units.filter((each) => each.selected).map((each) => each.unitId)).toEqual(own.slice(0, 1));
    expect(units.every((each) => each.toggleable && each.symbol !== undefined)).toBe(true);
    // Without a way to tick units, the screen's units are pictures.
    const pictures = openStacks(
      scenario,
      game,
      { ...staticMapView, selectedTerritoryId: territory("madrid"), selectedUnitIds: view.selectedUnitIds },
      republic
    );
    expect(pictures[0]?.sides[0]?.units.some((each) => each.toggleable)).toBe(false);
  });

  it("opens every place holding a selected unit (an Invade's forces), in territory order, and skips unknown units", () => {
    const enemy = unitsIn(game, "castilla-y-leon");
    const view: MapView = {
      ...staticMapView,
      selectedTerritoryId: territory("madrid"),
      selectedUnitIds: new Set([...enemy.slice(0, 1), "nobody" as UnitId])
    };
    const stacks = openStacks(scenario, game, view, republic);
    expect(stacks.map((stack) => stack.territoryId).sort()).toEqual(["castilla-y-leon", "madrid"]);
    const leon = stacks.find((stack) => stack.territoryId === "castilla-y-leon");
    expect(leon?.sides.flatMap((side) => side.units).every((each) => !each.toggleable)).toBe(true);
  });

  it("opens no stack for a place without units, and shows a unit of no known type as a bare frame", () => {
    const empty = scenario.territories.find((each) => unitsIn(game, each.id).length === 0)!;
    expect(openStacks(scenario, game, { ...staticMapView, focusedTerritoryId: empty.id }, republic)).toEqual([]);
    const stranger = { ...game.units[unit("rep-madrid-security")]!, id: "stranger" as UnitId };
    const withStranger: GameState = { ...game, units: { ...game.units, ["stranger" as UnitId]: stranger } };
    const [madrid] = openStacks(
      scenario,
      withStranger,
      { ...staticMapView, focusedTerritoryId: territory("madrid") },
      undefined
    );
    const last = madrid?.sides.flatMap((side) => side.units).find((each) => each.unitId === "stranger");
    expect(last?.symbol).toBeUndefined();
    const columns = new Map([
      [
        madrid!.territoryId,
        { box: { height: 200, width: 104, x: 4, y: 8 }, leader: { from: { x: 0, y: 0 }, to: { x: 4, y: 8 } } }
      ]
    ]);
    render(
      <UnitStackLayer
        card={() => undefined}
        columns={columns}
        describe={() => "Units in Madrid"}
        hint="Drag"
        name={(id) => id}
        stacks={[madrid!]}
      />
    );
    // A unit of no known type has no card: its button is there, empty.
    expect(document.querySelector('[aria-label="stranger"]')).toBeEmptyDOMElement();
  });

  it("names a unit's card by what its card prints first, then its full name (WCAG 2.5.3)", () => {
    const [madrid] = openStacks(
      scenario,
      game,
      { ...staticMapView, focusedTerritoryId: territory("madrid") },
      republic
    );
    const columns = new Map([
      [
        madrid!.territoryId,
        { box: { height: 200, width: 104, x: 4, y: 8 }, leader: { from: { x: 0, y: 0 }, to: { x: 4, y: 8 } } }
      ]
    ]);
    const view = (unitId: UnitId) => ({
      color: "hsla(0, 0%, 0%, 1)",
      demoralized: false,
      full: "4-6",
      name: "Long",
      share: 0.5,
      shortName: "Short",
      unitId,
      values: "3-4"
    });
    render(
      <UnitStackLayer
        card={view}
        columns={columns}
        describe={() => "Units in Madrid"}
        hint="Drag"
        name={() => "Long Name"}
        stacks={[madrid!]}
      />
    );
    expect(screen.getAllByRole("img", { name: "Short 3-4 4-6, Long Name" }).length).toBeGreaterThan(0); // wording-ok: text written in the test, not catalog wording
    expect(
      cardWords({
        color: "hsla(0, 0%, 0%, 1)",
        demoralized: false,
        name: "Long",
        share: 1,
        shortName: "Short",
        unitId: unit("x"),
        values: "3-4"
      })
    ).toBe("Short 3-4");
  });

  it("reads which unit a tap means, only for a unit in play", () => {
    const host = document.createElement("div");
    host.innerHTML =
      '<button data-unit-id="rep-madrid-security"><span class="inner"></span></button><button data-unit-id="ghost"></button><span class="plain"></span>';
    expect(unitAt(host.querySelector(".inner")!, game)).toBe("rep-madrid-security");
    expect(unitAt(host.querySelector('[data-unit-id="ghost"]')!, game)).toBeUndefined();
    expect(unitAt(host.querySelector(".plain")!, game)).toBeUndefined();
  });

  it("draws nothing with no stack open, and words a stack and its units for the screen", () => {
    const { container } = render(
      <UnitStackLayer
        card={() => undefined}
        columns={new Map()}
        describe={() => ""}
        hint=""
        name={() => ""}
        stacks={[]}
      />
    );
    expect(container).toBeEmptyDOMElement();
    const words = mapWords(scenario);
    expect(words.stack(territory("madrid"))).toBe(t("shell.map.stack", { place: "Madrid" }));
    expect(words.unit(unit("rep-madrid-security"))).toBe(scenario.index.units.get(unit("rep-madrid-security"))?.name);
  });
});

describe("the turn chip's words", () => {
  it("reads the turn and its date, or the snapshot on turn 1 without a calendar", () => {
    expect(turnChipLabel(spain(), 1)).toBe("1 · Late July 1936");
    expect(turnChipLabel(spain(), 2)).toBe("2 · Early August 1936");
    const plain: Scenario = { ...tiny(), calendar: undefined } as unknown as Scenario;
    expect(turnChipLabel(plain, 1)).toBe(`1 · ${plain.snapshotLabel}`);
    expect(turnChipLabel(plain, 3)).toBe("3");
  });
});

describe("the turn chip's card on a shared report", () => {
  it("shows the casualties and no goal when no side is at the screen", () => {
    const scenario = spain();
    const card = turnCard({ scenario, state: initialGameState(scenario), viewer: undefined });
    expect(card.title).toBe(
      `${t("calendar.turn", { turn: 1 })} · ${t("calendar.late", { month: t("calendar.month.7"), year: "1936" })}`
    );
    const { container } = render(<>{card.body}</>);
    expect(container.querySelector(".turn-casualties")).not.toBeNull();
    expect(container.querySelector(".turn-goal")).toBeNull();
  });
});
