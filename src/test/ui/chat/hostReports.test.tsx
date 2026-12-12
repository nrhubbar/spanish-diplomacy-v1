// @vitest-environment jsdom
// chat-ui: the host's reported messages: full details only where the host's seat can read, a bare line otherwise, Clear, and plain refusals.
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { onlinePort } from "../../../main/screens/diplomacy/chat/onlinePort";
import { HostReports } from "../../../main/screens/diplomacy/chat/HostReports";
import { ChatPortProvider, type ChatPort, type ChatReply } from "../../../main/screens/diplomacy/chat/port";
import { DiplomacyProvider } from "../../../main/screens/diplomacy/context";
import type { HostReport } from "../../../main/remote/wire";
import type { GameClient } from "../../../main/game/client";
import { type JSX } from "react";
import { useAppSelector } from "../../../main/hooks";
import ChatPlace from "../../../main/screens/diplomacy/chat/ChatPlace";
import {
  channelOf,
  north,
  planningStore,
  republic,
  resetAll,
  say,
  south,
  spainFull,
  started,
  talking
} from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/chatScreen";

beforeEach(resetAll);
afterEach(() => {
  cleanup();
  resetAll();
});

const full: HostReport = { by: north, channel: "table", handle: "h1", id: "4", reason: "abuse", turn: 2 };
const hidden: HostReport = { handle: "h2", turn: 3 };

function show(port: ChatPort | undefined) {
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
  return render(
    <Provider store={planningStore(started())}>
      <ChatPortProvider value={port}>
        <DiplomacyProvider value={context}>
          <HostReports />
        </DiplomacyProvider>
      </ChatPortProvider>
    </Provider>
  );
}
const hostPort = (
  reports: () => Promise<readonly HostReport[] | undefined>,
  clear: (handle: string) => Promise<ChatReply>
): ChatPort => ({ host: { clear, reports }, send: () => Promise.resolve({ ok: true }) });

describe("the host's reported messages", () => {
  it("shows nothing to anyone but a host with reports, and nothing in a local game", async () => {
    const view = show(undefined);
    expect(view.container).toBeEmptyDOMElement();
    view.unmount();
    const none = show({ send: () => Promise.resolve({ ok: true }) });
    expect(none.container).toBeEmptyDOMElement();
    none.unmount();
    const empty = show(
      hostPort(
        () => Promise.resolve([]),
        () => Promise.resolve({ ok: true })
      )
    );
    await Promise.resolve();
    expect(empty.container).toBeEmptyDOMElement();
  });

  it("gives the details of a conversation the host is in, and only a turn for the rest", async () => {
    show(
      hostPort(
        () => Promise.resolve([full, hidden]),
        () => Promise.resolve({ ok: true })
      )
    );
    expect(await screen.findByText(/reported a message in the table on turn 2: Abuse\./u)).toBeInTheDocument();
    expect(screen.getByText(t("chatScreen.reported.hidden", { turn: "3" }))).toBeInTheDocument();
  });

  it("clears a report by its handle", async () => {
    const clear = vi.fn(() => Promise.resolve<ChatReply>({ ok: true }));
    show(hostPort(() => Promise.resolve([full, hidden]), clear));
    await userEvent.click(
      await screen.findByRole("button", {
        name: t("chatScreen.reported.clearLabel", { count: "2", n: "2", turn: "3" })
      })
    );
    expect(clear).toHaveBeenCalledWith("h2");
    await waitFor(() => {
      expect(screen.queryByText(/not in was reported/u)).toBeNull();
    });
    expect(screen.getByText(/on turn 2/u)).toBeInTheDocument();
  });

  it("says each refusal plainly, and reads the list again", async () => {
    const reports = vi.fn(() => Promise.resolve([hidden]));
    const replies: ChatReply[] = [
      { ok: false, refusal: { code: "bad-chat", refusal: { code: "message-unknown" } } },
      { ok: false, refusal: { code: "not-host", online: true } },
      { ok: false, refusal: { code: "malformed", online: true } }
    ];
    show(hostPort(reports, () => Promise.resolve(replies.shift() ?? { ok: true })));
    const press = async (): Promise<void> => {
      await userEvent.click(
        await screen.findByRole("button", {
          name: t("chatScreen.reported.clearLabel", { count: "1", n: "1", turn: "3" })
        })
      );
    };
    await press();
    expect(await screen.findByRole("alert")).toHaveTextContent(t("chatScreen.reported.gone"));
    expect(reports.mock.calls.length).toBeGreaterThan(1);
    await press();
    await waitFor(() => {
      expect(screen.getByRole("alert")).not.toHaveTextContent("already gone");
    });
    await press();
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
  });

  it("says a lost call in plain words", async () => {
    show(
      hostPort(
        () => Promise.resolve([hidden]),
        () => Promise.reject(new Error("down"))
      )
    );
    await userEvent.click(
      await screen.findByRole("button", {
        name: t("chatScreen.reported.clearLabel", { count: "1", n: "1", turn: "3" })
      })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(t("chatScreen.notSent"));
  });
});

function Where(): JSX.Element {
  const place = useAppSelector((root) => root.ui.view.diplomacy);
  return place.view === "channel" ? <ChatPlace place={place} /> : <HostReports />;
}

describe("showing the message", () => {
  it("is offered on a full report only, and opens the conversation at the message", async () => {
    const scroll = vi.fn();
    const before = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scroll;
    onTestFinished(() => {
      HTMLElement.prototype.scrollIntoView = before;
    });
    const state = talking([channelOf("table", "table", [], [say(north, 3, "Early."), say(north, 4, "Late one.")])]);
    const context = {
      act: true,
      assignments: { [north]: "computer", [republic]: "local-human", [south]: "computer" } as const,
      committed: new Set<never>(),
      gameId: "g",
      history: [],
      plan: [],
      scenario: spainFull,
      state,
      viewer: republic
    };
    const port = hostPort(
      () => Promise.resolve([full, hidden]),
      () => Promise.resolve({ ok: true })
    );
    render(
      <Provider store={planningStore(state)}>
        <ChatPortProvider value={port}>
          <DiplomacyProvider value={context}>
            <Where />
          </DiplomacyProvider>
        </ChatPortProvider>
      </Provider>
    );
    const buttons = await screen.findAllByRole("button", {
      name: t("chatScreen.reported.showLabel", { count: "2", n: "1" })
    });
    expect(buttons).toHaveLength(1);
    await userEvent.click(buttons[0] as HTMLElement);
    await waitFor(() => {
      expect(scroll).toHaveBeenCalled();
    });
    expect(document.querySelector("[data-id='4']")).toHaveAttribute("data-flash");
    expect(document.querySelector("[data-id='3']")).not.toHaveAttribute("data-flash");
  });
});

describe("what the list guards against", () => {
  it("never brings back a row that was cleared while an older read was on its way", async () => {
    let late: (found: readonly HostReport[]) => void = () => undefined;
    const reports = vi
      .fn()
      .mockResolvedValueOnce([full, hidden])
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            late = resolve;
          })
      );
    const replies: ChatReply[] = [{ ok: false, refusal: { code: "not-host", online: true } }, { ok: true }];
    show(hostPort(reports, () => Promise.resolve(replies.shift() ?? { ok: true })));
    const clearIt = async (): Promise<void> => {
      await userEvent.click(
        await screen.findByRole("button", {
          name: t("chatScreen.reported.clearLabel", { count: "2", n: "2", turn: "3" })
        })
      );
    };
    await clearIt();
    await waitFor(() => {
      expect(reports).toHaveBeenCalledTimes(2);
    });
    await clearIt();
    await waitFor(() => {
      expect(screen.queryByText(/not in was reported/u)).toBeNull();
    });
    await act(async () => {
      late([full, hidden]);
      await Promise.resolve();
    });
    expect(screen.queryByText(/not in was reported/u)).toBeNull();
  });

  it("shows nothing of the last seat's reports to the next", async () => {
    const first = hostPort(
      () => Promise.resolve([full]),
      () => Promise.resolve({ ok: true })
    );
    const second = hostPort(
      () => new Promise(() => undefined),
      () => Promise.resolve({ ok: true })
    );
    const context = {
      act: true,
      assignments: { [north]: "computer", [republic]: "local-human", [south]: "local-human" } as const,
      committed: new Set<never>(),
      gameId: "g",
      history: [],
      plan: [],
      scenario: spainFull,
      state: started(),
      viewer: republic
    };
    const tree = (port: ChatPort) => (
      <Provider store={planningStore(started())}>
        <ChatPortProvider value={port}>
          <DiplomacyProvider value={context}>
            <HostReports />
          </DiplomacyProvider>
        </ChatPortProvider>
      </Provider>
    );
    const view = render(tree(first));
    expect(await screen.findByText(/reported a message in the table/u)).toBeInTheDocument();
    view.rerender(tree(second));
    expect(screen.queryByText(/reported a message in the table/u)).toBeNull();
  });

  it("offers Show on a full report only, and says an unknown reason as something else", async () => {
    const noId: HostReport = { by: north, channel: "table", handle: "h3", reason: "abuse", turn: 4 };
    const odd = { ...full, handle: "h4", reason: "boredom" } as unknown as HostReport;
    show(
      hostPort(
        () => Promise.resolve([noId, odd]),
        () => Promise.resolve({ ok: true })
      )
    );
    expect(await screen.findByText(/Something else\./u)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Show the message/u })).toHaveLength(1);
    expect(screen.getByText(t("chatScreen.reported.hidden", { turn: "4" }))).toBeInTheDocument();
  });

  it("moves the keyboard to the next row, then to the heading", async () => {
    show(
      hostPort(
        () => Promise.resolve([full, hidden]),
        () => Promise.resolve({ ok: true })
      )
    );
    await userEvent.click(
      await screen.findByRole("button", {
        name: t("chatScreen.reported.clearLabel", { count: "2", n: "1", turn: "2" })
      })
    );
    const last = await screen.findByRole("button", {
      name: t("chatScreen.reported.clearLabel", { count: "1", n: "1", turn: "3" })
    });
    await waitFor(() => {
      expect(last).toHaveFocus();
    });
    await userEvent.click(last);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: t("chatScreen.reported.heading") })).toHaveFocus();
    });
    expect(screen.getByText(t("chatScreen.reported.none"))).toBeInTheDocument();
  });
});

describe("the online port's host side", () => {
  const client = (
    reports: GameClient["chat"]["reports"],
    clearReport: GameClient["chat"]["clearReport"]
  ): GameClient => {
    const unused = vi.fn();
    return { advise: unused, chat: { clearReport, reports, send: unused }, send: unused, subscribe: unused };
  };

  it("is only there for the host", () => {
    expect(onlinePort(client(vi.fn(), vi.fn()), republic, () => 1).host).toBeUndefined();
    expect(onlinePort(client(vi.fn(), vi.fn()), republic, () => 1, true).host).toBeDefined();
  });

  it("reads the reports and clears by handle", async () => {
    const reports = vi
      .fn<GameClient["chat"]["reports"]>()
      .mockResolvedValueOnce({ ok: true, value: [hidden] })
      .mockResolvedValueOnce({ ok: false, refusal: { code: "network" } });
    const clearReport = vi.fn<GameClient["chat"]["clearReport"]>(() => Promise.resolve({ ok: true, value: [] }));
    const port = onlinePort(client(reports, clearReport), republic, () => 1, true);
    expect(await port.host?.reports()).toEqual([hidden]);
    expect(await port.host?.reports()).toBeUndefined();
    expect(await port.host?.clear("h2")).toEqual({ ok: true });
    expect(clearReport).toHaveBeenCalledWith("h2");
  });
});
