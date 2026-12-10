// @vitest-environment jsdom
// chat-ui: a hosted game's port takes the talk; a refusal from it is said in the conversation.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DiplomacyProvider } from "../../../main/screens/diplomacy/context";
import ChatPlace from "../../../main/screens/diplomacy/chat/ChatPlace";
import { ChatPortProvider, type ChatPort, type ChatReply } from "../../../main/screens/diplomacy/chat/port";
import { north, planningStore, republic, resetAll, south, spainFull, started } from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/chatScreen";

beforeEach(resetAll);
afterEach(() => {
  cleanup();
  resetAll();
});

function renderWith(reply: ChatReply) {
  const send = vi.fn<ChatPort["send"]>(() => Promise.resolve(reply));
  const port: ChatPort = { send };
  const context = {
    act: true,
    assignments: { [north]: "computer", [republic]: "local-human", [south]: "computer" } as const,
    committed: new Set<never>(),
    gameId: "g",
    history: [],
    plan: [],
    scenario: spainFull,
    state: started(),
    viewer: republic
  };
  render(
    <Provider store={planningStore(started())}>
      <ChatPortProvider value={port}>
        <DiplomacyProvider value={context}>
          <ChatPlace place={{ id: "table", view: "channel" }} />
        </DiplomacyProvider>
      </ChatPortProvider>
    </Provider>
  );
  return send;
}

describe("a hosted game", () => {
  it("sends talk through the port, not the store", async () => {
    const send = renderWith({ ok: true });
    await userEvent.type(screen.getByLabelText(t("chatScreen.composerLabel")), "Hello all");
    await userEvent.click(screen.getByRole("button", { name: t("chatScreen.send") }));
    await waitFor(() => {
      expect(send).toHaveBeenCalledWith(expect.objectContaining({ kind: "chat-say", text: "Hello all" }));
    });
  });

  it("closes the conversation on the host's limit, said in its words", async () => {
    renderWith({ ok: false, refusal: { code: "bad-chat", refusal: { code: "too-many-messages" } } });
    await userEvent.type(screen.getByLabelText(t("chatScreen.composerLabel")), "Hello all");
    await userEvent.click(screen.getByRole("button", { name: t("chatScreen.send") }));
    await waitFor(() => {
      expect(screen.getByLabelText(t("chatScreen.composerLabel"))).toBeDisabled();
    });
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});
