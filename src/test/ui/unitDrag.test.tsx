// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { UnitCard } from "../../main/components/UnitCard";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, TerritoryId, UnitId } from "../../main/engine/types";
import { RegistryContext } from "../../main/hooks";
import { calloutBox, placeMarkers } from "../../main/map/callouts";
import { intersects } from "../../main/map/placement";
import type { LandGrid } from "../../main/map/shapes";
import { columnSize, type OpenStack, stackColumns, unitCardMetrics } from "../../main/map/stacks";
import {
  cancelDrag,
  currentDrag,
  dragging,
  holdDelay,
  placeAt,
  pressUnits,
  setDropHandler
} from "../../main/map/unitDrag";
import {
  markerDragUnits,
  stackCardOf,
  strengthShare,
  unitCardView,
  valuesLabel
} from "../../main/presentation/card/unitCard";
import { resultText, verdictText } from "../../main/screens/DragLayer";
import { t } from "../../main/i18n";
import { chooseProposalTarget, undoDrop } from "../../main/state/gameActions";
import { canUndoDrop, undoDropPlan } from "../../main/state/planning/dropUndo";
import { type PlanningSession, unitKey } from "../../main/state/planning";
import { dropUnits, dropVerdict, toFlip } from "../../main/state/planning/dragOrder";
import type { Session } from "../../main/state/session";
import { draftOf, type DraftShape } from "../support/drafts";
import { faction, move, spain, spainId, territory, testGame, testRegistry, testStore, unit } from "../support/support";
import "../../main/i18n/en/card";
import "../../main/i18n/en/drag";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

/** jsdom lays nothing out: what is under a screen point is the test's to say. */
function pointAt(find: (x: number, y: number) => Element | null): void {
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: find });
}

afterEach(() => {
  delete (document as { elementFromPoint?: unknown }).elementFromPoint;
  cancelDrag();
  cleanup();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const scenario = spain();
const start = initialGameState(scenario);
const republic = faction("republic");
const madrid = territory("madrid");
const own = (place: TerritoryId, game: GameState = start): readonly UnitId[] =>
  Object.values(game.units)
    .filter((each) => each.territoryId === place && each.factionId === republic)
    .map((each) => each.id);

function planning(state: GameState = start, shape: DraftShape = {}): PlanningSession {
  return {
    draft: draftOf({ selectedUnitIds: [], ...shape }),
    factionId: republic,
    game: {
      assignments: { [faction("north")]: "computer", [republic]: "local-human", [faction("south")]: "computer" },
      history: [],
      ready: [],
      scenarioId: spainId,
      gameId: testGame,
      state: { ...state, turnNumber: 2 }
    },
    phase: "planning"
  };
}

/** The first place, in territory order, where dropping Madrid's units does this. */
function placeWhere(test: (verdict: ReturnType<typeof dropVerdict>) => boolean): TerritoryId {
  const session = planning();
  const found = scenario.territories.find((each) => test(dropVerdict(scenario, session, own(madrid), each.id)));
  if (found === undefined) throw new Error("no such place");
  return found.id;
}

/** A pointer event as jsdom can carry one (it has no PointerEvent). */
function pointer(
  type: string,
  target: EventTarget,
  {
    id = 1,
    kind = "mouse",
    x,
    y
  }: { readonly id?: number; readonly kind?: string; readonly x: number; readonly y: number }
): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(event, "pointerId", { value: id });
  Object.defineProperty(event, "pointerType", { value: kind });
  act(() => {
    target.dispatchEvent(event);
  });
}

describe("Revision 3: the small unit card (item 21)", () => {
  it("prints the short name, attack-defence, the strength bar, and glows when ticked", () => {
    const first = start.units[own(madrid)[0]!]!;
    const view = unitCardView(scenario, start, first);
    expect(view.values).toMatch(/^\d+-\d+$/u);
    expect(view.shortName.length).toBeGreaterThan(0);
    expect(view.full).toBeUndefined();
    const { container, rerender } = render(<UnitCard ticked view={view} />);
    const card = container.querySelector<HTMLElement>(".unit-card")!;
    expect(card).toHaveAttribute("data-ticked", "true");
    expect(card).toHaveAttribute("aria-hidden", "true");
    expect(card.querySelector(".unit-card-current")).toHaveTextContent(view.values);
    expect(card.querySelector(".unit-card-name")).toHaveTextContent(view.shortName);
    expect(card.style.getPropertyValue("--strength-share")).toBe(view.share.toFixed(3));
    expect(card.querySelector(".nato-marker")).not.toBeNull();
    expect(card.querySelector(".unit-card-full")).toBeNull();
    expect(card.querySelector(".unit-card-demoralized")).toBeNull();
    rerender(<UnitCard view={{ ...view, demoralized: true, full: "8-11", share: 0.5, values: "4-6" }} />);
    expect(card).toHaveAttribute("data-ticked", "false");
    expect(card).toHaveAttribute("data-reduced", "true");
    expect(card).toHaveAttribute("data-demoralized", "true");
    expect(card.querySelector(".unit-card-full")).toHaveTextContent("8-11");
    expect(card.querySelector(".unit-card-demoralized svg")).not.toBeNull();
    // Its words read apart, as the button holding it is named (WCAG 2.5.3, label in name).
    expect(card.textContent.trim()).toBe(`${view.shortName} 4-6 8-11`);
  });

  it("takes the scenario's designation when it gives one, and shows a weakened unit's full values", () => {
    const first = start.units[own(madrid)[0]!]!;
    const named = {
      ...scenario,
      index: {
        ...scenario.index,
        units: new Map(
          [...scenario.index.units].map(([id, entry]) => [
            id,
            id === first.id ? { ...entry, designation: "1st" } : entry
          ])
        )
      }
    };
    expect(unitCardView(named, start, first).shortName).toBe("1st");
    const weak = unitCardView(scenario, start, {
      ...first,
      morale: { ...first.morale, demoralized: true },
      strength: 1
    });
    expect(weak.demoralized).toBe(true);
    expect(weak.share).toBeLessThan(1);
    expect(valuesLabel(8, 11)).toBe("8-11");
    expect([strengthShare(5, 10), strengthShare(20, 10), strengthShare(-1, 10), strengthShare(5, 0)]).toEqual([
      0.5, 1, 0, 0
    ]);
    expect(stackCardOf(scenario, start, "nobody" as UnitId)).toBeUndefined();
    expect(stackCardOf(scenario, start, first.id)?.unitId).toBe(first.id);
    expect(markerDragUnits(scenario, start, republic, madrid)).toEqual(own(madrid));
  });
});

describe("Revision 3: an opened stack's column beside its place (item 21)", () => {
  const sea: LandGrid = {
    bounds: { height: 1000, width: 1000, x: 0, y: 0 },
    cell: 1000,
    cells: new Uint8Array(1),
    columns: 1,
    rows: 1
  };
  const stack = (id: string, count: number): OpenStack => ({
    sides: [
      {
        color: "red",
        factionId: republic,
        units: Array.from({ length: count }, (_, index) => ({
          selected: false,
          symbol: undefined,
          toggleable: true,
          unitId: `${id}-${String(index)}` as UnitId
        }))
      }
    ],
    territoryId: territory(id)
  });

  it("is one card wide and as tall as its cards", () => {
    expect(columnSize(1)).toEqual({
      height: unitCardMetrics.height + 2 * unitCardMetrics.padding,
      width: unitCardMetrics.width + 2 * unitCardMetrics.padding
    });
    expect(columnSize(3).height).toBe(
      3 * unitCardMetrics.height + 2 * unitCardMetrics.gap + 2 * unitCardMetrics.padding
    );
  });

  it("sits clear of the markers and of the other columns, joined to its place by a leader line", () => {
    const spot = { x: 500, y: 500 };
    const marker = { height: 20, width: 60, x: 470, y: 490 };
    const columns = stackColumns([stack("madrid", 4), stack("aragon", 2)], () => spot, 1, {
      avoid: [marker],
      gap: 6,
      land: sea
    });
    const first = columns.get(territory("madrid"))!;
    const second = columns.get(territory("aragon"))!;
    expect(first.box.height).toBe(columnSize(4).height);
    expect(intersects(first.box, marker)).toBe(false);
    expect(intersects(second.box, marker)).toBe(false);
    expect(intersects(first.box, second.box)).toBe(false);
    expect(first.leader.from).toEqual(spot);
    // The line ends on the column's edge, at its nearest point to the place.
    const { to } = first.leader;
    expect(
      to.x >= first.box.x &&
        to.x <= first.box.x + first.box.width &&
        to.y >= first.box.y &&
        to.y <= first.box.y + first.box.height
    ).toBe(true);
    // Columns scale with the zoom: at twice the pixels a map unit, half the map units.
    expect(
      stackColumns([stack("madrid", 4)], () => spot, 2, {
        avoid: [],
        focus: { height: 1000, width: 1000, x: 0, y: 0 },
        gap: 6,
        land: sea
      }).get(territory("madrid"))!.box.width
    ).toBe(columnSize(4).width / 2);
  });

  it("is drawn even where every spot is taken, on the one that covers least", () => {
    const everything = { height: 10_000, width: 10_000, x: -5000, y: -5000 };
    expect(
      calloutBox({ x: 0, y: 0 }, { height: 10, width: 10 }, [everything], { gap: 1, land: sea, rings: 2 })
    ).toBeUndefined();
    expect(
      calloutBox({ x: 0, y: 0 }, { height: 10, width: 10 }, [everything], {
        crowded: true,
        gap: 1,
        land: sea,
        rings: 2
      })
    ).toBeDefined();
  });
});

describe("Revision 3: what a drop does (item 1)", () => {
  const session = planning();
  const units = own(madrid);

  it("attacks an enemy place in reach, with the odds, and moves into one of the side's own", () => {
    const attack = placeWhere((verdict) => verdict.kind === "order" && verdict.relation === "attack");
    const verdict = dropVerdict(scenario, session, units, attack);
    expect(verdict.kind).toBe("order");
    if (verdict.kind !== "order") return;
    expect(verdict.groups).toHaveLength(1);
    expect(verdict.groups[0]?.from).toBe(madrid);
    expect(verdict.odds?.text).toMatch(/%|Unopposed/u);
    expect(verdictText(scenario, verdict, t)).toMatch(/^Attack .+ · /u);
    const friendly = placeWhere((each) => each.kind === "order" && each.relation === "reinforce");
    const moved = dropVerdict(scenario, session, units.slice(0, 1), friendly);
    expect(moved.kind === "order" && moved.groups[0]?.unitIds).toEqual(units.slice(0, 1));
    expect(moved.kind === "order" ? verdictText(scenario, moved, t) : "").toMatch(/^Move to /u);
  });

  it("says why not, or that a place is out of reach; and does nothing on the units' own place", () => {
    const far = placeWhere((verdict) => verdict.kind === "refused" && verdict.reason === undefined);
    const refused = dropVerdict(scenario, session, units, far);
    expect(refused.kind === "refused" ? verdictText(scenario, refused, t) : "").toMatch(/ is out of reach$/u);
    expect(verdictText(scenario, { kind: "refused", reason: "Not now.", target: far }, t)).toBe("Not now.");
    expect(dropVerdict(scenario, session, units, madrid)).toEqual({ kind: "none" });
    expect(dropVerdict(scenario, session, [], far)).toEqual({ kind: "none" });
    // Another side's units are never dragged.
    const theirs = Object.values(start.units).find((each) => each.factionId !== republic)!;
    expect(dropVerdict(scenario, session, [theirs.id], far)).toEqual({ kind: "none" });
  });

  it("sends units from several places at once, each from where it stands", () => {
    const attack = placeWhere((verdict) => verdict.kind === "order" && verdict.relation === "attack");
    const others = scenario.territories
      .map((each) => each.id)
      .filter((id) => id !== madrid && id !== attack && own(id).length > 0);
    const second = others.find((id) => dropVerdict(scenario, session, [...units, ...own(id)], attack).kind === "order");
    expect(second).toBeDefined();
    const verdict = dropVerdict(scenario, session, [...units, ...own(second!)], attack);
    expect(verdict.kind === "order" ? new Set(verdict.groups.map((group) => group.from)) : undefined).toEqual(
      new Set([madrid, second])
    );
  });

  it("ticks exactly the units dragged", () => {
    const opened: PlanningSession = {
      ...session,
      draft: { ...session.draft, cursor: { subject: { kind: "place", territoryId: madrid } } }
    };
    // Nothing is ticked on opening, so only the dragged unit flips; ticked, the others flip off.
    expect(toFlip(scenario, opened, units.slice(0, 1))).toEqual(units.slice(0, 1));
    const all: PlanningSession = {
      ...opened,
      draft: { ...opened.draft, cursor: { ...opened.draft.cursor, chosenUnitIds: units } }
    };
    expect(new Set(toFlip(scenario, all, units.slice(0, 1)))).toEqual(new Set(units.slice(1)));
  });
});

describe("Revision 3: the drop gives the order at once, with Undo (item 1, item 13)", () => {
  const attack = (): TerritoryId => placeWhere((verdict) => verdict.kind === "order" && verdict.relation === "attack");
  const entries = (store: ReturnType<typeof testStore>) =>
    (store.getState().game.session as PlanningSession).draft.plan.entries;

  it("dispatches the steps a player takes, gives the order, and Undo takes it back", () => {
    const store = testStore({ game: { session: planning() } });
    const target = attack();
    const units = own(madrid);
    const result = store.dispatch(dropUnits(units, target));
    expect(result.kind).toBe("given");
    if (result.kind !== "given") return;
    expect(result.count).toBe(units.length);
    expect(result.undo.before).toEqual([]);
    expect(result.undo.given.map((entry) => entry.key)).toEqual(units.map(unitKey));
    expect(entries(store).filter((entry) => entry.order.kind === "move" && entry.order.to === target)).toHaveLength(
      units.length
    );
    // No proposal is left open.
    expect((store.getState().game.session as PlanningSession).draft.cursor.proposal).toBeUndefined();
    expect(canUndoDrop((store.getState().game.session as PlanningSession).draft.plan, result.undo)).toBe(true);
    store.dispatch(undoDrop(result.undo));
    expect(entries(store)).toEqual([]);
    // Undone once, it is gone: a second Undo changes nothing.
    expect(canUndoDrop((store.getState().game.session as PlanningSession).draft.plan, result.undo)).toBe(false);
    // Refused, or nothing to do, gives nothing.
    const far = placeWhere((verdict) => verdict.kind === "refused");
    expect(store.dispatch(dropUnits(units, far)).kind).toBe("refused");
    expect(store.dispatch(dropUnits(units, madrid)).kind).toBe("none");
    expect(entries(store)).toEqual([]);
  });

  it("Undo brings back an earlier order, keeps one that was the same, and never wipes orders given since", () => {
    const target = attack();
    const friendly = placeWhere((verdict) => verdict.kind === "order" && verdict.relation === "reinforce");
    const [first, second, ...rest] = own(madrid);
    const earlier = move("republic", first!, "madrid", friendly);
    const store = testStore({ game: { session: planning(start, { orders: [earlier] }) } });
    const result = store.dispatch(dropUnits([first!, second!, ...rest], target));
    if (result.kind !== "given") throw new Error("not given");
    expect(result.undo.before).toEqual([{ key: unitKey(first!), order: earlier }]);
    store.dispatch(undoDrop(result.undo));
    expect(entries(store)).toEqual([{ key: unitKey(first!), order: earlier }]);
    // Dropped again where it was already going: Undo leaves it going there.
    const again = store.dispatch(dropUnits([first!], friendly));
    if (again.kind !== "given") throw new Error("not given");
    store.dispatch(undoDrop(again.undo));
    expect(entries(store).map((entry) => entry.order)).toEqual([again.undo.before[0]!.order]);
    expect(again.undo.before.map((entry) => entry.key)).toEqual([unitKey(first!)]);
    // Ordered elsewhere since the drop: Undo is gone and the new order stays.
    const later = store.dispatch(dropUnits([second!], target));
    if (later.kind !== "given") throw new Error("not given");
    store.dispatch(dropUnits([second!], friendly));
    const now = entries(store);
    expect(canUndoDrop((store.getState().game.session as PlanningSession).draft.plan, later.undo)).toBe(false);
    store.dispatch(undoDrop(later.undo));
    expect(entries(store)).toEqual(now);
    expect(undoDropPlan({ entries: [] }, { before: [], given: [] })).toEqual({ entries: [] });
  });

  it("gives a drop from several places whole or not at all, and says so", () => {
    const target = attack();
    const others = scenario.territories
      .map((each) => each.id)
      .filter((id) => id !== madrid && id !== target && own(id).length > 0);
    const second = others.find((id) => {
      const verdict = dropVerdict(scenario, planning(), [...own(madrid), ...own(id)], target);
      return verdict.kind === "order" && verdict.groups.length === 2;
    })!;
    const store = testStore({ game: { session: planning() } });
    const before = (store.getState().game.session as PlanningSession).draft;
    // The second place's order fails to go through: as if its target were refused there (a tap gives the order).
    let picks = 0;
    const dispatch = (action: Parameters<typeof store.dispatch>[0]) =>
      chooseProposalTarget.match(action) && (picks += 1) === 2 ? undefined : store.dispatch(action);
    const result = dropUnits([...own(madrid), ...own(second)], target)(dispatch, store.getState, {
      registry: testRegistry()
    });
    expect(result).toEqual({ kind: "refused", rolledBack: { ordered: 1, places: 2 } });
    const after = (store.getState().game.session as PlanningSession).draft;
    expect(after.plan).toEqual(before.plan);
    expect(after.cursor).toEqual(before.cursor);
    expect(resultText(scenario, result as Extract<typeof result, { kind: "refused" }>, target, t)).toMatch(
      /^Nothing ordered to .+: only 1 of 2 places could send their units, so none went\.$/u
    );
    expect(
      resultText(scenario, { kind: "refused", reason: "Too far.", rolledBack: { ordered: 0, places: 1 } }, target, t)
    ).toMatch(/^Nothing ordered to .+\. Too far\.$/u);
    expect(resultText(scenario, { kind: "refused" }, target, t)).toMatch(/ is out of reach$/u);
    expect(resultText(scenario, { count: 2, kind: "given", undo: { before: [], given: [] } }, target, t)).toMatch(
      /^2 units ordered to /u
    );
  });

  it("does nothing outside planning", () => {
    const store = testStore();
    const idle: Session = store.getState().game.session;
    expect(idle.phase).not.toBe("planning");
    expect(store.dispatch(dropUnits([unit("rep-madrid-security")], madrid)).kind).toBe("none");
  });
});

describe("Revision 3: the drag itself (item 1)", () => {
  it("starts only past the threshold, finds the place under the pointer, drops there, and swallows the click", () => {
    const dropped = vi.fn();
    const stop = setDropHandler(dropped);
    document.body.innerHTML =
      '<div class="map-surface"><div data-territory-id="toledo"><span id="in"></span></div></div><button id="card"></button>';
    const inside = document.getElementById("in")!;
    const card = document.getElementById("card")!;
    expect(placeAt(200, 0)).toBeUndefined();
    pointAt((x) => (x > 100 ? inside : card));
    expect(placeAt(200, 0)).toBe("toledo");
    expect(placeAt(0, 0)).toBeUndefined();
    pressUnits({ button: 0, clientX: 0, clientY: 0, pointerId: 1, pointerType: "mouse" }, () => [unit("a")]);
    pointer("pointermove", card, { x: 2, y: 2 });
    expect(dragging()).toBe(false);
    pointer("pointermove", card, { x: 200, y: 2 });
    expect(currentDrag()).toEqual({ over: "toledo", unitIds: [unit("a")], x: 200, y: 2 });
    pointer("pointerup", inside, { x: 200, y: 2 });
    expect(dropped).toHaveBeenCalledWith([unit("a")], "toledo");
    expect(dragging()).toBe(false);
    const clicked = vi.fn();
    card.addEventListener("click", clicked);
    act(() => {
      card.click();
    });
    expect(clicked).not.toHaveBeenCalled();
    // Let go off the map, or after leaving the place: no drop, even though a place was labelled.
    pressUnits({ button: 0, clientX: 0, clientY: 0, pointerId: 1, pointerType: "mouse" }, () => [unit("a")]);
    pointer("pointermove", card, { x: 200, y: 2 });
    expect(currentDrag()?.over).toBe("toledo");
    pointer("pointerup", card, { x: 20, y: 2 });
    pressUnits({ button: 0, clientX: 0, clientY: 0, pointerId: 1, pointerType: "mouse" }, () => [unit("a")]);
    pointer("pointermove", card, { x: 200, y: 2 });
    pointer("pointermove", card, { x: 20, y: 2 });
    expect(currentDrag()?.over).toBeUndefined();
    pointer("pointerup", inside, { x: 20, y: 2 });
    expect(dropped).toHaveBeenCalledTimes(1);
    // Where the page cannot say what is under the pointer, the place last labelled takes it.
    pressUnits({ button: 0, clientX: 0, clientY: 0, pointerId: 1, pointerType: "mouse" }, () => [unit("a")]);
    pointer("pointermove", card, { x: 200, y: 2 });
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    pointer("pointerup", card, { x: 200, y: 2 });
    expect(dropped).toHaveBeenCalledTimes(2);
    stop();
    // With no screen to drop on, a press never drags.
    pressUnits({ button: 0, clientX: 0, clientY: 0, pointerId: 1, pointerType: "mouse" }, () => [unit("a")]);
    pointer("pointermove", card, { x: 200, y: 2 });
    expect(dragging()).toBe(false);
  });

  it("is cancelled by Escape, by a second finger and by the browser; a finger in a list holds first", () => {
    vi.useFakeTimers();
    const dropped = vi.fn();
    const stop = setDropHandler(dropped);
    const press = (kind = "mouse", hold = false): void => {
      pressUnits({ button: 0, clientX: 0, clientY: 0, pointerId: 1, pointerType: kind }, () => [unit("a")], { hold });
    };
    press();
    pointer("pointermove", document.body, { x: 50, y: 0 });
    expect(dragging()).toBe(true);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(dragging()).toBe(false);
    pointer("pointermove", document.body, { x: 80, y: 0 });
    pointer("pointerup", document.body, { x: 80, y: 0 });
    expect(dropped).not.toHaveBeenCalled();
    press("touch");
    pointer("pointermove", document.body, { x: 50, y: 0 });
    pointer("pointerdown", document.body, { id: 2, x: 90, y: 0 });
    expect(dragging()).toBe(false);
    press();
    pointer("pointermove", document.body, { x: 50, y: 0 });
    pointer("pointercancel", document.body, { x: 50, y: 0 });
    expect(dragging()).toBe(false);
    // A finger that moves at once scrolls; one that holds still drags.
    press("touch", true);
    pointer("pointermove", document.body, { kind: "touch", x: 0, y: 50 });
    expect(dragging()).toBe(false);
    press("touch", true);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    pointer("pointermove", document.body, { kind: "touch", x: 0, y: 50 });
    expect(dragging()).toBe(true);
    const scroll = new Event("touchmove", { cancelable: true });
    window.dispatchEvent(scroll);
    expect(scroll.defaultPrevented).toBe(true);
    // Nothing to drag drags nothing; a right press is not a drag.
    pressUnits({ button: 0, clientX: 0, clientY: 0, pointerId: 1, pointerType: "mouse" }, () => []);
    pointer("pointermove", document.body, { x: 50, y: 0 });
    expect(dragging()).toBe(false);
    pressUnits({ button: 2, clientX: 0, clientY: 0, pointerId: 1, pointerType: "mouse" }, () => [unit("a")]);
    pointer("pointermove", document.body, { x: 50, y: 0 });
    expect(dragging()).toBe(false);
    stop();
    vi.useRealTimers();
  });
});

describe("Revision 3: dragging a unit from the card onto a place (item 1)", () => {
  function renderOrders() {
    const store = testStore({ game: { session: planning() } });
    const user = userEvent.setup();
    render(
      <Provider store={store}>
        <RegistryContext value={testRegistry()}>
          <MemoryRouter initialEntries={["/orders"]}>
            <App />
          </MemoryRouter>
        </RegistryContext>
      </Provider>
    );
    return { store, user };
  }

  it("orders the unit there at once, says so with Undo, and a tap still ticks", async () => {
    const { store, user } = renderOrders();
    await screen.findByRole("application", { name: /map/u });
    await user.click(document.querySelector<HTMLElement>('.map-region[data-territory-id="madrid"]')!);
    const card = screen.getByRole("complementary", { name: "Madrid" });
    const list = within(card).getByRole("list", { name: t("card.groupNone") });
    const ticks = within(list).getAllByRole("checkbox");
    // Nothing is ticked on opening; tick every unit by hand.
    for (const each of ticks) if (!(each as HTMLInputElement).checked) await user.click(each);
    // A tap still ticks.
    const before = (ticks[0] as HTMLInputElement).checked;
    await user.click(ticks[0]!);
    expect((ticks[0] as HTMLInputElement).checked).toBe(!before);
    expect(ticks[0]).toHaveAccessibleDescription(/^Drag onto a place/u);
    // The map's units carry their cards, in a column beside the place.
    const stack = screen.getByRole("group", { name: "Units in Madrid" });
    expect(stack.querySelectorAll(".unit-card").length).toBe(ticks.length);
    expect(document.querySelector(".unit-stack-leaders line")).not.toBeNull();

    const attack = placeWhere((verdict) => verdict.kind === "order" && verdict.relation === "attack");
    const region = document.querySelector<HTMLElement>(`.map-region[data-territory-id="${attack}"]`)!;
    pointAt((x) => (x > 100 ? region : card));
    // A ticked unit drags every ticked unit; the one just unticked goes alone.
    const rows = list.querySelectorAll<HTMLElement>(".unit-pick");
    pointer("pointerdown", rows[1]!, { x: 10, y: 10 });
    pointer("pointermove", rows[1]!, { x: 300, y: 10 });
    expect(document.querySelector(".drag-ghost")).toHaveTextContent(
      new RegExp(`^${String(ticks.length - 1)} units`, "u")
    );
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    pointer("pointerup", region, { x: 300, y: 10 });
    const row = rows[0]!;
    pointer("pointerdown", row, { x: 10, y: 10 });
    pointer("pointermove", row, { x: 300, y: 10 });
    const ghost = document.querySelector<HTMLElement>(".drag-ghost")!;
    expect(ghost).toHaveTextContent(/^1 unit · \d+-\d+Attack /u);
    expect(region).toHaveAttribute("data-drop", "order");
    pointer("pointerup", region, { x: 300, y: 10 });
    expect(document.querySelector(".drag-ghost")).toBeNull();
    expect(region).not.toHaveAttribute("data-drop");
    const status = document.querySelector<HTMLElement>(".drag-status")!;
    expect(status).toHaveTextContent(/^1 unit ordered to /u);
    // One status line for a drop, with one Undo: the card's own line stays quiet.
    expect(document.querySelector(".card-feedback")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Undo" })).toHaveLength(1);
    const moves = (): number =>
      (store.getState().game.session as PlanningSession).draft.plan.entries.filter(
        (entry) => entry.order.kind === "move"
      ).length;
    expect(moves()).toBe(1);
    await user.click(within(status).getByRole("button", { name: "Undo" }));
    expect(moves()).toBe(0);
    expect(status).toHaveTextContent(t("drag.undone"));
  });

  it("drops nothing when Escape is pressed mid-drag", async () => {
    const { store } = renderOrders();
    await screen.findByRole("application", { name: /map/u });
    const attack = placeWhere((verdict) => verdict.kind === "order" && verdict.relation === "attack");
    const region = document.querySelector<HTMLElement>(`.map-region[data-territory-id="${attack}"]`)!;
    pointAt(() => region);
    const marker = document.querySelector<HTMLElement>('.map-marker[data-territory-id="madrid"]')!;
    expect(marker).toHaveAttribute("data-draggable", "true");
    pointer("pointerdown", marker, { x: 10, y: 10 });
    pointer("pointermove", marker, { x: 300, y: 10 });
    expect(document.querySelector(".drag-ghost")).toHaveTextContent(
      new RegExp(`^${String(own(madrid).length)} units`, "u")
    );
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(document.querySelector(".drag-ghost")).toBeNull();
    pointer("pointerup", region, { x: 300, y: 10 });
    expect((store.getState().game.session as PlanningSession).draft.plan.entries).toEqual([]);
  });

  it("drags a marker's units on a touch held still, pans on a quick touch, and forgets a finger let go off the map", async () => {
    const { store } = renderOrders();
    await screen.findByRole("application", { name: /map/u });
    const surface = document.querySelector<HTMLElement>(".map-surface")!;
    const marker = document.querySelector<HTMLElement>('.map-marker[data-territory-id="madrid"]')!;
    const target = placeWhere((verdict) => verdict.kind === "order" && verdict.relation === "attack");
    const region = document.querySelector<HTMLElement>(`.map-region[data-territory-id="${target}"]`)!;
    const outside = document.createElement("div");
    document.body.append(outside);
    pointAt((x) => (x > 100 ? region : outside));
    // A quick touch drag that starts on the marker pans the map.
    const cameraX = surface.dataset["cameraX"];
    pointer("pointerdown", marker, { kind: "touch", x: 10, y: 10 });
    pointer("pointermove", marker, { kind: "touch", x: 60, y: 10 });
    expect(document.querySelector(".drag-ghost")).toBeNull();
    expect(surface.dataset["cameraX"]).not.toBe(cameraX);
    pointer("pointerup", marker, { kind: "touch", x: 60, y: 10 });
    // Held still first, the touch drags the place's units.
    const wait = vi.spyOn(window, "setTimeout").mockImplementation(((run: () => void, delay?: number) => {
      if (delay === holdDelay) run();
      return 0;
    }) as typeof window.setTimeout);
    pointer("pointerdown", marker, { kind: "touch", x: 10, y: 10 });
    wait.mockRestore();
    pointer("pointermove", marker, { kind: "touch", x: 300, y: 10 });
    expect(document.querySelector(".drag-ghost")).not.toBeNull();
    // Let go off the map: nothing is ordered, and the map forgets the finger.
    pointer("pointermove", outside, { kind: "touch", x: 20, y: 10 });
    pointer("pointerup", outside, { kind: "touch", x: 20, y: 10 });
    expect(document.querySelector(".drag-ghost")).toBeNull();
    expect((store.getState().game.session as PlanningSession).draft.plan.entries).toEqual([]);
    const zoom = surface.dataset["zoom"];
    pointer("pointerdown", surface, { id: 2, kind: "touch", x: 10, y: 10 });
    pointer("pointermove", surface, { id: 2, kind: "touch", x: 80, y: 60 });
    pointer("pointerup", surface, { id: 2, kind: "touch", x: 80, y: 60 });
    // One finger pans; a stale first finger would have made it a pinch.
    expect(surface.dataset["zoom"]).toBe(zoom);
  });
});

describe("Revision 3: markers are placed as before the callout search was shared", () => {
  const land: LandGrid = {
    bounds: { height: 100, width: 100, x: 0, y: 0 },
    cell: 25,
    cells: Uint8Array.from([1, 1, 0, 0, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0]),
    columns: 4,
    rows: 4
  };
  const request = (id: string, x: number, y: number, room: number) => ({
    size: { height: 20, width: 48 },
    spot: { point: { x, y }, room },
    territoryId: territory(id)
  });
  const requests = [
    request("a", 30, 30, 20),
    request("b", 40, 35, 1),
    request("c", 45, 40, 0),
    request("d", 20, 60, 2),
    request("e", 50, 50, 0),
    request("f", 35, 38, 0)
  ];
  const options = (rings: number) => ({
    aspect: 2.4,
    focus: { height: 80, width: 80, x: 0, y: 0 },
    gap: 4,
    land,
    rings
  });
  const corners = (layout: ReturnType<typeof placeMarkers>) =>
    layout.placements.map((each) => [
      each.territoryId,
      Number(each.box.x.toFixed(3)),
      Number(each.box.y.toFixed(3)),
      each.inside
    ]);

  it("keeps every marker where the old search put it", () => {
    // Recorded from the search before it was shared with the stack columns.
    expect(corners(placeMarkers(requests, 1, options(3)))).toEqual([
      ["a", 6, 20, true],
      ["b", 35.9, -10.107, false],
      ["c", 21, 44, false],
      ["d", -32, 50, false],
      ["e", 78, 40, false],
      ["f", 40.084, 85.281, false]
    ]);
    expect(corners(placeMarkers(requests, 2.5, options(3)))).toEqual([
      ["a", 20.4, 26, true],
      ["b", 41.6, 31, false],
      ["c", 39.686, 41.174, false],
      ["d", 2.48, 59.96, false],
      ["e", 44.686, 51.174, false],
      ["f", 17.48, 37.96, false]
    ]);
    const crowded = placeMarkers(requests, 0.5, options(1));
    expect(corners(crowded)).toEqual([
      ["a", -18, 10, true],
      ["d", 11.598, 59.799, false]
    ]);
    expect(crowded.hidden).toEqual(["b", "c", "e", "f"]);
    expect(crowded.placements[1]?.leader).toEqual({ from: { x: 20, y: 60 }, to: { x: 20, y: 60 } });
  });
});
