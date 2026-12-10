import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { withChat } from "../../../main/engine/chat/state";
import type { ChatChannel, ChatMessage, ChatState, FactionId, GameState } from "../../../main/engine/types";
import type { TurnSeen } from "../../../main/game/types";
import { DiplomacyProvider } from "../../../main/screens/diplomacy/context";
import ChatPlace from "../../../main/screens/diplomacy/chat/ChatPlace";
import { north, planningStore, republic, resetScreen, south, spainFull, started } from "../diplomacy/harness";

export {
  Live,
  LiveWith,
  inStore,
  north,
  planningStore,
  republic,
  resetScreen,
  sessionOf,
  south,
  spainFull,
  started,
  toScreen
} from "../diplomacy/harness";

export const resetAll = (): void => {
  localStorage.clear();
  resetScreen();
};

export const say = (author: FactionId, id: number, text: string, turn = 1): ChatMessage => ({
  author,
  body: text,
  id: String(id),
  kind: "say",
  turn
});

export const channelOf = (
  id: string,
  kind: ChatChannel["kind"],
  members: readonly FactionId[],
  messages: readonly ChatMessage[]
): ChatChannel => ({ id, kind, members, messages, next: messages.length + 1 });

/** A board with a chat holding these channels, mutes and reports. */
export function talking(
  channels: readonly ChatChannel[],
  extra: Partial<ChatState> = {},
  state: GameState = started()
): GameState {
  return withChat(state, { channels, mutes: [], reports: [], ...extra });
}

/** Another person's message at the table: the North is played by a person here. */
export const tableOfNorth = (state: GameState = started()): GameState =>
  talking([channelOf("table", "table", [], [say(north, 1, "Good day to every side.")])], {}, state);

/** The Republic planning, the North a second person and the South a computer. */
export const withPerson = (state: GameState, ready: readonly FactionId[] = []) =>
  planningStore(state, [], ready, [north]);

/** A conversation drawn straight from a context (no host's answers), for what only the screen decides: a statement that did not hold, a closed turn. */
export function renderChannel(
  id: string,
  state: GameState,
  options: { readonly act?: boolean; readonly history?: readonly TurnSeen[] } = {}
) {
  const store = planningStore(state);
  const context = {
    act: options.act ?? true,
    assignments: { [north]: "computer", [republic]: "local-human", [south]: "computer" } as const,
    committed: new Set<FactionId>(),
    gameId: "g",
    history: options.history ?? [],
    plan: [],
    scenario: spainFull,
    state,
    viewer: republic
  };
  return render(
    <Provider store={store}>
      <DiplomacyProvider value={context}>
        <ChatPlace place={{ id, view: "channel" }} />
      </DiplomacyProvider>
    </Provider>
  );
}
