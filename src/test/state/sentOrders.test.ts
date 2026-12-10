import { describe, expect, it } from "vitest";
import type { ClientCommand, GameClient } from "../../main/game/client";
import {
  clickMapTerritory,
  joinOnlineGame,
  reopenOrders,
  startNextTurn,
  toggleUnitChoice,
  viewReceived
} from "../../main/state/gameActions";
import { submittedDraftOrders } from "../../main/state/planning";
import { createAppStore } from "../../main/state/store";
import { asksRefused, faction, testRegistry } from "../support/support";
import { viewOf } from "../ui/online/support";

/** Orders that have been sent belong to the host: the screen never shows orders it does not hold. */
function sentStore() {
  const sent: ClientCommand[] = [];
  const client: GameClient = {
    ...asksRefused,
    send: (command) => {
      sent.push(command);
    },
    subscribe: () => () => undefined
  };
  const store = createAppStore({ client, registry: testRegistry() });
  const view = viewOf();
  store.dispatch(joinOnlineGame(view.gameId));
  store.dispatch(
    viewReceived({ ...view, saved: { ended: false, orders: [], revision: 0 }, viewer: faction("republic") })
  );
  return { sent, store, view };
}

describe("after orders are sent", () => {
  it("ignores edits, and asks the host to take the orders back with Change orders", () => {
    const { sent, store, view } = sentStore();
    const republic = faction("republic");
    store.dispatch(
      viewReceived({
        ...view,
        ready: [republic],
        saved: { ended: true, orders: [], revision: 1 },
        version: view.version + 1,
        viewer: republic
      })
    );
    const before = store.getState().game.session;
    // Looking at a place is allowed (its card opens); nothing that edits is: the plan is as it was.
    const place = Object.keys(view.state.control)[0] as never;
    store.dispatch(clickMapTerritory(place));
    const looked = store.getState().game.session;
    expect(looked.phase === "planning" && looked.draft.cursor.subject).toBeTruthy();
    expect(looked.phase === "planning" && before.phase === "planning" && looked.draft.plan).toBe(
      before.phase === "planning" ? before.draft.plan : undefined
    );
    const ticked = store.getState().game.session;
    store.dispatch(toggleUnitChoice("nothing" as never));
    expect(store.getState().game.session).toBe(ticked);
    expect(sent).toEqual([]);
    store.dispatch(reopenOrders());
    expect(sent).toMatchObject([
      { command: { factionId: republic, kind: "reopen", turnNumber: view.state.turnNumber }, kind: "game" }
    ]);
  });

  it("shows the orders the host holds when a refusal brings the game back (the draft is replaced, not kept)", () => {
    const { store, view } = sentStore();
    const republic = faction("republic");
    const held = [{ factionId: republic, kind: "replenish", unitId: Object.keys(view.state.units)[0] }] as never;
    store.dispatch(
      viewReceived({
        ...view,
        ready: [republic],
        saved: { ended: true, orders: held, revision: 2 },
        version: view.version + 1,
        viewer: republic
      })
    );
    const session = store.getState().game.session;
    expect(session.phase).toBe("planning");
    if (session.phase === "planning") expect(submittedDraftOrders(session.draft)).toEqual(held);
  });
});

describe("coming back to a game whose report was read", () => {
  it("goes on to planning with Start planning, which is what the screens do for a report remembered as read", () => {
    const { store, view } = sentStore();
    const report = { finalState: view.state, outcomes: [], turnNumber: 1 } as never;
    store.dispatch(viewReceived({ ...view, report, version: view.version + 1 }));
    expect(store.getState().game.session.phase).toBe("resolution");
    store.dispatch(startNextTurn());
    expect(store.getState().game.session.phase).toBe("planning");
    expect(store.getState().game.readTurn).toBe(1);
  });
});
