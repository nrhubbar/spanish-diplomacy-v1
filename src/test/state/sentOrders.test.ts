import { describe, expect, it } from "vitest";
import type { ClientCommand, GameClient } from "../../main/game/client";
import {
  chooseScenario,
  clickMapTerritory,
  commandRefused,
  endTurn,
  joinOnlineGame,
  openSetup,
  setActorKind,
  startGame,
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

  it("counts the seat as sent from the moment Send is pressed, until the host answers otherwise", () => {
    const { sent, store, view } = sentStore();
    const republic = faction("republic");
    store.dispatch(endTurn());
    const pressed = store.getState().game.session;
    expect(pressed.phase === "planning" && pressed.game.ready).toContain(republic);
    // While the host works (a game on this device waits on its computer players), nothing more changes or goes out.
    store.dispatch(toggleUnitChoice("nothing" as never));
    store.dispatch(endTurn());
    expect(store.getState().game.session).toBe(pressed);
    expect(sent.filter((command) => command.kind === "game" && command.command.kind === "end-turn")).toHaveLength(1);
    // Refused: the host's last view stands, and what was wrong is said on the card.
    store.dispatch(
      commandRefused({
        refusal: { code: "bad-orders", refusal: { against: republic, code: "no-case-for-war" } } as never,
        turnNumber: view.state.turnNumber
      })
    );
    const refused = store.getState().game.session;
    expect(refused.phase === "planning" && refused.game.ready).not.toContain(republic);
    expect(refused.phase === "planning" && refused.draft.feedback).toBeTruthy();
  });
});

describe("while a game is being set up", () => {
  it("can be started again when the host refuses the start", () => {
    const sent: ClientCommand[] = [];
    const client: GameClient = {
      ...asksRefused,
      send: (command) => {
        sent.push(command);
      },
      subscribe: () => () => undefined
    };
    const store = createAppStore({ client, registry: testRegistry() });
    store.dispatch(openSetup());
    store.dispatch(startGame());
    store.dispatch(commandRefused({ refusal: { code: "internal" } }));
    const session = store.getState().game.session;
    expect(session.phase === "setup" && session.starting).toBeFalsy();
    store.dispatch(startGame());
    expect(sent.filter((command) => command.kind === "create")).toHaveLength(2);
  });

  it("keeps the scenario and the players it was started with", () => {
    const client: GameClient = { ...asksRefused, send: () => undefined, subscribe: () => () => undefined };
    const store = createAppStore({ client, registry: testRegistry() });
    store.dispatch(openSetup());
    store.dispatch(startGame());
    const starting = store.getState().game.session;
    store.dispatch(setActorKind({ factionId: faction("republic"), kind: "computer" }));
    store.dispatch(chooseScenario(testRegistry().list()[0]!.id));
    expect(store.getState().game.session).toBe(starting);
  });
});
