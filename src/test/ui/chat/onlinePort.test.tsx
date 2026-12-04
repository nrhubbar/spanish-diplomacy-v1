// chat-ui: the online port speaks the remote client's calls as this seat; online refusals are said in the conversation.
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteClient } from "../../../main/remote/client";
import { DiplomacyProvider } from "../../../main/screens/diplomacy/context";
import ChatPlace from "../../../main/screens/diplomacy/chat/ChatPlace";
import { onlinePort } from "../../../main/screens/diplomacy/chat/onlinePort";
import { ChatPortProvider } from "../../../main/screens/diplomacy/chat/port";
import { north, planningStore, republic, resetAll, south, spainFull, started } from "./harness";

beforeEach(resetAll);
afterEach(() => { cleanup(); resetAll(); });

const body = { clauses: [], lifetime: 3, parties: [republic, south] } as never;

function clientWith(parts: { advise?: unknown; read?: unknown; send?: unknown }): RemoteClient {
  return { chat: { read: parts.read ?? vi.fn(), send: parts.send ?? vi.fn() }, diplomacy: { advise: parts.advise ?? vi.fn() } } as unknown as RemoteClient;
}

describe("the online port", () => {
  it("sends as the seat in the turn now", async () => {
    const send = vi.fn(() => Promise.resolve({ ok: true, value: {} }));
    const port = onlinePort(clientWith({ send }), republic, () => 4);
    expect(await port.send({ kind: "chat-mute", target: north })).toEqual({ ok: true });
    expect(send).toHaveBeenCalledWith({ factionId: republic, kind: "chat-mute", target: north, turnNumber: 4 });
  });

  it("passes a refusal on, reads the channels, and brings advice back in the local shape", async () => {
    const refusal = { code: "chat-limit", online: true };
    const read = vi.fn().mockResolvedValueOnce({ ok: true, value: { chat: { channels: [{ id: "table" }] } } }).mockResolvedValueOnce({ ok: false, refusal });
    const advise = vi.fn().mockResolvedValueOnce({ ok: true, value: [] }).mockResolvedValueOnce({ ok: false, refusal });
    const port = onlinePort(clientWith({ advise, read, send: vi.fn(() => Promise.resolve({ ok: false, refusal })) }), republic, () => 1);
    expect(await port.send({ kind: "chat-mute", target: north })).toEqual({ ok: false, refusal });
    expect(await port.read()).toEqual([{ id: "table" }]);
    expect(await port.read()).toEqual([]);
    expect(await port.advise?.(republic, body)).toEqual({ advice: [], ok: true });
    expect(await port.advise?.(republic, body)).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
  });
});

describe("an online refusal", () => {
  function renderRefused(refusal: { code: string; online?: true }) {
    const port = { read: () => Promise.resolve([]), send: () => Promise.resolve({ ok: false as const, refusal }) };
    const context = { act: true, assignments: { [north]: "computer", [republic]: "local-human", [south]: "computer" } as const, committed: new Set<never>(), gameId: "g", history: [], plan: [], scenario: spainFull, state: started(), viewer: republic };
    render(<Provider store={planningStore(started())}><ChatPortProvider value={port}><DiplomacyProvider value={context}><ChatPlace place={{ id: "table", view: "channel" }} /></DiplomacyProvider></ChatPortProvider></Provider>);
  }
  const speak = async (): Promise<void> => {
    await userEvent.type(screen.getByLabelText("Write a message"), "Hello all");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
  };

  it("says an ended turn in the host's words", async () => {
    renderRefused({ code: "turn-ended", online: true });
    await speak();
    expect(await screen.findByRole("alert")).toHaveTextContent("Your turn has already ended.");
  });

  it("says another online reason in its own words", async () => {
    renderRefused({ code: "network", online: true });
    await speak();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
