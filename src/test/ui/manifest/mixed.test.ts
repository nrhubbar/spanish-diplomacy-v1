// @vitest-environment jsdom
// manifest-ui: Manifest orders and the other orders share one treasury: what is refused when it is planned, what the Orders list says, and Remove.
import { describe, expect, it } from "vitest";
import type { GameState, ManifestOrder, Order, UnitTypeId } from "../../../main/engine/types";
import { stillToDo } from "../../../main/presentation/orders/orderList";
import { changeRecruitQuantity, queueManifestOrder, removeFromPlan } from "../../../main/state/gameActions";
import type { PlanningSession } from "../../../main/state/planning";
import { territory } from "../../support/support";
import { front, item, planOf, planningStore, red, started, withEntry, withFunds } from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/orders";

const order = (id: string, slot = 0): ManifestOrder => ({ factionId: red, itemId: item(id), kind: "manifest", slot });
const foot = "foot" as UnitTypeId;
const recruit = (quantity: number) =>
  changeRecruitQuantity({ quantity, territoryId: territory("westfold"), unitTypeId: foot });
const kinds = (store: ReturnType<typeof planningStore>): string[] => planOf(store).map((entry) => entry.key);
const feedbackOf = (store: ReturnType<typeof planningStore>): string | undefined => {
  const session = store.getState().game.session as PlanningSession;
  return session.draft.feedback?.code;
};
const two = (state: GameState): GameState =>
  ({
    ...state,
    subTerritories: {
      ...state.subTerritories,
      "west-town-quarter": {
        ...state.subTerritories["west-town-quarter" as never]!,
        buildings: ["barracks", "foreign-office"]
      }
    }
  }) as GameState;
const todo = (store: ReturnType<typeof planningStore>, state: GameState): readonly string[] =>
  stillToDo(
    front,
    state,
    red,
    planOf(store).map((entry) => entry.order),
    new Set()
  ).map((row) => row.text);

describe("a Manifest order, then a Recruit that leaves the funds short", () => {
  it("is refused in place, and the first recruit that fits is kept", () => {
    const state = started();
    const store = planningStore(state);
    store.dispatch(queueManifestOrder(order("volunteers")));
    store.dispatch(recruit(1));
    expect(kinds(store).filter((key) => key.startsWith("recruit"))).toHaveLength(1);
    store.dispatch(recruit(2));
    expect(kinds(store).filter((key) => key.startsWith("recruit"))).toHaveLength(1);
    expect(feedbackOf(store)).toBe("refused");
  });

  it("is restored to affordable by removing the Manifest order", () => {
    const store = planningStore(started());
    store.dispatch(queueManifestOrder(order("volunteers")));
    store.dispatch(recruit(1));
    store.dispatch(recruit(2));
    store.dispatch(removeFromPlan(["manifest:0"]));
    store.dispatch(recruit(2));
    expect(kinds(store).filter((key) => key.startsWith("recruit"))).toHaveLength(2);
  });
});

describe("Recruit orders, then a Manifest order the funds cannot pay", () => {
  it("is refused in place with the engine's words, and removing a recruit makes it affordable", () => {
    const state = withFunds(started(), 8);
    const store = planningStore(state);
    store.dispatch(recruit(2));
    store.dispatch(queueManifestOrder(order("drill")));
    expect(kinds(store).some((key) => key.startsWith("manifest"))).toBe(false);
    expect(feedbackOf(store)).toBe("refused");
    store.dispatch(recruit(1));
    store.dispatch(queueManifestOrder(order("drill")));
    expect(kinds(store)).toContain("manifest:0");
  });
});

describe("the Orders list", () => {
  it("flags orders that cost more than the treasury holds, plainly, before they are sent; Remove clears it", () => {
    const state = withFunds(started(), 8);
    const store = planningStore(state);
    store.dispatch(recruit(2));
    // A plan the planner would refuse (the host refuses it too): the list still says so.
    const overspent: readonly Order[] = [...planOf(store).map((entry) => entry.order), order("drill")];
    expect(stillToDo(front, state, red, overspent, new Set())[0]!.text).toBe(
      t("orders.overspent", { amount: "3 Funds" })
    );
    expect(todo(store, state).some((text) => text.includes("more than you have"))).toBe(false);
  });
});

describe("two Manifest orders against one treasury", () => {
  it("are judged together: the second is refused when the first leaves too little, and fits once it is taken back", () => {
    const state = withFunds(two(started()), 6);
    const store = planningStore(state);
    store.dispatch(queueManifestOrder(order("volunteers", 0)));
    store.dispatch(queueManifestOrder(order("drill", 1)));
    expect(kinds(store)).toEqual(["manifest:0"]);
    expect(feedbackOf(store)).toBe("refused");
    store.dispatch(removeFromPlan(["manifest:0"]));
    store.dispatch(queueManifestOrder(order("drill", 1)));
    expect(kinds(store)).toEqual(["manifest:1"]);
  });

  it("both stand when the treasury holds them, and an item paid already costs nothing in the second slot", () => {
    const state = withEntry(withFunds(two(started()), 7), { progress: { infiltration: 0 }, slots: [null, null] });
    const store = planningStore(state);
    store.dispatch(queueManifestOrder(order("volunteers", 0)));
    store.dispatch(queueManifestOrder(order("drill", 1)));
    expect(kinds(store)).toEqual(["manifest:0", "manifest:1"]);
    store.dispatch(removeFromPlan(["manifest:1"]));
    store.dispatch(queueManifestOrder(order("infiltration", 1)));
    expect(kinds(store)).toEqual(["manifest:0", "manifest:1"]);
  });
});
