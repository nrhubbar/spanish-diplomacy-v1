import { createSlice, type Middleware, type PayloadAction } from "@reduxjs/toolkit";
import type { ChatRefusal, DiplomacyRefusal, FactionId, ItemId } from "../engine/types";
import type { Build } from "../presentation/screens/diplomacy/build";
import {
  commandRefused,
  exitGame,
  joinOnlineGame,
  openSetup,
  returnHome,
  sendTreatyCommand,
  startGame
} from "./gameActions";
import { isInGame } from "./inGame";
import type { Session } from "./session";
import { sessionViewer } from "./viewer";

/**
 * What the screens keep between renders that is not the game: where the World card and its
 * Diplomacy and Manifest tabs are, the treaty being written, what the host last refused of a
 * treaty or of talk, and the player's own choices on this device. Three lifetimes:
 *
 * - `view` belongs to one person at one game. It starts over when the game or the side at the
 *   screen changes (`uiScopeChanged`, dispatched by `uiScopeMiddleware`), so the next hot-seat
 *   player never sees the last one's page or unsent treaty, and a new turn goes back to the list
 *   of sides.
 * - `putAway` (first prompts closed) is keyed by game and side, and kept while the page is open.
 * - `prefs` are kept on this device (`storedUiPrefs`, `keepUiPrefs`), and never reset.
 *
 * Codes only, never sentences: the screens word everything.
 */

/** The World card's tabs, in the order they are shown. */
export const WORLD_TABS = ["manifest", "diplomacy", "standing"] as const;
export type WorldTab = (typeof WORLD_TABS)[number];
/** The tab World opens on the first time. A game with no Manifest block has no such tab and opens on Standing. */
export const DEFAULT_WORLD_TAB: WorldTab = "manifest";

/**
 * Where the Diplomacy tab is: the list of sides, one side's card, the builder, a waiting draft, or
 * talk (a channel by its id: `table`, `pair:a:b` or a group's; the list of groups; the new-group picker).
 */
export type DiplomacyPlace =
  | { readonly note?: "sent"; readonly view: "list" }
  | { readonly id: FactionId; readonly view: "side" }
  | { readonly view: "build" }
  | { readonly id: string; readonly view: "draft" }
  | { readonly id: string; readonly view: "channel" }
  | { readonly view: "groups" }
  | { readonly view: "new-group" };

/** What the host last turned down of a treaty command: the treaty's own refusal, or any other code. */
export type TreatyRefused =
  { readonly kind: "treaty"; readonly refusal: DiplomacyRefusal } | { readonly kind: "other"; readonly code: string };

/** What the host last turned down of talk. */
export type TalkTurned =
  | {
      readonly channel: string | undefined;
      readonly code: ChatRefusal["code"];
      readonly kind: "chat";
      readonly turn: number | undefined;
    }
  | { readonly kind: "ended" }
  /** A refusal only an online game gives (the network, a full conversation), worded by the screen that sent it. */
  | { readonly kind: "other"; readonly text: string };

/** How the Manifest items are shown: drawn as a tree, or as a list. */
export type ManifestViewMode = "list" | "tree";

/** What the player has read of each conversation, per game and seat (`<gameId>|<side>`): the highest message number seen in each channel. */
export type ChatSeenBook = Readonly<Record<string, Readonly<Record<string, number>>>>;

/** The game and the side at the screen (`<gameId>|<side>`, empty outside a game), and the turn. */
export interface UiScope {
  readonly key: string;
  readonly turn: number | undefined;
}

export interface UiView {
  /** Drafts the player has just changed, so their card can say every mark was cleared. */
  readonly amendedDrafts: readonly string[];
  /** The treaty being written, if one is. */
  readonly build?: Build;
  readonly diplomacy: DiplomacyPlace;
  /**
   * A message a host's report asked to be shown in its conversation, until it has been shown, looked
   * for twice in vain (it may not be in the log yet), or forgotten.
   */
  readonly jump?: { readonly channel: string; readonly id: string; readonly looks: number };
  /** The Manifest item open, and how many times one was asked for (so it is brought into view again). */
  readonly manifest: { readonly asked: number; readonly itemId?: ItemId };
  readonly talk: {
    /** The conversation the last talk was sent to, so a refusal can be said there. */
    readonly channel?: string;
    /** Talk was sent: a refusal of it is said from here on. */
    readonly sent: boolean;
    readonly turned?: TalkTurned;
  };
  readonly treaty: {
    /** A treaty command was sent: a refusal is said from here on. */
    readonly asked: boolean;
    readonly refused?: TreatyRefused;
  };
  readonly worldTab: WorldTab;
}

export interface UiPrefs {
  readonly chatSeen: ChatSeenBook;
  /** Undefined until the player chooses: the screen then follows the device's motion setting. */
  readonly manifestView?: ManifestViewMode;
}

export interface UiState {
  /** Where a player who left a game went: online play's games, for the guard to route to. */
  readonly afterGame?: "online";
  readonly prefs: UiPrefs;
  /** First prompts the players put away, by `<gameId>:<side>`: it shows once, on turn 1. */
  readonly putAway: readonly string[];
  readonly scope: UiScope;
  readonly view: UiView;
}

const list: DiplomacyPlace = { view: "list" };

export const freshView = (): UiView => ({
  amendedDrafts: [],
  diplomacy: list,
  manifest: { asked: 0 },
  talk: { sent: false },
  treaty: { asked: false },
  worldTab: DEFAULT_WORLD_TAB
});

export const initialUiState = (prefs: UiPrefs = { chatSeen: {} }): UiState => ({
  prefs,
  putAway: [],
  scope: { key: "", turn: undefined },
  view: freshView()
});

/** Games whose reading is kept on this device: the latest few. */
const keptGames = 12;

/** Where `scope` is a talk reply's: a reply that comes after the seat or turn has changed is not said to the next player. */
const sameScope = (a: UiScope, b: UiScope): boolean => a.key === b.key && a.turn === b.turn;

/** The state with some of the view replaced. (Immer's drafts do not take the treaty types' optional fields, so these reducers return a new state.) */
const withView = (state: UiState, view: Partial<UiView>): UiState => ({ ...state, view: { ...state.view, ...view } });

export const uiSlice = createSlice({
  name: "ui",
  initialState: initialUiState,
  reducers: {
    /** The game, the side at the screen or the turn changed. */
    uiScopeChanged(state, { payload }: PayloadAction<UiScope>): UiState | undefined {
      if (payload.key !== state.scope.key) return { ...state, scope: payload, view: freshView() };
      // A new turn starts at the list of sides, with no Manifest item open and nothing refused.
      if (payload.turn !== state.scope.turn) {
        state.view.diplomacy = list;
        state.view.manifest = { asked: state.view.manifest.asked };
        delete state.view.talk.turned;
      }
      state.scope = payload;
      return undefined;
    },
    worldTabChosen(state, { payload }: PayloadAction<WorldTab>) {
      state.view.worldTab = payload;
    },
    diplomacyOpened(state, { payload }: PayloadAction<DiplomacyPlace>) {
      state.view.diplomacy = payload;
    },
    /** The builder opens on this treaty. */
    builderOpened(state, { payload }: PayloadAction<Build>): UiState {
      return withView(state, { build: payload, diplomacy: { view: "build" } });
    },
    buildChanged(state, { payload }: PayloadAction<Build>): UiState {
      return withView(state, { build: payload });
    },
    /** The treaty was sent (or put down): the builder empties, and the tab goes on to `then`. */
    buildFinished(state, { payload }: PayloadAction<{ readonly amended?: string; readonly then: DiplomacyPlace }>) {
      const { amendedDrafts } = state.view;
      if (payload.amended !== undefined && !amendedDrafts.includes(payload.amended))
        amendedDrafts.push(payload.amended);
      delete state.view.build;
      state.view.diplomacy = payload.then;
    },
    /** Opens a conversation and asks it to bring a message into view. */
    messageJumpAsked(state, { payload }: PayloadAction<{ readonly channel: string; readonly id: string }>) {
      state.view.jump = { ...payload, looks: 2 };
      state.view.diplomacy = { id: payload.channel, view: "channel" };
    },
    /** The message was shown, or the player went elsewhere. */
    messageJumpDone(state) {
      delete state.view.jump;
    },
    /** The message was not in the log this time: one more look when the log changes, then give up. */
    messageJumpMissed(state) {
      const { jump } = state.view;
      if (jump === undefined) return;
      if (jump.looks <= 1) delete state.view.jump;
      else jump.looks -= 1;
    },
    treatyRefusalCleared(state) {
      delete state.view.treaty.refused;
    },
    manifestItemSelected(state, { payload }: PayloadAction<ItemId | undefined>) {
      state.view.manifest = { asked: state.view.manifest.asked, ...(payload === undefined ? {} : { itemId: payload }) };
    },
    /** Deep link: the item, selected and brought into view, on World's Manifest tab. */
    manifestItemOpened(state, { payload }: PayloadAction<ItemId>) {
      state.view.manifest = { asked: state.view.manifest.asked + 1, itemId: payload };
      state.view.worldTab = "manifest";
    },
    manifestViewChosen(state, { payload }: PayloadAction<ManifestViewMode>) {
      state.prefs.manifestView = payload;
    },
    /** Marks a conversation read up to a message number, for one game and seat. Never moves back. */
    chatSeen(
      state,
      { payload }: PayloadAction<{ readonly book: string; readonly channel: string; readonly upTo: number }>
    ) {
      const { book, channel, upTo } = payload;
      const all = state.prefs.chatSeen;
      if ((all[book]?.[channel] ?? 0) >= upTo) return;
      const { [book]: own, ...rest } = all;
      const older = Object.keys(rest).slice(Math.max(0, Object.keys(rest).length - (keptGames - 1)));
      state.prefs.chatSeen = {
        ...Object.fromEntries(older.map((id) => [id, rest[id] ?? {}])),
        [book]: { ...own, [channel]: upTo }
      };
    },
    /** Talk was sent to a conversation (undefined: a group made or left). */
    talkSent(state, { payload }: PayloadAction<string | undefined>) {
      state.view.talk = { sent: true, ...(payload === undefined ? {} : { channel: payload }) };
      delete state.view.treaty.refused;
    },
    /** An online host's answer to talk, said only if the seat and turn it was sent from are still on screen. */
    talkTurned(state, { payload }: PayloadAction<{ readonly scope: UiScope; readonly turned: TalkTurned }>) {
      if (sameScope(payload.scope, state.scope)) state.view.talk.turned = payload.turned;
    },
    talkCleared(state) {
      delete state.view.talk.turned;
    },
    /** The guard has taken the player where they went: a later link is routed by the session alone. */
    afterGameUsed(state) {
      delete state.afterGame;
    },
    promptPutAway(state, { payload }: PayloadAction<string>) {
      if (!state.putAway.includes(payload)) state.putAway.push(payload);
    }
  },
  extraReducers: (builder) => {
    const stay = (state: UiState): UiState => {
      const rest = { ...state };
      delete rest.afterGame;
      return rest;
    };
    builder
      .addCase(exitGame, (state, { payload }) =>
        payload === undefined ? stay(state) : { ...state, afterGame: payload.to }
      )
      .addCase(returnHome, stay)
      .addCase(openSetup, stay)
      .addCase(startGame, stay)
      .addCase(joinOnlineGame, stay)
      .addCase(sendTreatyCommand, (state) => {
        state.view.treaty = { asked: true };
      })
      // The local host's refusals; an online game's talk is answered through `talkTurned`.
      .addCase(commandRefused, (state, { payload }) => {
        const { refusal } = payload;
        const { talk, treaty } = state.view;
        if (refusal.code === "bad-chat") {
          if (talk.sent && "refusal" in refusal)
            talk.turned = {
              channel: talk.channel,
              code: (refusal as { readonly refusal: ChatRefusal }).refusal.code,
              kind: "chat",
              turn: payload.turnNumber
            };
          return;
        }
        if (talk.sent && (refusal.code === "turn-ended" || refusal.code === "wrong-turn"))
          talk.turned = { kind: "ended" };
        if (treaty.asked)
          treaty.refused =
            refusal.code === "bad-treaty" && "refusal" in refusal
              ? { kind: "treaty", refusal: (refusal as { readonly refusal: DiplomacyRefusal }).refusal }
              : { code: refusal.code, kind: "other" };
      });
  }
});

export const {
  afterGameUsed,
  builderOpened,
  buildChanged,
  buildFinished,
  chatSeen,
  diplomacyOpened,
  manifestItemOpened,
  manifestItemSelected,
  manifestViewChosen,
  messageJumpAsked,
  messageJumpMissed,
  messageJumpDone,
  promptPutAway,
  talkCleared,
  talkSent,
  talkTurned,
  treatyRefusalCleared,
  uiScopeChanged,
  worldTabChosen
} = uiSlice.actions;

/** The game and the side at the screen, read from the session. */
export function scopeOf(session: Session): UiScope {
  if (!isInGame(session)) return { key: "", turn: undefined };
  return { key: `${session.game.gameId}|${sessionViewer(session) ?? ""}`, turn: session.game.state.turnNumber };
}

/**
 * Tells the slice when the game, the side at the screen or the turn has changed: after every action,
 * and before one too, so a store made with a game already in it starts that game's view first.
 */
export const uiScopeMiddleware: Middleware<
  object,
  { readonly game: { readonly session: Session }; readonly ui: UiState }
> = (api) => (next) => (action) => {
  const follow = (): void => {
    const { game, ui } = api.getState();
    const scope = scopeOf(game.session);
    if (!sameScope(scope, ui.scope)) api.dispatch(uiScopeChanged(scope));
  };
  if (!uiScopeChanged.match(action)) follow();
  const result = next(action);
  follow();
  return result;
};

/** The message to bring into view in this conversation, if one was asked for here. */
export const jumpWanted = (view: UiView, channel: string): string | undefined =>
  view.jump?.channel === channel ? view.jump.id : undefined;

/** What a conversation's reading is kept under: the game and the seat. */
export const chatBook = (gameId: string, viewer: FactionId): string => `${gameId}|${viewer}`;

/** What was read, by `chatBook`. v1 was keyed another way; it is dropped on load, not read. */
const seenKey = "spanish-diplomacy.chat.seen.v2";
const oldSeenKey = "spanish-diplomacy.chat.seen.v1";
const viewKey = "spanish-diplomacy.manifest.view.v1";

type Storage = Pick<globalThis.Storage, "getItem" | "removeItem" | "setItem">;

/** The choices kept on this device. A store that will not open gives the defaults. */
export function storedUiPrefs(storage: () => Storage): UiPrefs {
  try {
    const store = storage();
    store.removeItem(oldSeenKey);
    const parsed: unknown = JSON.parse(store.getItem(seenKey) ?? "{}");
    const view = store.getItem(viewKey);
    return {
      chatSeen: typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as ChatSeenBook) : {},
      ...(view === "list" || view === "tree" ? { manifestView: view } : {})
    };
  } catch {
    return { chatSeen: {} };
  }
}

/** Keeps the choices on this device. A full or blocked store only means the dots and the view come back. */
export function keepUiPrefs(storage: () => Storage, prefs: UiPrefs): void {
  try {
    const store = storage();
    store.setItem(seenKey, JSON.stringify(prefs.chatSeen));
    if (prefs.manifestView !== undefined) store.setItem(viewKey, prefs.manifestView);
  } catch {
    // Nothing more to do: the page still shows what was chosen.
  }
}
