// @vitest-environment jsdom
// Patterns 1 to 3 on screen: the place card, the pick lists and the forecast, Invade, Recruit,
// Build, the air missions and Sack, and the Orders list that ends the turn. The steps here
// are the ones the e2e specs use.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, ScenarioId } from "../../main/engine/types";
import { RegistryContext } from "../../main/hooks";
import type { ScenarioRegistry } from "../../main/scenarios/registry";
import { moveOrdersAlong } from "../../main/engine/actions";
import { ForceFolds, TargetList } from "../../main/screens/cards/ProposalCards";
import { targetRowsOf } from "../../main/screens/cards/proposalViews";
import { cancelDrag, dragging, pressUnits } from "../../main/map/unitDrag";
import { commandRefused, toggleUnitChoice } from "../../main/state/gameActions";
import { offerFor, type PlanningSession, propose, proposalTargets, withCursor } from "../../main/state/planning";
import { emptyDraft, type Session } from "../../main/state/session";
import { spainMidGame } from "../actions/sweep";
import { faction, shippedRegistry, spainId, testGame, testStore, territory, unit } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/card";
import "../../main/i18n/en/feedback";
import "../../main/i18n/en/buy";
import "../../main/i18n/en/orders";
import "../../main/i18n/en/common";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

afterEach(cleanup);

const republic = faction("republic");

function planningStore(
  registry: ScenarioRegistry = shippedRegistry(),
  scenarioId: ScenarioId = spainId,
  factionId = republic,
  state?: GameState
) {
  const scenario = registry.require(scenarioId).scenario;
  const assignments = Object.fromEntries(
    scenario.factions.map((each) => [each.id, each.id === factionId ? ("local-human" as const) : ("computer" as const)])
  );
  // Turn 2: the Briefing opens by itself only on turn 1.
  const game = {
    assignments,
    gameId: testGame,
    history: [],
    ready: [],
    scenarioId,
    state: { ...(state ?? initialGameState(scenario)), turnNumber: 2 }
  };
  const session: Session = { draft: emptyDraft, factionId, game, phase: "planning" };
  return testStore({ game: { session } }, registry);
}

function renderOrders(store = planningStore(), registry: ScenarioRegistry = shippedRegistry()) {
  const user = userEvent.setup();
  render(
    <Provider store={store}>
      <RegistryContext value={registry}>
        <MemoryRouter initialEntries={["/orders"]}>
          <App />
        </MemoryRouter>
      </RegistryContext>
    </Provider>
  );
  return { store, user };
}

const card = (): HTMLElement => screen.getByRole("complementary");
/** What the game said to the last change, at the top of the card (the Recruit section's counts are statuses too). */
const said = (): HTMLElement => card().querySelector<HTMLElement>(".card-feedback")!;
const region = (id: string): Element => document.querySelector(`.map-region[data-territory-id="${id}"]`)!;
const planned = (store: ReturnType<typeof planningStore>) =>
  (store.getState().game.session as PlanningSession).draft.plan.entries.map((entry) => entry.order);

async function openPlace(user: ReturnType<typeof userEvent.setup>, id: string): Promise<void> {
  await screen.findByRole("application", { name: /map/u });
  await user.click(region(id));
  await screen.findByRole("complementary");
}

/** Opens a fold of the card by its section, when the card has it (a place with units of the side has Units, with the order rows inside, and no Orders). */
async function openFold(user: ReturnType<typeof userEvent.setup>, section: string): Promise<void> {
  const fold = card().querySelector<HTMLDetailsElement>(`details[data-section="${section}"]`);
  if (fold !== null && !fold.open) await user.click(fold.querySelector("summary")!);
}

/** Presses Tick all in No order yet (opening a place ticks nothing). */
async function tickAll(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await openFold(user, "units");
  await user.click(within(card()).getByRole("button", { name: /^Tick all \d+$/u }));
}

/** A pointer event as jsdom can carry one (it has no PointerEvent). */
function press(type: string, target: EventTarget, x: number, y: number): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(event, "pointerId", { value: 1 });
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  act(() => {
    target.dispatchEvent(event);
  });
}

/** An order group of the Units section, by the words of its heading. */
const group = (name: string | RegExp): HTMLElement => within(card()).getByRole("region", { name });

/** A fact of the facts grid, by the name its icon's button is read by. */
const fact = (name: string) =>
  within(card())
    .getByRole("button", { name: `${name}: what this means` })
    .closest(".fact");

describe("the place card", () => {
  it("opens on a tap as one scroll: who holds it, the facts grid, Units ticked, Orders as rows", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    expect(within(card()).getByRole("heading", { name: "Madrid" })).toBeVisible();
    // The holder's flag and name, no "Yours".
    expect(card().querySelector(".card-holder")).toHaveTextContent("Republican Government");
    expect(card().querySelector(".card-holder svg.flag")).not.toBeNull();
    // The facts grid: each icon a button with its meaning, the figure beside it, a die chip where it changes the roll.
    expect(fact("Attack")).toHaveTextContent("12");
    expect(fact("Defence")).toHaveTextContent("23");
    expect(fact("Funds a turn")).toHaveTextContent(/^\+/u);
    expect(fact("Barricades")).toHaveTextContent(t("common.dieValue", { value: "−2" }));
    await user.click(within(card()).getByRole("button", { name: t("common.iconTip", { name: "Barricades" }) }));
    expect(screen.getByRole("tooltip")).toHaveTextContent(/Street fighting/u);
    // One Units section, its units grouped by order; nothing is ticked.
    // It is a fold, closed when the card opens; one tap opens it.
    expect(card().querySelector('details[data-section="orders"]')).toBeNull();
    const fold = card().querySelector<HTMLDetailsElement>('details[data-section="units"]')!;
    expect(fold.open).toBe(false);
    await user.click(within(card()).getByText("Units"));
    expect(fold.open).toBe(true);
    const none = group(/^No order yet/u);
    // Units with no order dig in, and the heading says so.
    // Compact pass: one line, no "ticked" until one is.
    expect(within(none).getByRole("heading")).toHaveTextContent(/^No order yet · they dig in7$/u);
    const units = within(none).getByRole("list", { name: t("card.groupNone") });
    const ticks = within(units).getAllByRole("checkbox");
    expect(ticks).toHaveLength(7);
    expect(ticks.filter((tick) => (tick as HTMLInputElement).checked)).toHaveLength(0);
    // Each row its NATO marker (not the small map card), name, attack-defence, then Details.
    expect(units.querySelectorAll(".nato-marker")).toHaveLength(7);
    expect(units.querySelector(".unit-card")).toBeNull();
    expect(units.querySelector(".unit-values")).toHaveTextContent(/^\d+-\d+$/u);
    // Tick all ticks the units on the ground, and again unticks them.
    // Compact pass: a tick box at the heading's left, named with how many it ticks.
    const all = within(none).getByRole("button", { name: "Tick all 5" });
    expect(all).toHaveAttribute("aria-pressed", "false");
    expect(all.querySelector(".unit-tick")).not.toBeNull();
    await user.click(all);
    expect(all).toHaveAttribute("aria-pressed", "true");
    expect(within(none).getByRole("heading")).toHaveTextContent("7 · 5 ticked");
    await user.click(all);
    expect(within(none).getByRole("heading")).not.toHaveTextContent("ticked");
    await user.click(all);
    // The order rows sit under No order yet's units: one row each, its icon then its word; a greyed one says why.
    const orders = within(none).getByRole("list", { name: "Orders" });
    expect(within(orders).getByRole("button", { name: t("card.rowMove") })).toHaveAttribute("data-main", "true");
    expect(
      within(orders)
        .getByRole("button", { name: t("card.rowMove") })
        .querySelector(".line-icon")
    ).not.toBeNull();
    expect(within(orders).getByRole("button", { name: /^Replenish/u })).toHaveAttribute("aria-disabled", "true");
    expect(within(orders).getByRole("button", { name: /^Replenish/u })).toHaveTextContent(/full strength/u);
    expect(within(orders).getByRole("button", { name: "Sack" })).toBeVisible();
    expect(within(orders).queryByRole("button", { name: "Patrol" })).toBeNull();
    // Dig in is one tap; the card says so.
    await user.click(within(orders).getByRole("button", { name: "Dig" }));
    expect(said()).toHaveTextContent(t("feedback.dugIn", { count: 5 }));
    // A tick takes a unit out of the next order, and the map glows what is ticked.
    await user.click(all);
    const [first] = ticks;
    await user.click(first!);
    expect(within(none).getByRole("heading")).toHaveTextContent("7 · 4 ticked");
    const session = () => store.getState().game.session as PlanningSession;
    expect(session().draft.cursor.chosenUnitIds).toHaveLength(4);
    // An aircraft ticked brings its missions as order rows of their own.
    const fighters = within(units).getByRole("checkbox", { name: /^Hispano-Nieuport/u });
    await user.click(fighters);
    expect(within(orders).getByRole("button", { name: "Patrol" })).toBeVisible();
    // Nothing ticked: the card says what to do.
    for (const tick of within(units)
      .getAllByRole("checkbox")
      .filter((each) => (each as HTMLInputElement).checked))
      await user.click(tick);
    expect(within(card()).getByText(t("card.tickUnits"))).toBeVisible();
    // Details open a unit's one table under its row: its figures, then its die effects attacking and defending.
    const details = within(units).getByRole("button", { name: /^Details of General/u });
    expect(details).toHaveAttribute("aria-expanded", "false");
    await user.click(details);
    expect(details).toHaveAttribute("aria-expanded", "true");
    const table = within(units).getByRole("table", { name: "Unit" });
    expect(within(table).getByRole("rowheader", { name: /Morale/u })).toBeVisible();
    // Its die effects in the same frame, with column headers of their own.
    const die = within(units).getByRole("table", { name: t("card.onTheDie") });
    expect(die.closest(".unit-frame")).toBe(table.closest(".unit-frame"));
    expect(within(die).getByRole("columnheader", { name: "Attacking" })).toBeVisible();
    expect(within(die).getByRole("columnheader", { name: "Defending" })).toBeVisible();
    expect(within(units).getByText(/battle roll of the units he leads/u)).toBeVisible();
    await user.click(details);
    expect(within(units).queryByRole("table")).toBeNull();
    // Close: the map alone again.
    await user.click(within(card()).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("says contested once, on the place's card, and offers Withdraw there", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "asturias");
    expect(within(card()).getByText(t("card.contested"))).toBeVisible();
    // Who attacks and who defends, in a banner and on each side's table.
    expect(card().querySelector(".standing-banner")).toHaveTextContent(
      [
        t("card.standingBanner", {
          attackers: "Republican Government",
          count: 1,
          defender: "Northern Insurgent Command"
        }),
        t("card.standingSame")
      ].join(" ")
    );
    await openFold(user, "enemy");
    const north = within(card()).getByRole("table", { name: /^Northern Insurgent Command/u });
    expect(north.querySelector('caption .role-badge[data-role="defender"]')).toHaveTextContent("Defender");
    await tickAll(user);
    expect(within(card()).getByText(`· ${t("card.noneAttack")}`)).toBeVisible();
    // Contested is said once: the actions it rules out are not shown greyed with it again.
    expect(within(card()).queryByRole("button", { name: /^Move\b/u })).toBeNull();
    expect(within(card()).queryByRole("button", { name: /^Recruit/u })).toBeNull();
    await user.click(within(card()).getByRole("button", { name: "Withdraw" }));
    expect(
      within(card()).getByRole("heading", { name: t("card.targetsWithdraw", { place: "Asturias" }) })
    ).toBeVisible();
    // A tap on the target gives the order at once.
    await user.click(
      within(card())
        .getAllByRole("button")
        .find((button) => button.classList.contains("pick-row") && button.getAttribute("aria-disabled") === null)!
    );
    const session = store.getState().game.session as PlanningSession;
    const there = Object.values(session.game.state.units)
      .filter(
        (each) => each.factionId === republic && each.territoryId === "asturias" && !/fighters|bombers/u.test(each.id)
      )
      .map((each) => each.id);
    expect(planned(store).map((order) => [order.kind, "unitId" in order ? order.unitId : undefined])).toEqual(
      there.map((id) => ["withdraw", id])
    );
  });
});

describe("the Units fold (Milestone 5, units-fold)", () => {
  const fold = (): HTMLDetailsElement => card().querySelector<HTMLDetailsElement>('details[data-section="units"]')!;

  it("is closed on opening a place, headed by the infantry marker and the word Units and nothing else, and opens on a tap", async () => {
    const { user } = renderOrders();
    await openPlace(user, "madrid");
    expect(fold().open).toBe(false);
    const summary = fold().querySelector("summary")!;
    expect(summary).toHaveTextContent(/^Units$/u);
    expect(summary.querySelector(".nato-marker")).toHaveAttribute("data-symbol", "infantry");
    expect(summary.querySelector(".fold-count")).toBeNull();
    await user.click(summary);
    expect(fold().open).toBe(true);
    await user.click(summary);
    expect(fold().open).toBe(false);
  });

  it("stays open while an order is given and the card goes to the targets and back, and closes again on another place", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await tickAll(user);
    await user.click(within(card()).getByRole("button", { name: t("card.rowMove") }));
    await user.click(region("castilla-y-leon"));
    expect(planned(store)).toHaveLength(5);
    expect(fold().open).toBe(true);
    // The line about the order just given is outside the fold.
    expect(said().closest("details")).toBeNull();
    await user.click(within(card()).getByRole("button", { name: "Undo" }));
    expect(fold().open).toBe(true);
    // Closed by the player, it stays closed after an order from elsewhere.
    await user.click(fold().querySelector("summary")!);
    expect(fold().open).toBe(false);
    await openPlace(user, "castilla-y-leon");
    await openPlace(user, "madrid");
    expect(fold().open).toBe(false);
  });

  it("opens when a unit there is ticked from the map", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    expect(fold().open).toBe(false);
    const unitId = Object.values((store.getState().game.session as PlanningSession).game.state.units).find(
      (each) => each.territoryId === "madrid" && each.factionId === republic
    )!.id;
    act(() => {
      store.dispatch(toggleUnitChoice(unitId));
    });
    expect(fold().open).toBe(true);
  });

  it("opens when a drag of a unit there starts from the map, so the groups can be seen", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    expect(fold().open).toBe(false);
    const unitId = Object.values((store.getState().game.session as PlanningSession).game.state.units).find(
      (each) => each.territoryId === "madrid" && each.factionId === republic
    )!.id;
    pressUnits({ button: 0, clientX: 0, clientY: 0, pointerId: 1, pointerType: "mouse" }, () => [unitId]);
    press("pointermove", document.body, 80, 0);
    expect(dragging()).toBe(true);
    expect(fold().open).toBe(true);
    cancelDrag();
  });
});

describe("Move or attack, given on a tap on the target", () => {
  it("lists numbered targets with their pins and odds, gives the order on a tap, and takes it back with Undo", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await tickAll(user);
    await user.click(within(card()).getByRole("button", { name: t("card.rowMove") }));
    const list = within(card()).getByRole("list", { name: t("card.targetsMove", { place: "Madrid" }) });
    const castilla = within(list).getByRole("button", { name: /Castilla y León/u });
    expect(castilla).toHaveTextContent(/Attack/u);
    expect(castilla).toHaveTextContent(/≈ \d+:\d+ · \d+%/u);
    const number = castilla.querySelector(".pick-number")?.textContent;
    expect(document.querySelector('.pin-layer .target-pin[data-territory-id="castilla-y-leon"]')?.textContent).toBe(
      number
    );
    await user.click(castilla);
    expect(planned(store)).toHaveLength(5);
    // The card returns to the place and says what was ordered, with Undo.
    expect(within(card()).getByRole("heading", { name: "Madrid" })).toBeVisible();
    expect(within(said()).getByRole("status")).toHaveTextContent(
      t("feedback.moveGiven", { count: 5, place: "Castilla y León" })
    );
    await user.click(within(card()).getByRole("button", { name: "Undo" }));
    expect(planned(store)).toEqual([]);
    expect(within(card()).queryByRole("button", { name: "Undo" })).toBeNull();
    // A tap on a numbered target on the map does what its row does; the order shows with Remove.
    await tickAll(user);
    await user.click(within(card()).getByRole("button", { name: t("card.rowMove") }));
    await user.click(region("castilla-y-leon"));
    expect(planned(store)).toHaveLength(5);
    // The units ordered stand in a group of their own, with its odds and Remove.
    const attack = group(/^Attack Castilla y León/u);
    expect(within(attack).getByRole("heading")).toHaveTextContent(/^Attack Castilla y León5 · ≈ \d+:\d+ · \d+%$/u);
    expect(within(group(/^No order yet/u)).queryByRole("button", { name: /^Tick all/u })).toBeNull();
    await user.click(
      within(attack).getByRole("button", { name: t("buy.removeNamed", { name: "Attack Castilla y León" }) })
    );
    expect(planned(store)).toEqual([]);
  });

  it("takes a unit's order back with Change order, ticked in No order yet, and gives a group's order to a unit dragged onto it", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await tickAll(user);
    await user.click(within(card()).getByRole("button", { name: t("card.rowMove") }));
    await user.click(region("castilla-y-leon"));
    const first = planned(store)[0];
    const unitId = first !== undefined && "unitId" in first ? first.unitId : "";
    const rows = within(group(/^Attack Castilla y León/u)).getByRole("list");
    const [swap] = within(rows).getAllByRole("button", { name: /^Change the order of /u });
    await user.click(swap!);
    expect(planned(store)).toHaveLength(4);
    expect(within(said()).getByRole("status")).toHaveTextContent(
      /has no order now\. It is ticked, ready for another\.$/u
    );
    const none = group(/^No order yet/u);
    expect(within(none).getByRole("heading")).toHaveTextContent("3 · 1 ticked");
    expect(within(none).getByRole("checkbox", { checked: true })).toBeVisible();
    // Its Undo puts the order back; Change order again takes it.
    await user.click(within(said()).getByRole("button", { name: "Undo" }));
    expect(planned(store)).toHaveLength(5);
    await user.click(
      within(within(group(/^Attack Castilla y León/u)).getByRole("list")).getAllByRole("button", {
        name: /^Change the order of /u
      })[0]!
    );
    expect(planned(store)).toHaveLength(4);
    // Unticked, it drags alone; another unit ticked by hand stays ticked through the drop.
    await user.click(none.querySelector<HTMLInputElement>(`.unit-row[data-unit-id="${unitId}"] input`)!);
    const other = within(group(/^No order yet/u))
      .getAllByRole("checkbox", { checked: false })
      .find((tick) => tick.closest(`[data-unit-id="${unitId}"]`) === null)!;
    await user.click(other);
    // Dragged onto the attack's group, it is given the same order, with Undo.
    const moved = none.querySelector<HTMLElement>(`.unit-row[data-unit-id="${unitId}"] .unit-pick`)!;
    const target = group(/^Attack Castilla y León/u);
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => target });
    try {
      press("pointerdown", moved, 10, 10);
      press("pointermove", moved, 200, 10);
      expect(target).toHaveAttribute("data-drop-over", "true");
      press("pointerup", target, 200, 10);
    } finally {
      delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    }
    expect(planned(store)).toHaveLength(5);
    expect(within(said()).getByRole("status")).toHaveTextContent(
      t("feedback.moveGiven", { count: 1, place: "Castilla y León" })
    );
    expect(other).toBeChecked();
    expect(within(group(/^Attack Castilla y León/u)).getByRole("heading")).toHaveTextContent(
      /^Attack Castilla y León5/u
    );
    // Dragged onto No order yet, it loses its order again.
    const back = group(/^Attack Castilla y León/u).querySelector<HTMLElement>(".unit-pick")!;
    const empty = group(/^No order yet/u);
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => empty });
    try {
      press("pointerdown", back, 10, 10);
      press("pointermove", back, 200, 10);
      press("pointerup", empty, 200, 10);
    } finally {
      delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    }
    expect(planned(store)).toHaveLength(4);
  });

  it("goes back a step with the back link, and leaves the list alone on a stray tap", async () => {
    const { user } = renderOrders();
    await openPlace(user, "madrid");
    await tickAll(user);
    await user.click(within(card()).getByRole("button", { name: t("card.rowMove") }));
    await user.click(region("galicia"));
    expect(within(card()).getByRole("list", { name: t("card.targetsMove", { place: "Madrid" }) })).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Madrid" }));
    expect(within(card()).getByRole("heading", { name: "Madrid" })).toBeVisible();
  });

  it("offers Change route only when there is a real choice", async () => {
    const registry = shippedRegistry();
    const scenario = registry.require(spainId).scenario;
    const state = spainMidGame();
    const cavalry = unit("r_north_cavalry-regiment_1");
    const base = planningStore(registry, spainId, faction("north"), state).getState().game.session as PlanningSession;
    const open = withCursor(base, {
      chosenUnitIds: [cavalry],
      subject: { kind: "place", territoryId: state.units[cavalry]!.territoryId }
    });
    const session = propose(scenario, open, "move");
    const store = testStore({ game: { session } }, registry);
    const user = userEvent.setup();
    render(
      <Provider store={store}>
        <TargetList label="Targets" rows={targetRowsOf(scenario, session)} scenario={scenario} session={session} />
      </Provider>
    );
    // A row with one way there has no Change route; Madrid has more than one.
    expect(screen.getAllByRole("button", { name: /^Change route to /u }).length).toBeLessThan(
      screen.getAllByRole("listitem").length
    );
    await user.click(screen.getByRole("button", { name: t("card.routeOf", { place: "Madrid" }) }));
    const [, other] = within(screen.getByRole("list", { name: t("card.routeOf", { place: "Madrid" }) })).getAllByRole(
      "button"
    );
    await user.click(other!);
    const offer = offerFor(proposalTargets(scenario, session), {
      kind: "territory",
      territoryId: territory("madrid")
    })!;
    expect(planned(store)).toEqual(moveOrdersAlong(faction("north"), [cavalry], offer.routes[1]!.route));
    expect(screen.queryByRole("list", { name: t("card.routeOf", { place: "Madrid" }) })).toBeNull();
  });
});

describe("Invade and Reinforce (the invasion screen)", () => {
  it("lists the invasion in the enemy place's card, a section per territory with its units ticked, and sends them all", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "castilla-y-leon");
    expect(card().querySelector(".card-holder")).toHaveTextContent("Northern Insurgent Command"); // wording-ok: name from the scenario or the app, not catalog wording
    // The enemy forces as a table per side, with who could join and the most
    // they could defend with, then their units as small cards with More, and no tick.
    // Closed at first, its heading giving their units, attack-defence and the most they could defend with.
    const enemy = card().querySelector('[data-section="enemy"]') as HTMLDetailsElement;
    expect(enemy.open).toBe(false);
    expect(enemy.querySelector(".fold-count")).toHaveTextContent(/^\d+ units? · \d+-\d+ · up to \d+$/u);
    await openFold(user, "enemy");
    const table = within(enemy).getByRole("table", { name: "Northern Insurgent Command" }); // wording-ok: name from the scenario or the app, not catalog wording
    expect(within(table).getByRole("rowheader", { name: t("card.couldJoin") })).toBeVisible();
    expect(within(table).getByRole("rowheader", { name: t("card.mostDefence") })).toBeVisible();
    const units = within(enemy).getByRole("list", {
      name: t("card.enemyUnits", { side: "Northern Insurgent Command" })
    });
    expect(within(units).getAllByRole("listitem").length).toBeGreaterThan(0);
    // Their rows are not the map's small card (`.unit-card`), whose fixed size would squash them.
    expect(
      within(units)
        .getAllByRole("listitem")
        .every((item) => item.matches(".enemy-unit"))
    ).toBe(true);
    expect(units.querySelector(".unit-card")).toBeNull();
    expect(within(enemy).queryByRole("checkbox")).toBeNull();
    // Invade: a section of its own, open, how many are ticked in its heading; the odds, the sending places set in and closed, On the die, Give the order.
    const invade = card().querySelector<HTMLDetailsElement>('details[data-section="invade"]')!;
    expect(invade.open).toBe(true);
    expect(invade.querySelector(".fold-count")).toHaveTextContent(/^0 of \d+ ticked$/u);
    expect(
      within(invade).getByRole("heading", { name: t("card.titleInvade", { place: "Castilla y León" }) })
    ).toBeInTheDocument();
    expect(
      [...invade.querySelectorAll<HTMLDetailsElement>('.buy-districts > details[data-section="force"]')].every(
        (fold) => !fold.open
      )
    ).toBe(true);
    // What changes the die for this attack: closed, its total in its heading.
    const die = invade.querySelector<HTMLDetailsElement>('details[data-section="die"]')!;
    expect(die.open).toBe(false);
    expect(die.querySelector(".fold-count")).toHaveTextContent(/on the die/u);
    await openFold(user, "die");
    expect(within(card()).getByRole("table", { name: t("card.onTheDie") })).toHaveTextContent(/Total/u);
    expect(within(card()).getByRole("button", { name: t("card.giveOrder") })).toHaveAttribute("aria-disabled", "true");
    expect(within(card()).getByRole("button", { name: t("card.giveOrder") })).toHaveTextContent(t("card.nothingAdded"));
    // Add sends a territory's whole force; the forecast counts it.
    const cantabria = within(card()).getByText("From Cantabria").closest("details")!;
    expect(cantabria.querySelector(".fold-count")).toHaveTextContent("0 of 1 ticked");
    await user.click(cantabria.querySelector("summary")!);
    await user.click(within(card()).getByRole("button", { name: "Add Cantabria" }));
    expect(within(card()).getByText(t("card.counted", { count: 1, place: "Cantabria" }))).toBeVisible();
    expect(cantabria.querySelector(".fold-count")).toHaveTextContent("1 of 1 ticked");
    const tick = within(card()).getByRole("list", { name: "From Cantabria" }).querySelector("input")!;
    expect(tick).toBeChecked();
    // While units are ticked, a tap on a force's place adds or removes it; the last one off ends the invasion.
    await user.click(region("cantabria"));
    expect(tick).not.toBeChecked();
    expect((store.getState().game.session as PlanningSession).draft.cursor.proposal).toBeUndefined();
    // Its tick starts it again.
    await user.click(tick);
    expect(within(card()).getByRole("button", { name: "Remove Cantabria" })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(card()).getByRole("button", { name: t("card.giveOrder") }));
    expect(planned(store)).toEqual([
      expect.objectContaining({ kind: "move", to: "castilla-y-leon", unitId: "rep-santander-column" })
    ]);
    expect(within(card()).getByRole("heading", { name: "Castilla y León" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
    await openFold(user, "orders");
    expect(
      within(card()).getByRole("button", { name: t("buy.removeNamed", { name: "Cantabria to Castilla y León" }) })
    ).toBeVisible();
    // More opens an enemy unit's details, read only.
    const [more] = within(card()).getAllByRole("button", { name: /^More about /u });
    await user.click(more!);
    expect(within(card()).getByRole("table", { name: "Unit" })).toBeVisible();
    expect(within(card()).queryByRole("list", { name: "Orders" })).toBeNull();
  });

  it("shows the units already ordered into the place ticked when its card opens, and unticking one takes its order out", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "castilla-y-leon");
    const invade = (): HTMLElement => card().querySelector<HTMLElement>('details[data-section="invade"]')!;
    await user.click(within(card()).getByText("From Cantabria").closest("details")!.querySelector("summary")!);
    await user.click(within(card()).getByRole("button", { name: "Add Cantabria" }));
    await user.click(within(card()).getByRole("button", { name: t("card.giveOrder") }));
    expect(planned(store)).toHaveLength(1);
    // Back on the card, the ordered unit is ticked, counted, and the forecast has it; there is nothing new to give.
    await user.click(region("madrid"));
    await user.click(region("castilla-y-leon"));
    expect(invade().querySelector(".fold-count")).toHaveTextContent(/^1 of \d+ ticked$/u);
    expect(within(card()).getByRole("list", { name: "From Cantabria" }).querySelector("input")).toBeChecked();
    expect(within(invade()).getByRole("button", { name: t("card.giveOrder") })).toHaveTextContent(t("card.nothingNew"));
    // A unit with no order to this place stays unticked.
    const [other] = within(card())
      .getAllByRole("list")
      .filter((list) => list.getAttribute("aria-label") !== "From Cantabria" && list.querySelector("input") !== null);
    expect(other?.querySelector("input")).not.toBeChecked();
    // Unticking takes the order out of the plan.
    await user.click(within(card()).getByRole("list", { name: "From Cantabria" }).querySelector("input")!);
    expect(planned(store)).toEqual([]);
    expect(invade().querySelector(".fold-count")).toHaveTextContent(/^0 of \d+ ticked$/u);
  });

  it("holds a contested place's other orders while its invasion is assembled, and a tap elsewhere opens that place", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "asturias");
    await tickAll(user);
    const [add] = within(card())
      .getAllByRole("button", { name: /^Add / })
      .filter((button) => button.getAttribute("aria-disabled") === null);
    await user.click(add!);
    const withdraw = within(within(card()).getByRole("list", { name: "Orders" })).getByRole("button", {
      name: /^Withdraw/u
    });
    expect(withdraw).toHaveAttribute("aria-disabled", "true");
    expect(withdraw).toHaveTextContent(t("card.invadeFirst"));
    await user.click(withdraw);
    expect((store.getState().game.session as PlanningSession).draft.cursor.proposal?.action).toBe("invade");
    await user.click(region("valencia"));
    expect(within(card()).getByRole("heading", { name: "Valencia" })).toBeVisible();
  });

  it("says so when no force can reach, and greys a force that can't go with its reason", () => {
    const registry = shippedRegistry();
    const scenario = registry.require(spainId).scenario;
    const store = planningStore(registry);
    const session = store.getState().game.session as PlanningSession;
    const blocked = [
      {
        availability: { ok: false as const, refusal: { code: "out-of-reach" as const } },
        from: territory("cantabria"),
        routes: [],
        unitIds: [unit("rep-santander-column")]
      }
    ];
    render(
      <Provider store={store}>
        <ForceFolds forces={[]} picked={new Set()} scenario={scenario} session={session} />
        <ForceFolds forces={blocked} picked={new Set()} scenario={scenario} session={session} />
      </Provider>
    );
    expect(screen.getByText(t("card.noForces"))).toBeVisible();
    expect(screen.getByRole("button", { name: /^Add Cantabria/u })).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("opens Reinforce from an own place's orders, with the same sections", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await openFold(user, "orders");
    await user.click(within(card()).getByRole("button", { name: /^Reinforce/u }));
    expect(within(card()).getByRole("heading", { name: "Reinforce Madrid" })).toBeVisible();
    const [add] = within(card())
      .getAllByRole("button", { name: /^Add / })
      .filter((button) => button.getAttribute("aria-disabled") === null);
    await user.click(add!);
    await user.click(within(card()).getByRole("button", { name: t("card.giveOrder") }));
    expect(planned(store).every((order) => order.kind === "move" && order.to === "madrid")).toBe(true);
    expect(within(card()).getByRole("heading", { name: "Madrid" })).toBeVisible();
  });
});

describe("one-tap and loss orders", () => {
  it("recruits and builds in the place's own Recruit and Build sections, each removable", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    const recruit = card().querySelector('details[data-section="recruit"]')!;
    expect(recruit.querySelector(".fold-summary")).toHaveTextContent("Recruit");
    await user.click(
      within(recruit as HTMLElement).getByRole("button", { name: t("buy.moreOf", { name: "Infantry regiment" }) })
    );
    expect(planned(store).map((order) => order.kind)).toEqual(["recruit"]);
    await user.click(
      within(recruit as HTMLElement).getByRole("button", { name: t("buy.fewerOf", { name: "Infantry regiment" }) })
    );
    expect(planned(store)).toEqual([]);
    const build = card().querySelector('details[data-section="build"]') as HTMLElement;
    const [add] = within(build)
      .getAllByRole("button", { name: /^Add / })
      .filter((button) => button.getAttribute("aria-disabled") === null);
    await user.click(add!);
    expect(planned(store).map((order) => order.kind)).toEqual(["build"]);
    await user.click(within(build).getAllByRole("button", { name: /^Remove / })[0]!);
    expect(planned(store)).toEqual([]);
    // The card stays the place's: nothing opens over it.
    expect(within(card()).getByRole("heading", { name: "Madrid" })).toBeVisible();
  });

  it("disbands through a forecast that says what is lost", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "cantabria");
    await tickAll(user);
    await user.click(within(card()).getByRole("button", { name: "Disband" }));
    expect(within(card()).getByRole("heading", { name: "Disband 1 unit" })).toBeVisible();
    expect(within(card()).getByText("No refund.")).toBeVisible();
    expect(within(card()).getByText(t("card.noGarrison", { place: "Cantabria" }))).toBeVisible();
    expect(within(card()).queryByRole("button", { name: "Choose somewhere else" })).toBeNull(); // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    await user.click(within(card()).getByRole("button", { name: t("card.giveOrder") }));
    expect(planned(store).map((order) => order.kind)).toEqual(["disband"]);
  });

  it("flies an aircraft ticked in its place's card: a mission row straight to its targets, the forecast; and sacks a general", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await openFold(user, "units");
    await openFold(user, "orders");
    await user.click(within(card()).getByRole("checkbox", { name: /^Hispano-Nieuport/u }));
    await user.click(within(card()).getByRole("button", { name: /^Patrol/u }));
    expect(within(card()).getByRole("heading", { name: "Patrol" })).toBeVisible();
    // A tap on the target gives the mission at once.
    await user.click(
      within(within(card()).getByRole("list", { name: "Patrol" })).getByRole("button", { name: /^Madrid/u })
    );
    expect(planned(store).map((order) => order.kind)).toEqual(["air-mission"]);
    expect(within(card()).getByRole("heading", { name: "Madrid" })).toBeVisible();
    await openFold(user, "orders");
    expect(within(card()).getByRole("button", { name: /^Remove /u })).toBeVisible();
    await openFold(user, "units");
    await user.click(within(card()).getByRole("checkbox", { name: /^General/u }));
    await user.click(within(card()).getByRole("button", { name: "Sack" }));
    expect(within(card()).getByText(t("card.sackNext"))).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: t("card.giveOrder") }));
    expect(planned(store).map((order) => order.kind)).toEqual(["air-mission", "sack"]);
  });

  it("opens an aircraft's own card from Still to do, with its flights as rows", async () => {
    const { user } = renderOrders();
    await screen.findByRole("application", { name: /map/u });
    await user.click(
      within(screen.getByRole("navigation", { name: "Republican Government" })).getByRole("button", {
        name: "End"
      })
    );
    await user.click(
      within(within(card()).getByRole("list", { name: t("orders.stillToDo") })).getByRole("button", {
        name: /^Hispano-Nieuport.* on the ground/u
      })
    );
    expect(within(card()).getByText(/ at Madrid$/u)).toBeVisible();
    // Its details as a table with the facts' icons, then its effects on the die.
    expect(
      within(within(card()).getByRole("table", { name: "Unit" })).getByRole("rowheader", { name: /Range/u })
    ).toBeVisible();
    expect(within(card()).getByText(/^Range \d+ territories\./u)).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: /^Patrol/u }));
    await user.click(
      within(within(card()).getByRole("list", { name: "Patrol" })).getByRole("button", { name: /^Madrid/u })
    );
    // Back on its own card, the order given with Remove.
    expect(within(card()).getByText(t("card.unitFlying"))).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: /^Remove Hispano-Nieuport/u }));
    expect(within(card()).queryByText(t("card.unitFlying"))).toBeNull();
    await user.click(within(card()).getByRole("button", { name: "Madrid" }));
    expect(within(card()).getByRole("heading", { name: "Madrid" })).toBeVisible();
  });

  it("asks a raid for its district when the territory has several", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await openFold(user, "units");
    await openFold(user, "orders");
    await user.click(within(card()).getByRole("checkbox", { name: /^Breguet/u }));
    await user.click(within(card()).getByRole("button", { name: /^Raid/u }));
    await user.click(
      within(within(card()).getByRole("list", { name: "Raid" })).getByRole("button", { name: /Castilla y León/u })
    );
    expect(within(card()).getByRole("heading", { name: "Which district?" })).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: /Burgos/u }));
    expect(planned(store)).toEqual([expect.objectContaining({ mission: { kind: "raid", subTerritoryId: "burgos" } })]);
  });
});

describe("the Orders list", () => {
  it("opens from Orders and End turn with Still to do, the orders and Everyone else; Send orders ends the turn", async () => {
    const { store, user } = renderOrders();
    await screen.findByRole("application", { name: /map/u });
    const bar = screen.getByRole("navigation", { name: "Republican Government" });
    expect(
      within(bar)
        .getAllByRole("button")
        .map((button) => button.textContent)
    ).toEqual(["Map", "Orders", "Report", "End"]);
    await user.click(within(bar).getByRole("button", { name: "End" }));
    expect(within(card()).getByRole("heading", { name: "Orders" })).toBeVisible();
    const todo = within(card()).getByRole("list", { name: t("orders.stillToDo") });
    expect(within(todo).getByRole("button", { name: t("orders.idle", { count: 4, place: "Madrid" }) })).toBeVisible();
    expect(within(card()).getByText(t("orders.none"))).toBeVisible();
    expect(within(card()).getByRole("list", { name: "Everyone else" })).toHaveTextContent(/units dig in: /u);
    // A Still to do row opens its place.
    await user.click(within(todo).getByRole("button", { name: t("orders.idle", { count: 4, place: "Madrid" }) }));
    expect(within(card()).getByRole("heading", { name: "Madrid" })).toBeVisible();
    await tickAll(user);
    await user.click(within(card()).getByRole("button", { name: "Dig" }));
    await user.click(within(bar).getByRole("button", { name: /^Orders/u }));
    expect(
      within(within(card()).getByRole("list", { name: t("orders.stillToDo") })).queryByRole("button", {
        name: t("orders.idle", { count: 4, place: "Madrid" })
      })
    ).toBeNull();
    await user.click(within(bar).getByRole("button", { name: /^Orders/u }));
    expect(screen.queryByRole("complementary")).toBeNull();
    await user.click(within(bar).getByRole("button", { name: "End" }));
    await user.click(within(card()).getByRole("button", { name: "Send" }));
    expect(store.getState().game.session.phase).not.toBe("planning");
  });

  it("groups given orders by kind with Remove, and counts them on the Orders button", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await tickAll(user);
    await user.click(within(card()).getByRole("button", { name: t("card.rowMove") }));
    await user.click(
      within(within(card()).getByRole("list", { name: t("card.targetsMove", { place: "Madrid" }) })).getByRole(
        "button",
        {
          name: /Castilla y León/u
        }
      )
    );
    const bar = screen.getByRole("navigation", { name: "Republican Government" });
    await user.click(within(bar).getByRole("button", { name: /^Orders/u }));
    const moves = within(card()).getByRole("list", { name: "Moves" });
    expect(within(moves).getByText(t("orders.route", { from: "Madrid", to: "Castilla y León" }))).toBeVisible();
    await user.click(
      within(moves).getByRole("button", { name: t("buy.removeNamed", { name: "Madrid to Castilla y León" }) })
    );
    expect(planned(store)).toEqual([]);
  });
});

describe("the card host on the planning screen", () => {
  it("closes on Escape and on a tap on the sea, and reopens the place to show the host's refusal", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("complementary")).toBeNull();
    await openPlace(user, "madrid");
    fireEvent.click(screen.getByRole("application", { name: /map/u }));
    expect(screen.queryByRole("complementary")).toBeNull();
    // The place stays open behind the Orders list; a refusal from the host brings its card back.
    await openPlace(user, "madrid");
    const bar = screen.getByRole("navigation", { name: "Republican Government" });
    await user.click(within(bar).getByRole("button", { name: /^Orders/u }));
    await user.click(within(bar).getByRole("button", { name: /^Orders/u }));
    expect(screen.queryByRole("complementary")).toBeNull();
    act(() => {
      store.dispatch(commandRefused({ refusal: { code: "bad-orders", refusal: { code: "unknown-unit" } } }));
    });
    expect(said()).toHaveTextContent("Unknown unit.");
  });
});

describe("what the cards say beyond their rows", () => {
  it("says on the Orders list that removing an attack cancelled its Air Support", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await tickAll(user);
    await user.click(within(card()).getByRole("button", { name: t("card.rowMove") }));
    await user.click(
      within(within(card()).getByRole("list", { name: t("card.targetsMove", { place: "Madrid" }) })).getByRole(
        "button",
        {
          name: /Castilla y León/u
        }
      )
    );
    await user.click(within(card()).getByRole("checkbox", { name: /^Breguet/u }));
    await user.click(within(card()).getByRole("button", { name: /^Support/u }));
    await user.click(
      within(within(card()).getByRole("list", { name: "Air Support" })).getByRole("button", {
        name: /^Castilla y León/u
      })
    );
    expect(planned(store)).toHaveLength(6);
    const bar = screen.getByRole("navigation", { name: "Republican Government" });
    await user.click(within(bar).getByRole("button", { name: /^Orders/u }));
    // The order given before is old news here; only what Remove did beyond its row is said.
    expect(within(card()).queryByRole("status")).toBeNull();
    await user.click(
      within(card()).getByRole("button", { name: t("buy.removeNamed", { name: "Madrid to Castilla y León" }) })
    );
    expect(said()).toHaveTextContent(t("feedback.supportCancelled", { places: "Castilla y León" }));
    expect(planned(store)).toEqual([]);
  });

  it("says what a general does to the dice in his details", async () => {
    const { user } = renderOrders();
    await openPlace(user, "madrid");
    await openFold(user, "units");
    await user.click(within(card()).getByRole("button", { name: /^Details of General/u }));
    expect(within(card()).getByText(/battle roll of the units he leads/u)).toBeVisible();
  });

  it("shows the units in training in the place's Recruit section", async () => {
    const registry = shippedRegistry();
    const state = initialGameState(registry.require(spainId).scenario);
    const item = {
      factionId: republic,
      paid: {},
      paused: false,
      territoryId: territory("madrid"),
      turnsLeft: 1,
      typeId: "infantry-regiment" as never,
      unitId: unit("r_republic_infantry-regiment_9")
    };
    const { user } = renderOrders(planningStore(registry, spainId, republic, { ...state, training: [item] }));
    await openPlace(user, "madrid");
    const recruit = card().querySelector('details[data-section="recruit"]') as HTMLElement;
    expect(within(recruit).getByRole("list", { name: "In training" })).toHaveTextContent(
      t("buy.trainingReady", { turn: "" }).trim()
    );
  });
});

describe("Europe 1805", () => {
  it("opens a place card and lists targets with the era's mode words, and no aircraft rows", async () => {
    const registry = shippedRegistry();
    const id = "third-coalition-1805" as ScenarioId;
    const scenario = registry.require(id).scenario;
    const [side] = scenario.factions;
    const state = initialGameState(scenario);
    const home = Object.values(state.units).find((each) => each.factionId === side!.id)!.territoryId;
    const { user } = renderOrders(planningStore(registry, id, side!.id), registry);
    await openPlace(user, home);
    expect(within(card()).queryByRole("button", { name: "Patrol" })).toBeNull();
    await tickAll(user);
    await user.click(within(card()).getByRole("button", { name: t("card.rowMove") }));
    expect(card()).not.toHaveTextContent(/by (rail|motor)/u);
  });
});
