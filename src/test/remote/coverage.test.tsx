// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDevAuth } from "../../main/remote/devAuth";
import { browserPage } from "../../main/remote/page";
import { browserSocket } from "../../main/remote/socket";
import { useAuthState } from "../../main/remote/useAuth";
import { startLive } from "../../main/remote/live";
import { harness, lobby, north, republic, started } from "../server/http/harness";
import {
  fakeSockets,
  gid,
  handlerFetch,
  manualTimers,
  memoryStorage,
  player,
  tick,
  until,
  fakeTimeEachTest
} from "./support";

fakeTimeEachTest();

const refusals = (p: ReturnType<typeof player>) =>
  p.events.flatMap((event) => (event.kind === "refused" ? [event] : []));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the browser's own pieces", () => {
  it("useAuthState follows the sign-in", async () => {
    const auth = createDevAuth(memoryStorage());
    const seen: string[] = [];
    const Probe = () => {
      seen.push(useAuthState(auth).kind);
      return null;
    };
    render(<Probe />);
    await act(async () => {
      await auth.signIn("ana");
    });
    expect(seen).toEqual(["signed-out", "signed-in"]);
  });

  it("the page port listens for hidden, visible and online, and lets go", () => {
    const page = browserPage();
    const calls: string[] = [];
    const offs = [
      page.onHidden(() => calls.push("hidden")),
      page.onVisible(() => calls.push("visible")),
      page.onOnline(() => calls.push("online"))
    ];
    let state: DocumentVisibilityState = "hidden";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(page.visible()).toBe(false);
    state = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
    window.dispatchEvent(new Event("online"));
    expect(calls).toEqual(["hidden", "visible", "hidden", "online"]);
    expect(page.visible()).toBe(true);
    for (const off of offs) off();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(calls).toHaveLength(4);
  });

  it("browserSocket passes the socket's events on and sends text", () => {
    const made: FakeWebSocket[] = [];
    class FakeWebSocket extends EventTarget {
      closed = false;
      readonly sent: string[] = [];
      constructor(readonly url: string) {
        super();
        made.push(this);
      }
      close(): void {
        this.closed = true;
        this.dispatchEvent(new Event("close"));
      }
      send(text: string): void {
        this.sent.push(text);
      }
    }
    vi.stubGlobal("WebSocket", FakeWebSocket);
    const seen: string[] = [];
    const connection = browserSocket("wss://x/?token=t", {
      onClose: () => seen.push("close"),
      onMessage: (text) => seen.push(text),
      onOpen: () => seen.push("open")
    });
    const socket = made[0];
    socket?.dispatchEvent(new Event("open"));
    socket?.dispatchEvent(new MessageEvent("message", { data: "hello" }));
    socket?.dispatchEvent(new MessageEvent("message", { data: new ArrayBuffer(1) }));
    connection.send("ping");
    socket?.dispatchEvent(new Event("error"));
    expect(seen).toEqual(["open", "hello", "close"]);
    expect(socket?.sent).toEqual(["ping"]);
    connection.close();
    expect(socket?.closed).toBe(true);
  });
});

describe("live, at its edges", () => {
  it("stopped while the token is still being fetched, it opens nothing", async () => {
    const sockets = fakeSockets();
    let give: ((header: string) => void) | undefined;
    const auth = {
      ...createDevAuth(memoryStorage()),
      header: () =>
        new Promise<string | undefined>((resolve) => {
          give = resolve;
        })
    };
    const live = startLive({
      auth,
      check: () => undefined,
      gameId: "g",
      held: () => 0,
      makeSocket: sockets.factory,
      socketUrl: "wss://s",
      timers: manualTimers().timers
    });
    live.stop();
    give?.("Dev ana");
    await tick();
    expect(sockets.all).toHaveLength(0);
  });

  it("retries later when there is no token yet", async () => {
    const sockets = fakeSockets();
    const clock = manualTimers();
    const token: { value?: string } = {};
    const auth = { ...createDevAuth(memoryStorage()), header: () => Promise.resolve(token.value) };
    const live = startLive({
      auth,
      check: () => undefined,
      gameId: "g",
      held: () => 0,
      makeSocket: sockets.factory,
      socketUrl: "wss://s",
      timers: clock.timers
    });
    await tick();
    expect(sockets.all).toHaveLength(0);
    token.value = "Dev ana";
    for (let guard = 0; guard < 6 && sockets.all.length === 0; guard += 1) {
      clock.run();
      await tick(2);
    }
    expect(sockets.all).toHaveLength(1);
    live.stop();
  });
});

describe("the client, at its edges", () => {
  it("pages through ListTurns, and keeps what it has when a page fails", async () => {
    const h = harness();
    const { gameId } = await started(h);
    // Two resolved turns.
    for (const turn of [1, 2]) {
      await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: turn });
      await h.call("bea", "StopSeat", { factionId: north, gameId, revision: 0, turnNumber: turn });
    }
    const real = handlerFetch(h).fetch;
    let page = 0;
    let failing = false;
    const fetching = (async (input, init) => {
      const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!target.endsWith("/ListTurns")) return real(input, init);
      if (failing) return new Response(JSON.stringify({ code: "internal" }), { status: 500 });
      const reply = await real(input, { ...init, body: JSON.stringify({ gameId }) });
      const body = (await reply.json()) as { turns: unknown[] };
      page += 1;
      return new Response(
        JSON.stringify({
          turns: body.turns.slice(page - 1, page),
          ...(page < body.turns.length ? { nextToken: `n${String(page)}` } : {})
        }),
        { status: 200 }
      );
    }) as typeof fetch;
    const ana = player(h, "ana", { fetch: fetching });
    await ana.client.online.open(gid(gameId));
    expect(
      ana
        .views()
        .at(-1)
        ?.history.map((turn) => turn.turnNumber)
    ).toEqual([1, 2]);
    failing = true;
    ana.client.send({ gameId: gid(gameId), kind: "expire", turnNumber: 3 });
    await tick();
    const second = player(h, "ana", { fetch: fetching });
    await second.client.online.open(gid(gameId));
    expect(second.views().at(-1)?.history).toEqual([]);
  });

  it("says why when the turn cannot be fetched, and when a seat cannot be opened or stopped", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const real = handlerFetch(h).fetch;
    let refuse: string | undefined;
    const fetching = (async (input, init) => {
      const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      return refuse !== undefined && target.endsWith(`/${refuse}`)
        ? new Response(JSON.stringify({ code: "not-your-seat" }), { status: 403 })
        : real(input, init);
    }) as typeof fetch;
    const ana = player(h, "ana", { fetch: fetching });
    refuse = "GetTurn";
    await ana.client.online.open(gid(gameId));
    expect(refusals(ana)[0]?.refusal).toMatchObject({ code: "not-your-seat" });
    refuse = undefined;
    await ana.client.online.open(gid(gameId));
    refuse = "StartSeat";
    ana.client.send({
      command: { factionId: republic, kind: "open", turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => refusals(ana).length === 2);
    refuse = "StopSeat";
    ana.client.send({
      command: { factionId: republic, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => refusals(ana).length === 3);
    refuse = "StopGame";
    ana.client.send({
      command: { factionId: republic, kind: "pause", turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => refusals(ana).length === 4);
    ana.client.send({ gameId: gid(gameId), kind: "leave" });
    ana.client.send({ gameId: gid("other"), kind: "leave" });
  });

  it("a look that finds the game switched says nothing, and a person with several seats names the one opened", async () => {
    const h = harness();
    const lobbyGame = await lobby(h);
    await h.call("ana", "AssociateSeat", { factionId: north, gameId: lobbyGame.gameId });
    await h.call("ana", "StartGame", { gameId: lobbyGame.gameId });
    const other = await started(h);
    const fetched = handlerFetch(h);
    const ana = player(h, "ana", { fetch: fetched.fetch });
    await ana.client.online.open(gid(lobbyGame.gameId));
    expect(ana.views().at(-1)?.viewer).toBeUndefined();
    ana.client.send({
      command: { factionId: north, kind: "open", turnNumber: 1 },
      gameId: gid(lobbyGame.gameId),
      kind: "game"
    });
    await until(() => ana.views().at(-1)?.viewer === north);
    expect(
      (fetched.calls.list.filter((call) => call.action === "GetTurn").at(-1)?.body as { factionId?: string }).factionId
    ).toBe(north);
    // A look still on its way when another game is opened does not touch the new one.
    const looking = ana.client.online.open(gid(other.gameId));
    ana.client.send({ gameId: gid(lobbyGame.gameId), kind: "expire", turnNumber: 1 });
    await looking;
    await tick();
    expect(ana.views().at(-1)?.gameId).toBe(other.gameId);
  });
});
