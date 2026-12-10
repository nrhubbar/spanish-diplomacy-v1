// @vitest-environment jsdom
// chat-ui: the online port speaks the remote client's calls as this seat; online refusals are said in the conversation.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameClient } from "../../../main/game/client";
import { DiplomacyProvider } from "../../../main/screens/diplomacy/context";
import ChatPlace from "../../../main/screens/diplomacy/chat/ChatPlace";
import { onlinePort } from "../../../main/screens/diplomacy/chat/onlinePort";
import { ChatPortProvider } from "../../../main/screens/diplomacy/chat/port";
import { north, planningStore, republic, resetAll, south, spainFull, started } from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/chatScreen";
import "../../../main/i18n/en/hostRefusals";

beforeEach(resetAll);
afterEach(() => {
  cleanup();
  resetAll();
});

function clientWith(send: GameClient["chat"]["send"]): GameClient {
  const unused = vi.fn();
  return { advise: unused, chat: { clearReport: unused, reports: unused, send }, send: unused, subscribe: unused };
}

describe("the online port", () => {
  it("sends as the seat in the turn now", async () => {
    const send = vi.fn(() => Promise.resolve({ ok: true as const, value: {} }));
    const port = onlinePort(clientWith(send), republic, () => 4);
    expect(await port.send({ kind: "chat-mute", target: north })).toEqual({ ok: true });
    expect(send).toHaveBeenCalledWith({ factionId: republic, kind: "chat-mute", target: north, turnNumber: 4 });
  });

  it("passes a refusal on", async () => {
    const refusal = { code: "chat-limit", online: true } as const;
    const port = onlinePort(
      clientWith(() => Promise.resolve({ ok: false, refusal })),
      republic,
      () => 1
    );
    expect(await port.send({ kind: "chat-mute", target: north })).toEqual({ ok: false, refusal });
  });
});

describe("an online refusal", () => {
  function renderRefused(refusal: { code: string; online?: true; refusal?: { code: string } }) {
    const port = { send: () => Promise.resolve({ ok: false as const, refusal }) };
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
  }
  const speak = async (): Promise<void> => {
    await userEvent.type(screen.getByLabelText(t("chatScreen.composerLabel")), "Hello all");
    await userEvent.click(screen.getByRole("button", { name: t("chatScreen.send") }));
  };

  it("says an ended turn in the host's words", async () => {
    renderRefused({ code: "turn-ended", online: true });
    await speak();
    expect(await screen.findByRole("alert")).toHaveTextContent(t("hostRefusals.turnEnded"));
  });

  it("says another online reason in its own words", async () => {
    renderRefused({ code: "network", online: true });
    await speak();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("falls back to a plain line for a reason with no words", async () => {
    renderRefused({ code: "bad-response", online: true });
    await speak();
    expect(await screen.findByRole("alert")).toHaveTextContent(t("chatScreen.notSent"));
  });

  it("closes the conversation for a limit, as a local game does", async () => {
    renderRefused({ code: "bad-chat", refusal: { code: "too-many-messages" } });
    await speak();
    await waitFor(() => {
      expect(screen.getByLabelText(t("chatScreen.composerLabel"))).toBeDisabled();
    });
  });

  it("says a lost call in plain words", async () => {
    const port = { send: () => Promise.reject(new Error("down")) };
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
    await speak();
    expect(await screen.findByRole("alert")).toHaveTextContent(t("chatScreen.notSent"));
  });

  it("does not say a late refusal to the next seat", async () => {
    let answer: (reply: { ok: false; refusal: { code: string; online: true } }) => void = () => undefined;
    const port = {
      send: () =>
        new Promise<never>((resolve) => {
          answer = resolve as never;
        })
    };
    const base = {
      act: true,
      assignments: { [north]: "computer", [republic]: "local-human", [south]: "local-human" } as const,
      committed: new Set<never>(),
      gameId: "g",
      history: [],
      plan: [],
      scenario: spainFull,
      state: started()
    };
    const tree = (viewer: typeof republic) => (
      <Provider store={planningStore(started())}>
        <ChatPortProvider value={port}>
          <DiplomacyProvider value={{ ...base, viewer }}>
            <ChatPlace place={{ id: "table", view: "channel" }} />
          </DiplomacyProvider>
        </ChatPortProvider>
      </Provider>
    );
    const view = render(tree(republic));
    await speak();
    view.rerender(tree(south));
    answer({ ok: false, refusal: { code: "network", online: true } });
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
