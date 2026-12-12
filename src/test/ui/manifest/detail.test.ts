// @vitest-environment jsdom
// manifest-ui: what the detail panel says and offers, and the order planned through the planning flow.
import { describe, expect, it } from "vitest";
import { detailOf, refusalWords, takenBy } from "../../../main/presentation/screens/manifest/detail";
import { manifestModel } from "../../../main/presentation/screens/manifest/model";
import { orderGroups } from "../../../main/presentation/orders/orderList";
import { planOrders } from "../../../main/state/planning";
import { manifestPlanRefusal } from "../../../main/state/planning/manifestRefusal";
import { queueManifestOrder, removeFromPlan } from "../../../main/state/gameActions";
import type { GameState, ManifestOrder, Order } from "../../../main/engine/types";
import { blue, front, item, planOf, planningStore, red, started, withEntry, withFunds } from "./harness";
import { requireFaction } from "../../../main/engine/lookup";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/manifestScreen";

const order = (id: string, slot = 0): ManifestOrder => ({ factionId: red, itemId: item(id), kind: "manifest", slot });

function detail(id: string, state: GameState = started(), planned: readonly Order[] = [], act = true) {
  const model = manifestModel(
    front,
    state,
    red,
    planned.filter((each): each is ManifestOrder => each.kind === "manifest")
  )!;
  return detailOf({
    act,
    factionId: red,
    judge: (each) => manifestPlanRefusal(front, state, red, planned, each),
    model,
    node: model.byId.get(item(id))!,
    scenario: front,
    state
  });
}

const two = (): GameState => {
  const state = started();
  return {
    ...state,
    subTerritories: {
      ...state.subTerritories,
      "west-town-quarter": {
        ...state.subTerritories["west-town-quarter" as never]!,
        buildings: ["barracks", "foreign-office"]
      }
    }
  } as GameState;
};

describe("an item's details", () => {
  it("say what it costs, needs, gives, closes and opens, in plain words", () => {
    const columns = detail("columns", withEntry(started(), { done: { drill: { count: 1, turn: 1 } } }));
    expect(columns).toMatchObject({
      name: "Volunteer columns",
      price: "2 Manpower",
      turns: 2,
      closes: ["Home militias"],
      priceFree: false
    });
    expect(columns.needs).toEqual([{ met: true, text: "Parade drill" }]);
    expect(columns.gives.length).toBe(2);
    expect(detail("drill").opens).toEqual(["Volunteer columns"]);
  });

  it("tick what is met and cross what is not, each unmet need said plainly", () => {
    const columns = detail("columns");
    expect(columns.needs).toEqual([{ met: false, text: "Parade drill" }]);
    expect(columns.action).toEqual({ kind: "blocked", reason: "Needs Parade drill." });
    expect(detail("anti-tank").needs[0]).toEqual({ met: false, text: "Infiltration tactics or Tank unlocked" });
  });

  it("say the small print: a setback, a contested item and a repeatable one", () => {
    expect(detail("home-defence").notes).toEqual([
      t("manifestScreen.setback", { faction: requireFaction(front, red).name })
    ]);
    expect(detail("condor").notes).toEqual([t("manifestScreen.contested")]);
    expect(detail("loan").notes).toEqual([t("manifestScreen.repeatable")]);
  });

  it("offer Start in the free slot", () => {
    expect(detail("infiltration").action).toEqual({ choices: [{ slot: 0 }], kind: "start", resume: false });
  });

  it("offer Resume for a paused item, paid already", () => {
    const paused = detail("infiltration", withEntry(started(), { progress: { infiltration: 0 }, slots: [null, null] }));
    expect(paused.action).toMatchObject({ kind: "start", resume: true });
    expect(paused).toMatchObject({ price: "", priceFree: true });
  });

  it("offer Switch, saying which item pauses, when every slot is full", () => {
    const busy = withEntry(started(), { progress: { volunteers: 1 }, slots: [item("volunteers"), null] });
    expect(detail("infiltration", busy).action).toEqual({
      choices: [{ pauses: "Foreign volunteers", slot: 0 }],
      kind: "start",
      resume: false
    });
    const full = withEntry(two(), { progress: { volunteers: 1, loan: 0 }, slots: [item("volunteers"), item("loan")] });
    const { action } = detail("infiltration", full);
    expect(action.kind === "start" && action.choices.map((choice) => choice.pauses)).toEqual([
      "Foreign volunteers",
      "War loan"
    ]);
  });

  it("refuse in place with the engine's words: short of funds, and what the plan has already spent", () => {
    const poor = withFunds(started(), 0);
    expect(detail("infiltration", poor).action).toMatchObject({ choices: [{ refusal: "Not enough Funds." }] });
    const plan: readonly Order[] = [order("drill")];
    expect(detail("volunteers", withFunds(two(), 6), plan).action).toMatchObject({
      choices: [{ refusal: "Not enough Funds.", slot: 1 }]
    });
    expect(detail("volunteers", withFunds(two(), 7), plan).action).toEqual({
      choices: [{ slot: 1 }],
      kind: "start",
      resume: false
    });
  });

  it("explain a closed, taken and ruled out item, and finish what is done or running", () => {
    const closed = withEntry(started(), { done: { drill: { count: 1, turn: 1 }, columns: { count: 1, turn: 3 } } });
    expect(detail("militias", closed).action).toEqual({ kind: "blocked", reason: "Closed by Volunteer columns." });
    const taken = { ...started(), manifest: { ...started().manifest!, held: { ["condor" as never]: blue } } };
    expect(detail("condor", taken).action).toEqual({ kind: "blocked", reason: "Blue Union holds it already." });
    expect(takenBy(front, manifestModel(front, taken, red, [])!.byId.get(item("condor"))!)).toBe("Blue Union");
    expect(takenBy(front, manifestModel(front, started(), red, [])!.byId.get(item("condor"))!)).toBe("");
    expect(detail("drill", withEntry(started(), { done: { drill: { count: 1, turn: 1 } } })).action).toEqual({
      kind: "none",
      note: "Finished. Its gifts stand."
    });
    expect(
      detail("volunteers", withEntry(started(), { progress: { volunteers: 1 }, slots: [item("volunteers"), null] }))
        .action
    ).toEqual({ kind: "none", note: "In slot 1, 1 of 2 turns." });
  });

  it("let a planned item be taken back, and say a displaced one is paused by the order", () => {
    const busy = withEntry(started(), { progress: { volunteers: 1 }, slots: [item("volunteers"), null] });
    expect(detail("infiltration", busy, [order("infiltration")]).action).toEqual({ kind: "planned", slot: 0 });
    expect(detail("volunteers", busy, [order("infiltration")]).action).toMatchObject({
      kind: "none",
      note: expect.stringContaining("Paused by this turn's order")
    });
  });

  it("only read when no turn is being planned", () => {
    expect(detail("infiltration", started(), [], false).action).toMatchObject({
      kind: "none",
      note: "You can start items when you plan orders."
    });
    expect(detail("infiltration", started(), [order("infiltration")], false).action).toEqual({ kind: "none" });
  });

  it("word the engine's refusals", () => {
    expect(refusalWords(front, { code: "manifest-already-done" })).toBe("Already done.");
  });
});

describe("starting an item", () => {
  it("plans a Manifest order under its slot's key, paid against the treasury", () => {
    const store = planningStore();
    store.dispatch(queueManifestOrder(order("drill")));
    expect(planOf(store).map((entry) => entry.key)).toEqual(["manifest:0"]);
    const session = store.getState().game.session;
    if (session.phase !== "planning") throw new Error("planning");
    expect(planOrders(session.draft.plan)).toEqual([order("drill")]);
  });

  it("puts a second item in the same slot in place of the first, and takes it back", () => {
    const store = planningStore();
    store.dispatch(queueManifestOrder(order("drill")));
    store.dispatch(queueManifestOrder(order("infiltration")));
    expect(planOf(store).map((entry) => entry.order)).toEqual([order("infiltration")]);
    store.dispatch(removeFromPlan(["manifest:0"]));
    expect(planOf(store)).toEqual([]);
  });

  it("refuses with the engine's words and plans nothing", () => {
    const store = planningStore(withFunds(started(), 0));
    store.dispatch(queueManifestOrder(order("infiltration")));
    expect(planOf(store)).toEqual([]);
    const session = store.getState().game.session;
    expect(session.phase === "planning" && session.draft.feedback?.code).toBe("refused");
  });

  it("shows in the Orders list as one line, with its price and when it is ready", () => {
    const state = started();
    const rows = orderGroups(front, state, red, [{ key: "manifest:0", order: order("volunteers") }]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "manifest", label: "Manifest" });
    expect(rows[0]!.rows[0]).toMatchObject({
      detail: "4 Funds · ready on turn 2",
      keys: ["manifest:0"],
      title: "Foreign volunteers"
    });
    const busy = withEntry(state, { progress: { loan: 0 }, slots: [item("loan"), null] });
    expect(orderGroups(front, busy, red, [{ key: "manifest:0", order: order("volunteers") }])[0]!.rows[0]!.detail).toBe(
      "4 Funds · pauses War loan · ready on turn 2" // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
    );
    const paused = withEntry(state, { progress: { volunteers: 1 }, slots: [null, null] });
    expect(
      orderGroups(front, paused, red, [{ key: "manifest:0", order: order("volunteers") }])[0]!.rows[0]!.detail
    ).toBe("Resumes, paid already · ready on turn 1"); // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
    // An order for an item the scenario lacks is a broken package, not a title to guess.
    expect(() =>
      orderGroups(front, state, red, [{ key: "manifest:0", order: { ...order("nothing"), itemId: item("nothing") } }])
    ).toThrow();
  });
});
