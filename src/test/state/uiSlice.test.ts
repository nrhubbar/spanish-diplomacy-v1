// The `ui` slice: where the World card and its tabs are, the treaty being written, what the host
// refused, and the choices kept on this device; reset on a game, seat or turn change.
import { configureStore } from "@reduxjs/toolkit";
import { describe, expect, it } from "vitest";
import type { FactionId, GameState, ItemId } from "../../main/engine/types";
import { treatyBuild } from "../../main/presentation/screens/diplomacy/starts";
import { commandRefused, sendTreatyCommand } from "../../main/state/gameActions";
import type { Session } from "../../main/state/session";
import {
  buildChanged,
  buildFinished,
  builderOpened,
  chatSeen,
  diplomacyOpened,
  initialUiState,
  jumpWanted,
  keepUiPrefs,
  manifestItemOpened,
  manifestItemSelected,
  manifestViewChosen,
  messageJumpAsked,
  messageJumpDone,
  messageJumpMissed,
  promptPutAway,
  scopeOf,
  storedUiPrefs,
  talkCleared,
  talkSent,
  talkTurned,
  treatyRefusalCleared,
  type UiState,
  uiScopeChanged,
  uiScopeMiddleware,
  uiSlice,
  worldTabChosen
} from "../../main/state/uiSlice";

const north = "north" as FactionId;
const reduce = uiSlice.reducer;
const after = (...actions: Parameters<typeof reduce>[1][]): UiState => actions.reduce(reduce, initialUiState());
const scope = { key: "g|republic", turn: 2 };

describe("the view", () => {
  it("moves the World card and the Diplomacy tab", () => {
    const state = after(worldTabChosen("diplomacy"), diplomacyOpened({ id: north, view: "side" }));
    expect(state.view.worldTab).toBe("diplomacy");
    expect(state.view.diplomacy).toEqual({ id: north, view: "side" });
  });

  it("opens the builder on a treaty, changes it, and empties it when it is sent", () => {
    const opened = after(builderOpened(treatyBuild([north])));
    expect(opened.view.diplomacy).toEqual({ view: "build" });
    const changed = reduce(opened, buildChanged({ ...treatyBuild([north]), lifetime: 5 }));
    expect(changed.view.build?.lifetime).toBe(5);
    const sent = reduce(changed, buildFinished({ then: { note: "sent", view: "list" } }));
    expect(sent.view.build).toBeUndefined();
    expect(sent.view.diplomacy).toEqual({ note: "sent", view: "list" });
    expect(sent.view.amendedDrafts).toEqual([]);
    const amended = reduce(sent, buildFinished({ amended: "d1", then: { id: "d1", view: "draft" } }));
    expect(reduce(amended, buildFinished({ amended: "d1", then: { view: "list" } })).view.amendedDrafts).toEqual([
      "d1"
    ]);
  });

  it("selects a Manifest item, and asks again each time one is opened from elsewhere", () => {
    const loan = "loan" as ItemId;
    const opened = after(worldTabChosen("standing"), manifestItemOpened(loan), manifestItemOpened(loan));
    expect(opened.view.manifest).toEqual({ asked: 2, itemId: loan });
    expect(opened.view.worldTab).toBe("manifest");
    expect(reduce(opened, manifestItemSelected(undefined)).view.manifest).toEqual({ asked: 2 });
    expect(reduce(opened, manifestItemSelected(loan)).view.manifest).toEqual({ asked: 2, itemId: loan });
  });

  it("asks a conversation to show a message, looks twice, and forgets it", () => {
    const asked = after(messageJumpAsked({ channel: "table", id: "4" }));
    expect(asked.view.diplomacy).toEqual({ id: "table", view: "channel" });
    expect(jumpWanted(asked.view, "pair:a:b")).toBeUndefined();
    expect(jumpWanted(asked.view, "table")).toBe("4");
    const once = reduce(asked, messageJumpMissed());
    expect(jumpWanted(once.view, "table")).toBe("4");
    const twice = reduce(once, messageJumpMissed());
    expect(jumpWanted(twice.view, "table")).toBeUndefined();
    expect(reduce(twice, messageJumpMissed())).toEqual(twice);
    expect(jumpWanted(reduce(asked, messageJumpDone()).view, "table")).toBeUndefined();
  });

  it("keeps each first prompt put away once", () => {
    expect(after(promptPutAway("g:red"), promptPutAway("g:red")).putAway).toEqual(["g:red"]);
  });
});

describe("what the host refused", () => {
  const treaty = commandRefused({
    refusal: { code: "bad-treaty", refusal: { code: "too-many-clauses" } } as never
  });
  const ended = commandRefused({ refusal: { code: "turn-ended" } as never });
  const chat = commandRefused({
    refusal: { code: "bad-chat", refusal: { code: "channel-busy" } } as never,
    turnNumber: 3
  });

  it("is said for a treaty only once one was sent, and cleared by the next", () => {
    expect(after(treaty).view.treaty.refused).toBeUndefined();
    const refused = after(sendTreatyCommand({} as never), treaty);
    expect(refused.view.treaty.refused).toEqual({ kind: "treaty", refusal: { code: "too-many-clauses" } });
    expect(reduce(refused, ended).view.treaty.refused).toEqual({ code: "turn-ended", kind: "other" });
    expect(reduce(refused, sendTreatyCommand({} as never)).view.treaty.refused).toBeUndefined();
    expect(reduce(refused, treatyRefusalCleared()).view.treaty.refused).toBeUndefined();
    expect(reduce(refused, talkSent("table")).view.treaty.refused).toBeUndefined();
  });

  it("is said for talk only once talk was sent, in the conversation it went to", () => {
    expect(after(chat).view.talk.turned).toBeUndefined();
    const busy = after(talkSent("table"), chat);
    expect(busy.view.talk.turned).toEqual({ channel: "table", code: "channel-busy", kind: "chat", turn: 3 });
    expect(busy.view.treaty.refused).toBeUndefined();
    expect(reduce(busy, ended).view.talk.turned).toEqual({ kind: "ended" });
    expect(reduce(busy, talkCleared()).view.talk.turned).toBeUndefined();
    expect(after(talkSent(undefined), commandRefused({ refusal: { code: "bad-chat" } as never })).view.talk).toEqual({
      sent: true
    });
  });

  it("from an online host, is said only while the seat and turn it was sent from are on screen", () => {
    const here = after(uiScopeChanged(scope), talkSent("table"));
    const turned = { kind: "other", text: "Not sent." } as const;
    expect(reduce(here, talkTurned({ scope, turned })).view.talk.turned).toEqual(turned);
    expect(reduce(here, talkTurned({ scope: { ...scope, turn: 1 }, turned })).view.talk.turned).toBeUndefined();
  });
});

describe("the scope", () => {
  it("starts the view over for another game or seat, and goes back to the list on a new turn", () => {
    const busy = after(
      uiScopeChanged(scope),
      diplomacyOpened({ id: north, view: "side" }),
      manifestItemOpened("loan" as ItemId),
      worldTabChosen("standing"),
      promptPutAway("g:republic"),
      talkSent("table"),
      commandRefused({ refusal: { code: "turn-ended" } as never })
    );
    const nextTurn = reduce(busy, uiScopeChanged({ ...scope, turn: 3 }));
    expect(nextTurn.view.diplomacy).toEqual({ view: "list" });
    expect(nextTurn.view.manifest).toEqual({ asked: 1 });
    expect(nextTurn.view.talk.turned).toBeUndefined();
    expect(nextTurn.view.worldTab).toBe("standing");
    const another = reduce(busy, uiScopeChanged({ key: "g|north", turn: 2 }));
    expect(another.view).toEqual(initialUiState().view);
    expect(another.putAway).toEqual(["g:republic"]);
    expect(reduce(busy, uiScopeChanged(scope))).toEqual(busy);
  });

  it("is read from the session: the game and the side at the screen", () => {
    const game = { assignments: { north: "computer", republic: "local-human" }, gameId: "g", state: { turnNumber: 4 } };
    expect(scopeOf({ phase: "idle" })).toEqual({ key: "", turn: undefined });
    expect(scopeOf({ factionId: north, game, phase: "handoff" } as unknown as Session)).toEqual({
      key: "g|north",
      turn: 4
    });
    const hotSeat = { ...game, assignments: { north: "local-human", republic: "local-human" } };
    expect(scopeOf({ game: hotSeat, phase: "resolution" } as unknown as Session)).toEqual({ key: "g|", turn: 4 });
  });

  it("follows the session before and after each action, so a store made with a game starts its view", () => {
    let session: Session = { phase: "idle" };
    const store = configureStore({
      middleware: (defaults) => defaults().concat(uiScopeMiddleware),
      reducer: {
        game: (_state: { readonly session: Session } | undefined, action: { readonly type: string }) => {
          if (action.type === "start")
            session = {
              factionId: north,
              game: { gameId: "g", state: { turnNumber: 1 } as GameState },
              phase: "handoff"
            } as unknown as Session;
          return { session };
        },
        ui: reduce
      }
    });
    store.dispatch({ type: "start" });
    expect(store.getState().ui.scope).toEqual({ key: "g|north", turn: 1 });
    store.dispatch(diplomacyOpened({ id: north, view: "side" }));
    expect(store.getState().ui.view.diplomacy).toEqual({ id: north, view: "side" });
  });
});

describe("the choices kept on this device", () => {
  it("keep what was read per game and seat, never moving back, and only the latest games", () => {
    let state = after(
      chatSeen({ book: "a", channel: "table", upTo: 3 }),
      chatSeen({ book: "a", channel: "table", upTo: 2 })
    );
    expect(state.prefs.chatSeen["a"]?.["table"]).toBe(3);
    for (let n = 0; n < 14; n += 1)
      state = reduce(state, chatSeen({ book: `g${String(n)}`, channel: "table", upTo: 1 }));
    expect(state.prefs.chatSeen["a"]).toBeUndefined();
    expect(state.prefs.chatSeen["g13"]?.["table"]).toBe(1);
    expect(Object.keys(state.prefs.chatSeen)).toHaveLength(12);
  });

  it("are read back and written, and a store that will not open gives the defaults", () => {
    const kept = new Map<string, string>();
    const storage = {
      getItem: (key: string) => kept.get(key) ?? null,
      removeItem: (key: string) => kept.delete(key),
      setItem: (key: string, value: string) => kept.set(key, value)
    };
    // The first book was keyed another way: it is dropped, never read.
    kept.set("spanish-diplomacy.chat.seen.v1", JSON.stringify({ g1: { table: 4 } }));
    expect(storedUiPrefs(() => storage)).toEqual({ chatSeen: {} });
    expect(kept.has("spanish-diplomacy.chat.seen.v1")).toBe(false);
    const prefs = after(manifestViewChosen("list"), chatSeen({ book: "g|red", channel: "table", upTo: 2 })).prefs;
    keepUiPrefs(() => storage, prefs);
    expect(storedUiPrefs(() => storage)).toEqual(prefs);
    keepUiPrefs(() => storage, { chatSeen: {} });
    expect(storedUiPrefs(() => storage).manifestView).toBe("list");
    kept.set("spanish-diplomacy.chat.seen.v2", "[1]");
    kept.set("spanish-diplomacy.manifest.view.v1", "sideways");
    expect(storedUiPrefs(() => storage)).toEqual({ chatSeen: {} });
    kept.set("spanish-diplomacy.chat.seen.v2", "not json");
    expect(storedUiPrefs(() => storage)).toEqual({ chatSeen: {} });
    const blocked = (): never => {
      throw new Error("blocked");
    };
    expect(storedUiPrefs(blocked)).toEqual({ chatSeen: {} });
    expect(() => {
      keepUiPrefs(blocked, prefs);
    }).not.toThrow();
  });
});
