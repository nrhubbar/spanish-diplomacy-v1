// Patterns 1 to 3 on screen: the place card, the pick lists and the forecast, Invade, Recruit,
// Build, Fly and Sack, and the Orders list that ends the turn (U-5, U-15 to U-21). The steps here
// are the ones `project/milestones/milestone-4-rev-1-ui-guide.md` lists for the e2e specs.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../main/app";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, ScenarioId } from "../../main/engine/types";
import { RegistryContext } from "../../main/hooks";
import type { ScenarioRegistry } from "../../main/scenarios/registry";
import { Forecast } from "../../main/screens/cards/ProposalCards";
import { forecastOf } from "../../main/screens/cards/proposalViews";
import { commandRefused } from "../../main/state/gameSlice";
import { chooseTarget, type PlanningSession, propose, withCursor } from "../../main/state/planning";
import { emptyDraft, type Session } from "../../main/state/session";
import { spainMidGame } from "../actions/sweep";
import { faction, shippedRegistry, spainId, testGame, testStore, territory, unit } from "../support";

afterEach(cleanup);

const republic = faction("republic");

function planningStore(registry: ScenarioRegistry = shippedRegistry(), scenarioId: ScenarioId = spainId, factionId = republic, state?: GameState) {
  const scenario = registry.require(scenarioId).scenario;
  const assignments = Object.fromEntries(scenario.factions.map((each) => [each.id, each.id === factionId ? "local-human" as const : "computer" as const]));
  // Turn 2: the Briefing opens by itself only on turn 1.
  const game = { assignments, gameId: testGame, history: [], ready: [], scenarioId, state: { ...(state ?? initialGameState(scenario)), turnNumber: 2 } };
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
const region = (id: string): Element => document.querySelector(`.map-region[data-territory-id="${id}"]`)!;
const planned = (store: ReturnType<typeof planningStore>) => (store.getState().game.session as PlanningSession).draft.plan.entries.map((entry) => entry.order);

async function openPlace(user: ReturnType<typeof userEvent.setup>, id: string): Promise<void> {
  await screen.findByRole("application", { name: /map/u });
  await user.click(region(id));
  await screen.findByRole("complementary");
}

describe("pattern 1: the place card (U-5, U-20)", () => {
  it("opens on a tap with the place's facts, forces, standing order and actions; Choose units toggles rows", async () => {
    const { user } = renderOrders();
    await openPlace(user, "madrid");
    expect(within(card()).getByRole("heading", { name: "Madrid" })).toBeVisible();
    expect(within(card()).getByText(/^Yours · Pays /u)).toBeVisible();
    expect(within(card()).getByRole("list", { name: "Your forces" })).toHaveTextContent("5 units · attack 12 · defence 23");
    expect(within(card()).getByText("Standing order: dig in")).toBeVisible();
    expect(within(card()).getByText("5 units picked")).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Choose units" }));
    const rows = within(card()).getByRole("list", { name: "Choose units" });
    const [first] = within(rows).getAllByRole("button");
    expect(first).toHaveAttribute("aria-pressed", "true");
    await user.click(first!);
    expect(within(card()).getByText("4 units picked")).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "All" }));
    expect(within(card()).getByText("5 units picked")).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Done" }));
    // The main actions first, the rest under More.
    expect(within(card()).getByRole("button", { name: "Move or attack" })).toBeVisible();
    expect(within(card()).queryByRole("button", { name: /^Disband/u })).toBeNull();
    await user.click(within(card()).getByRole("button", { name: "More…" }));
    expect(within(card()).getByRole("button", { name: /^Replenish/u })).toHaveAttribute("aria-disabled", "true");
    expect(within(card()).getByRole("button", { name: /^Replenish/u })).toHaveTextContent(/full strength/u);
    await user.click(within(card()).getByRole("button", { name: "Fewer" }));
    // Dig in is one tap; the card says so.
    await user.click(within(card()).getByRole("button", { name: "Dig in" }));
    expect(within(card()).getByRole("status")).toHaveTextContent("5 units dig in.");
    // Close: the map alone again.
    await user.click(within(card()).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("says contested once, on the place's card, and offers Withdraw there", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "asturias");
    expect(within(card()).getByText("Contested. No income, no building, no recruiting.")).toBeVisible();
    expect(within(card()).getByText("Standing order: keep attacking")).toBeVisible();
    // Contested is said once: the actions it rules out are not shown greyed with it again.
    expect(within(card()).queryByRole("button", { name: /^Move or attack/u })).toBeNull();
    expect(within(card()).queryByRole("button", { name: /^Recruit/u })).toBeNull();
    await user.click(within(card()).getByRole("button", { name: "Withdraw" }));
    expect(within(card()).getByRole("heading", { name: "Withdraw from Asturias" })).toBeVisible();
    await user.click(within(card()).getAllByRole("button").find((button) => button.classList.contains("pick-row") && button.getAttribute("aria-disabled") === null)!);
    await user.click(within(card()).getByRole("button", { name: "Give the order" }));
    expect(planned(store).map((order) => order.kind)).toEqual(["withdraw"]);
  });
});

describe("pattern 2: Move or attack, the forecast and Give the order (U-15, U-19)", () => {
  it("lists numbered targets with their pins, opens the forecast, and gives the order only on Give the order", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await user.click(within(card()).getByRole("button", { name: "Move or attack" }));
    const list = within(card()).getByRole("list", { name: "Move from Madrid" });
    const castilla = within(list).getByRole("button", { name: /Castilla y León/u });
    expect(castilla).toHaveTextContent(/Attack/u);
    expect(castilla).toHaveTextContent(/≈ \d+:\d+ · \d+%/u);
    const number = castilla.querySelector(".pick-number")?.textContent;
    expect(document.querySelector('.pin-layer .target-pin[data-territory-id="castilla-y-leon"]')?.textContent).toBe(number);
    await user.click(castilla);
    expect(within(card()).getByRole("heading", { name: "Attack Castilla y León" })).toBeVisible();
    expect(within(card()).getByText("5 units from Madrid")).toBeVisible();
    expect(planned(store)).toEqual([]);
    await user.click(within(card()).getByRole("button", { name: "Choose somewhere else" }));
    expect(within(card()).getByRole("list", { name: "Move from Madrid" })).toBeVisible();
    // A tap on a numbered target does what its row does.
    await user.click(region("castilla-y-leon"));
    expect(within(card()).getByRole("heading", { name: "Attack Castilla y León" })).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Give the order" }));
    expect(planned(store)).toHaveLength(5);
    // The card shows the order, with Remove.
    expect(within(card()).getByRole("heading", { name: "Madrid" })).toBeVisible();
    expect(within(card()).getByRole("status")).toHaveTextContent("5 units ordered to Castilla y León.");
    await user.click(within(card()).getByRole("button", { name: "Remove Madrid to Castilla y León" }));
    expect(planned(store)).toEqual([]);
  });

  it("goes back a step with the back link, and leaves the list alone on a stray tap", async () => {
    const { user } = renderOrders();
    await openPlace(user, "madrid");
    await user.click(within(card()).getByRole("button", { name: "Move or attack" }));
    await user.click(region("galicia"));
    expect(within(card()).getByRole("list", { name: "Move from Madrid" })).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Madrid" }));
    expect(within(card()).getByRole("heading", { name: "Madrid" })).toBeVisible();
  });

  it("offers Change route only when there is a real choice (U-21)", async () => {
    const registry = shippedRegistry();
    const scenario = registry.require(spainId).scenario;
    const state = spainMidGame();
    const cavalry = unit("r_north_cavalry-regiment_1");
    const base = planningStore(registry, spainId, faction("north"), state).getState().game.session as PlanningSession;
    const open = withCursor(base, { chosenUnitIds: [cavalry], subject: { kind: "place", territoryId: state.units[cavalry]!.territoryId } });
    const session = chooseTarget(scenario, propose(scenario, open, "move"), { kind: "territory", territoryId: territory("madrid") });
    const store = testStore({ game: { session } }, registry);
    const user = userEvent.setup();
    render(<Provider store={store}><Forecast scenario={scenario} session={session} view={forecastOf(scenario, session)!} /></Provider>);
    await user.click(screen.getByRole("button", { name: "Change route" }));
    const [best, other] = within(screen.getByRole("list", { name: "Change route" })).getAllByRole("button");
    expect(best).toHaveAttribute("aria-pressed", "true");
    await user.click(other!);
    expect((store.getState().game.session as PlanningSession).draft.cursor.proposal?.routeIndex).toBe(1);
    expect(screen.queryByRole("list", { name: "Change route" })).toBeNull();
  });
});

describe("Invade and Reinforce (U-5: the invasion screen)", () => {
  it("adds forces to the combined forecast and sends them all", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "castilla-y-leon");
    expect(within(card()).getByText(/^Held by /u)).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Invade" }));
    expect(within(card()).getByRole("heading", { name: "Invade Castilla y León" })).toBeVisible();
    expect(within(card()).getByRole("button", { name: "Give the order" })).toHaveAttribute("aria-disabled", "true");
    await user.click(within(card()).getByRole("button", { name: "Add Cantabria" }));
    expect(within(card()).getByText("1 unit from Cantabria")).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Choose units" }));
    expect(within(card()).getAllByRole("list", { name: "Choose units" })).toHaveLength(1);
    await user.click(within(card()).getByRole("button", { name: "Remove Cantabria" }));
    await user.click(region("cantabria"));
    expect(within(card()).getByRole("button", { name: "Remove Cantabria" })).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Give the order" }));
    expect(planned(store)).toEqual([expect.objectContaining({ kind: "move", to: "castilla-y-leon", unitId: "rep-santander-column" })]);
    expect(within(card()).getByRole("heading", { name: "Castilla y León" })).toBeVisible();
    expect(within(card()).getByRole("button", { name: "Remove Cantabria to Castilla y León" })).toBeVisible();
  });
});

describe("one-tap and loss orders (U-15)", () => {
  it("recruits with a stepper and builds by district, each removable", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await user.click(within(card()).getByRole("button", { name: "Recruit" }));
    expect(within(card()).getByRole("heading", { name: "Recruit in Madrid" })).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "One more Infantry regiment" }));
    expect(within(card()).getByRole("status", { name: "1 ordered" })).toBeVisible();
    expect(planned(store).map((order) => order.kind)).toEqual(["recruit"]);
    await user.click(within(card()).getByRole("button", { name: "One fewer Infantry regiment" }));
    expect(planned(store)).toEqual([]);
    await user.click(within(card()).getByRole("button", { name: "Madrid" }));
    await user.click(within(card()).getByRole("button", { name: "Build" }));
    expect(within(card()).getByRole("heading", { name: "Build in Madrid" })).toBeVisible();
    const [add] = within(card()).getAllByRole("button", { name: /^Add / }).filter((button) => button.getAttribute("aria-disabled") === null);
    await user.click(add!);
    expect(planned(store).map((order) => order.kind)).toEqual(["build"]);
    expect(within(card()).getByText("Ordered this turn")).toBeVisible();
    await user.click(within(card()).getAllByRole("button", { name: /^Remove / })[0]!);
    expect(planned(store)).toEqual([]);
  });

  it("disbands through a forecast that says what is lost", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "cantabria");
    await user.click(within(card()).getByRole("button", { name: "More…" }));
    await user.click(within(card()).getByRole("button", { name: "Disband" }));
    expect(within(card()).getByRole("heading", { name: "Disband 1 unit" })).toBeVisible();
    expect(within(card()).getByText("No refund.")).toBeVisible();
    expect(within(card()).getByText("Cantabria is left with no garrison.")).toBeVisible();
    expect(within(card()).queryByRole("button", { name: "Choose somewhere else" })).toBeNull();
    await user.click(within(card()).getByRole("button", { name: "Give the order" }));
    expect(planned(store).map((order) => order.kind)).toEqual(["disband"]);
  });

  it("flies an aircraft from its own card: mission, target, forecast; and sacks a general", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await user.click(within(card()).getByRole("button", { name: /^Hispano-Nieuport/u }));
    expect(within(card()).getByText(/ at Madrid$/u)).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Fly" }));
    await user.click(within(card()).getByRole("button", { name: /^Patrol/u }));
    expect(within(card()).getByRole("heading", { name: "Patrol" })).toBeVisible();
    await user.click(within(within(card()).getByRole("list", { name: "Patrol" })).getByRole("button", { name: /^Madrid/u }));
    expect(within(card()).getByRole("heading", { name: "Patrol over Madrid" })).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Give the order" }));
    expect(planned(store).map((order) => order.kind)).toEqual(["air-mission"]);
    expect(within(card()).getByRole("button", { name: /^Remove /u })).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Madrid" }));
    await user.click(within(card()).getByRole("button", { name: /^General/u }));
    await user.click(within(card()).getByRole("button", { name: "Sack general" }));
    expect(within(card()).getByText("A new general arrives the turn after.")).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Give the order" }));
    expect(planned(store).map((order) => order.kind)).toEqual(["air-mission", "sack"]);
  });

  it("asks a raid for its district when the territory has several (U-14)", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await user.click(within(card()).getByRole("button", { name: /^Breguet/u }));
    await user.click(within(card()).getByRole("button", { name: "Fly" }));
    await user.click(within(card()).getByRole("button", { name: /^Raid/u }));
    await user.click(within(within(card()).getByRole("list", { name: "Raid" })).getByRole("button", { name: /Castilla y León/u }));
    expect(within(card()).getByRole("heading", { name: "Which district?" })).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: /Burgos/u }));
    expect(within(card()).getByRole("heading", { name: "Raid over Burgos, Castilla y León" })).toBeVisible();
    expect(within(card()).getByText(/^Anti-air there: \d+$/u)).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Give the order" }));
    expect(planned(store)).toEqual([expect.objectContaining({ mission: { kind: "raid", subTerritoryId: "burgos" } })]);
  });
});

describe("pattern 3: the Orders list (U-17, U-18)", () => {
  it("opens from Orders and End turn with Still to do, the orders and Everyone else; Send orders ends the turn", async () => {
    const { store, user } = renderOrders();
    await screen.findByRole("application", { name: /map/u });
    const bar = screen.getByRole("navigation", { name: "Republican Government" });
    expect(within(bar).getAllByRole("button").map((button) => button.textContent)).toEqual(["Map", "Orders", "Report", "More", "End turn"]);
    await user.click(within(bar).getByRole("button", { name: "End turn" }));
    expect(within(card()).getByRole("heading", { name: "Orders" })).toBeVisible();
    const todo = within(card()).getByRole("list", { name: "Still to do" });
    expect(within(todo).getByRole("button", { name: "Madrid: 4 units, no orders" })).toBeVisible();
    expect(within(card()).getByText("No orders yet. Tap a place.")).toBeVisible();
    expect(within(card()).getByRole("list", { name: "Everyone else" })).toHaveTextContent(/units dig in: /u);
    // A Still to do row opens its place.
    await user.click(within(todo).getByRole("button", { name: "Madrid: 4 units, no orders" }));
    expect(within(card()).getByRole("heading", { name: "Madrid" })).toBeVisible();
    await user.click(within(card()).getByRole("button", { name: "Dig in" }));
    await user.click(within(bar).getByRole("button", { name: /^Orders/u }));
    expect(within(within(card()).getByRole("list", { name: "Still to do" })).queryByRole("button", { name: "Madrid: 4 units, no orders" })).toBeNull();
    await user.click(within(bar).getByRole("button", { name: /^Orders/u }));
    expect(screen.queryByRole("complementary")).toBeNull();
    await user.click(within(bar).getByRole("button", { name: "End turn" }));
    await user.click(within(card()).getByRole("button", { name: "Send orders" }));
    expect(store.getState().game.session.phase).not.toBe("planning");
  });

  it("groups given orders by kind with Remove, and counts them on the Orders button", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await user.click(within(card()).getByRole("button", { name: "Move or attack" }));
    await user.click(within(within(card()).getByRole("list", { name: "Move from Madrid" })).getByRole("button", { name: /Castilla y León/u }));
    await user.click(within(card()).getByRole("button", { name: "Give the order" }));
    const bar = screen.getByRole("navigation", { name: "Republican Government" });
    await user.click(within(bar).getByRole("button", { name: /^Orders/u }));
    const moves = within(card()).getByRole("list", { name: "Moves and attacks" });
    expect(within(moves).getByText("Madrid to Castilla y León")).toBeVisible();
    await user.click(within(moves).getByRole("button", { name: "Remove Madrid to Castilla y León" }));
    expect(planned(store)).toEqual([]);
  });
});

describe("the card host on the planning screen (U-7)", () => {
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
    act(() => { store.dispatch(commandRefused({ refusal: { code: "bad-orders", refusal: { code: "unknown-unit" } } })); });
    expect(within(card()).getByRole("status")).toHaveTextContent("Unknown unit.");
  });
});

describe("what the cards say beyond their rows", () => {
  it("says on the Orders list that removing an attack cancelled its Ground Support (N3)", async () => {
    const { store, user } = renderOrders();
    await openPlace(user, "madrid");
    await user.click(within(card()).getByRole("button", { name: "Move or attack" }));
    await user.click(within(within(card()).getByRole("list", { name: "Move from Madrid" })).getByRole("button", { name: /Castilla y León/u }));
    await user.click(within(card()).getByRole("button", { name: "Give the order" }));
    await user.click(within(card()).getByRole("button", { name: /^Breguet/u }));
    await user.click(within(card()).getByRole("button", { name: "Fly" }));
    await user.click(within(card()).getByRole("button", { name: /^Ground Support/u }));
    await user.click(within(within(card()).getByRole("list", { name: "Ground Support" })).getByRole("button", { name: /^Castilla y León/u }));
    await user.click(within(card()).getByRole("button", { name: "Give the order" }));
    expect(planned(store)).toHaveLength(6);
    const bar = screen.getByRole("navigation", { name: "Republican Government" });
    await user.click(within(bar).getByRole("button", { name: /^Orders/u }));
    // The order given before is old news here; only what Remove did beyond its row is said.
    expect(within(card()).queryByRole("status")).toBeNull();
    await user.click(within(card()).getByRole("button", { name: "Remove Madrid to Castilla y León" }));
    expect(within(card()).getByRole("status")).toHaveTextContent("Ground Support over Castilla y León is cancelled too. None of your units go there now.");
    expect(planned(store)).toEqual([]);
  });

  it("says what a general does to the dice on his card", async () => {
    const { user } = renderOrders();
    await openPlace(user, "madrid");
    await user.click(within(card()).getByRole("button", { name: /^General/u }));
    expect(within(card()).getByText(/battle roll of the units he leads/u)).toBeVisible();
  });

  it("shows units in training on the place card and the Recruit list, and keeps a line for each recruit row's reason", async () => {
    const registry = shippedRegistry();
    const state = initialGameState(registry.require(spainId).scenario);
    const item = { factionId: republic, paid: {}, paused: false, territoryId: territory("madrid"), turnsLeft: 1, typeId: "infantry-regiment" as never, unitId: unit("r_republic_infantry-regiment_9") };
    const { user } = renderOrders(planningStore(registry, spainId, republic, { ...state, training: [item] }));
    await openPlace(user, "madrid");
    expect(within(card()).getByRole("list", { name: "In training" })).toHaveTextContent("Infantry regiment in training, ready on turn 2");
    await user.click(within(card()).getByRole("button", { name: "Recruit" }));
    expect(within(card()).getByRole("list", { name: "In training" })).toBeVisible();
    const row = within(card()).getByRole("button", { name: "One more Infantry regiment" }).closest(".pick-row")!;
    expect(row).toHaveAttribute("data-steady", "true");
    expect(row.querySelector(".pick-reason")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("Europe 1805 (U-35)", () => {
  it("opens a place card and lists targets with the era's mode words, and no aircraft rows", async () => {
    const registry = shippedRegistry();
    const id = "third-coalition-1805" as ScenarioId;
    const scenario = registry.require(id).scenario;
    const [side] = scenario.factions;
    const state = initialGameState(scenario);
    const home = Object.values(state.units).find((each) => each.factionId === side!.id)!.territoryId;
    const { user } = renderOrders(planningStore(registry, id, side!.id), registry);
    await openPlace(user, home);
    expect(within(card()).queryByRole("button", { name: "Fly" })).toBeNull();
    await user.click(within(card()).getByRole("button", { name: "Move or attack" }));
    expect(card()).not.toHaveTextContent(/by (rail|motor)/u);
  });
});
