import { describe, expect, it } from "vitest";
import { hostRefusalText } from "../../main/presentation/words/hostRefusals";
import { onlineRefusalCodes } from "../../main/game/client";
import { harness, lobby, north, republic, started } from "../server/http/harness";
import { scenario } from "../server/fixtures";
import { airWorld } from "../diplomacy/fixture";
import { addressOf, faction, fakeSockets, gid, handlerFetch, player, until, fakeTimeEachTest } from "./support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/remote";

fakeTimeEachTest();

const ok = <T>(result: { ok: true; value: T } | { ok: false; refusal: unknown }): T => {
  if (!result.ok) throw new Error(JSON.stringify(result.refusal));
  return result.value;
};
const latest = (p: ReturnType<typeof player>) => p.views().at(-1);

describe("two players, one game, through the real handlers", () => {
  it("creates, joins by invite code, starts, saves, ends the turn, and both see the report", async () => {
    const h = harness();
    const sockets = { ana: fakeSockets(), bea: fakeSockets() };
    const ana = player(h, "ana", { sockets: sockets.ana.factory, socketUrl: "wss://socket.test" });
    const bea = player(h, "bea", { sockets: sockets.bea.factory, socketUrl: "wss://socket.test" });

    const made = ok(await ana.client.online.create({ scenarioId: scenario.id, timerMinutes: 0 }));
    expect(made).toMatchObject({ host: true, status: "LOBBY" });
    expect(made.inviteCode).toBeDefined();
    const listed = ok(await ana.client.online.list());
    expect(listed.map((game) => game.gameId)).toEqual([made.gameId]);

    // Bea finds it by the invite code, and takes the north.
    const found = ok(await bea.client.online.find({ inviteCode: made.inviteCode ?? "" }));
    expect(found.gameId).toBe(made.gameId);
    expect(found.seats.find((seat) => seat.factionId === north)?.holder).toBe("OPEN");
    const joined = ok(await bea.client.online.takeSeat(made.gameId, north, made.inviteCode));
    expect(joined.seats.find((seat) => seat.factionId === north)).toMatchObject({ holder: "PERSON", mine: true });

    // Ana opens the lobby and sees it fill; starting it brings both to turn 1.
    ok(await ana.client.online.open(made.gameId));
    expect(ana.views()).toHaveLength(0);
    ok(await bea.client.online.open(made.gameId));
    ok(await bea.client.online.setReady(made.gameId, true));
    ok(await ana.client.online.start(made.gameId));
    expect(latest(ana)).toMatchObject({ seats: [republic], status: "planning", viewer: republic });
    expect(latest(ana)?.assignments).toMatchObject({ [republic]: "local-human", [north]: "online-human" });
    // Ana's open game keeps its socket; the waits for the game to be made and started closed theirs.
    const anaSocket = () => sockets.ana.all.find((socket) => !socket.closed());
    anaSocket()?.open();
    sockets.bea.all[0]?.open();
    sockets.bea.all[0]?.message({
      gameId: made.gameId,
      kind: "started",
      turnNumber: 1,
      type: "game-changed",
      version: 99
    });
    await until(() => latest(bea) !== undefined);
    expect(latest(bea)).toMatchObject({ seats: [north], viewer: north });
    expect(latest(bea)?.state.turnNumber).toBe(1);

    // Ana's orders are autosaved; ending her turn saves once more and stops her seat.
    ana.client.send({
      command: { factionId: republic, kind: "save-orders", orders: [], revision: 1, turnNumber: 1 },
      gameId: made.gameId,
      kind: "game"
    });
    await until(() =>
      h.store
        .loadGame(made.gameId as never, { now: h.clock.now, turns: "none" })
        .then((stored) => stored?.record.orders[republic]?.revision === 1)
    );
    ana.client.send({
      command: { factionId: republic, kind: "end-turn", orders: [], revision: 2, turnNumber: 1 },
      gameId: made.gameId,
      kind: "game"
    });
    await until(() => latest(ana)?.ready.includes(republic));
    expect(latest(ana)?.state.turnNumber).toBe(1);

    // Bea ends hers: the turn resolves, and her view is turn 2 with its report.
    bea.client.send({
      command: { factionId: north, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 },
      gameId: made.gameId,
      kind: "game"
    });
    await until(() => latest(bea)?.state.turnNumber === 2);
    expect(latest(bea)?.report?.turnNumber).toBe(1);
    expect(latest(bea)?.history.map((turn) => turn.turnNumber)).toEqual([1]);

    // Ana is told by the socket, and fetches once: GetGame, then GetTurn.
    anaSocket()?.message({
      gameId: made.gameId,
      kind: "resolved",
      turnNumber: 2,
      type: "game-changed",
      version: 1000
    });
    await until(() => latest(ana)?.state.turnNumber === 2);
    expect(latest(ana)?.report?.turnNumber).toBe(1);
    expect(ana.games.at(-1)?.turnNumber).toBe(2);
    expect(ana.events.filter((event) => event.kind === "refused")).toEqual([]);
  });

  it("refuses a command for a game it is not watching", async () => {
    const h = harness();
    const ana = player(h, "ana");
    ana.client.send({
      command: { factionId: republic, kind: "open", turnNumber: 1 },
      gameId: gid("nope"),
      kind: "game"
    });
    await until(() => ana.events.length > 0);
    expect(ana.events[0]).toEqual({ kind: "refused", refusal: { code: "unknown-game", online: true } });
    ana.client.send({ assignments: {}, kind: "create", scenarioId: scenario.id, timerMinutes: 0 });
    expect(ana.events[1]).toEqual({ kind: "refused", refusal: { code: "unknown-action", online: true } });
    ana.client.send({ gameId: gid("nope"), kind: "advance", turnNumber: 1 });
    ana.client.send({ gameId: gid("nope"), kind: "expire", turnNumber: 1 });
    ana.client.send({ gameId: gid("nope"), kind: "leave" });
  });
});

describe("asking the host to look", () => {
  it("is a look at the game as the server holds it, for advance as for expire", async () => {
    const h = harness();
    const { gameId } = await lobby(h);
    const line = handlerFetch(h);
    const ana = player(h, "ana", { fetch: line.fetch });
    ok(await ana.client.online.open(gid(gameId)));
    const before = line.calls.count("GetGame");
    ana.client.send({ gameId: gid(gameId), kind: "advance", turnNumber: 1 });
    await until(() => line.calls.count("GetGame") === before + 1);
    ana.client.send({ gameId: gid(gameId), kind: "expire", turnNumber: 1 });
    await until(() => line.calls.count("GetGame") === before + 2);
    ana.client.dispose();
  });
});

describe("a seat that is opened, and the host's controls", () => {
  it("opens a seat, pauses and resumes, and the stop reason reaches the refusal", async () => {
    const h = harness();
    const { gameId } = await lobby(h);
    const ana = player(h, "ana");
    ok(await ana.client.online.open(gid(gameId)));
    ok(await ana.client.online.start(gid(gameId)));
    expect(latest(ana)?.pausable).toBe(true);
    ana.client.send({
      command: { factionId: republic, kind: "open", turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => ana.views().length >= 2);
    ana.client.send({
      command: { factionId: republic, kind: "pause", turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => latest(ana)?.status === "stopped");
    expect(ana.games.at(-1)).toMatchObject({ reason: "host", status: "STOPPED" });
    // A save while paused is refused, with the reason the game stopped.
    ana.client.send({
      command: { factionId: republic, kind: "save-orders", orders: [], revision: 1, turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => ana.events.some((event) => event.kind === "refused"));
    const refusal = ana.events.flatMap((event) => (event.kind === "refused" ? [event.refusal] : []))[0];
    expect(refusal).toEqual({ code: "game-stopped", online: true, reason: "host" });
    expect(hostRefusalText(refusal ?? { code: "x" })).toMatch(/paused/u);
    ana.client.send({
      command: { factionId: republic, kind: "resume", turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => latest(ana)?.status === "planning");
  });

  it("asks for a computer's seat, and the host answers", async () => {
    const h = harness();
    const { gameId, inviteCode } = await started(h);
    const id = gid(gameId);
    const cara = player(h, "cara");
    const ana = player(h, "ana");
    // A stranger cannot tell the game exists without its code.
    expect(await cara.client.online.find({ gameId: id })).toEqual({ ok: false, refusal: { code: "unknown-game" } });
    const asked = ok(await cara.client.online.requestSeat(id, faction("south"), inviteCode));
    expect(asked.seats.find((seat) => seat.factionId === "south")?.requested).toBe(true);
    ok(await ana.client.online.open(id));
    const approved = ok(await ana.client.online.answerSeatRequest(id, faction("south"), true));
    expect(approved.seats.find((seat) => seat.factionId === "south")).toMatchObject({ holder: "PERSON", mine: false });
    expect(ana.games.at(-1)?.seats.find((seat) => seat.factionId === "south")?.holder).toBe("PERSON");
    const again = await ana.client.online.answerSeatRequest(id, faction("south"), true);
    expect(again).toEqual({ ok: false, refusal: { code: "no-request" } });
  });
});

describe("the lobby", () => {
  it("takes and gives back a seat, deletes a lobby and stops watching it", async () => {
    const h = harness();
    const made = await lobby(h);
    const id = gid(made.gameId);
    const ana = player(h, "ana");
    const bea = player(h, "bea");
    ok(await bea.client.online.takeSeat(id, north, made.inviteCode));
    const left = ok(await bea.client.online.leaveSeat(id, north));
    expect(left.seats.find((seat) => seat.factionId === north)?.holder).toBe("OPEN");
    ok(await ana.client.online.open(id));
    expect(ok(await ana.client.online.deleteGame(id))).toBe(id);
    expect((await ana.client.online.open(id)).ok).toBe(false);
    expect(await ana.client.online.deleteGame(id)).toEqual({ ok: false, refusal: { code: "unknown-game" } });
    ana.client.dispose();
  });

  it("readies, switches side with move, and talks to the table of a lobby", async () => {
    const h = harness({ scenario: airWorld() });
    const made = await lobby(h);
    const id = gid(made.gameId);
    const ana = player(h, "ana");
    const bea = player(h, "bea");
    const south = faction("south");
    ok(await bea.client.online.takeSeat(id, north, made.inviteCode));
    const ready = ok(await bea.client.online.setReady(id, true));
    expect(ready.seats.find((seat) => seat.factionId === north)).toMatchObject({ host: false, ready: true });
    expect(ready.seats.find((seat) => seat.factionId === republic)).toMatchObject({ host: true, ready: false });
    expect(await ana.client.online.start(id)).toMatchObject({ ok: true });
    const again = ok(await bea.client.online.find({ gameId: id }));
    expect(again.status).toBe("PLAYING");
    // A second lobby: a person switches side, and the old one is open and nobody is ready.
    const other = await lobby(h);
    const oid = gid(other.gameId);
    ok(await bea.client.online.takeSeat(oid, north, other.inviteCode));
    ok(await bea.client.online.setReady(oid, true));
    const moved = ok(await bea.client.online.takeSeat(oid, south, undefined, { move: true }));
    expect(moved.seats.map((seat) => [seat.holder, seat.ready])).toEqual([
      ["PERSON", false],
      ["OPEN", false],
      ["PERSON", false]
    ]);
    expect(await ana.client.online.start(oid)).toEqual({ ok: false, refusal: { code: "not-ready" } });
    // Talk: a line goes in as the side, and both sides read it back, each as themselves.
    expect(ok(await bea.client.online.lobbyChat(oid, south))).toEqual([]);
    const said = ok(await bea.client.online.sayInLobby(oid, south, 1, "Good evening."));
    expect(said).toEqual([{ author: south, id: expect.any(String) as string, mine: true, text: "Good evening." }]);
    expect(ok(await ana.client.online.lobbyChat(oid, republic))).toMatchObject([{ author: south, mine: false }]);
    expect(await bea.client.online.sayInLobby(oid, north, 1, "Not mine.")).toEqual({
      ok: false,
      refusal: { code: "not-your-seat" }
    });
    expect(await ana.client.online.lobbyChat(gid("g-unknown"), republic)).toMatchObject({ ok: false });
    expect(hostRefusalText({ code: "not-ready", online: true })).toBe(t("remote.notReady"));
  });

  it("lists every page of the player's games", async () => {
    const h = harness();
    const ana = player(h, "ana");
    await lobby(h);
    await lobby(h);
    expect(ok(await ana.client.online.list())).toHaveLength(2);
    // The server answers one game at a time: the client follows the token to the end.
    let page = 0;
    const real = handlerFetch(h).fetch;
    const paged = player(h, "ana", {
      fetch: async (input, init) => {
        const reply = await real(input, { ...init, body: "{}" });
        if (!addressOf(input).endsWith("ListGames")) return reply;
        const body = (await reply.json()) as { games: unknown[] };
        page += 1;
        return new Response(
          JSON.stringify({
            games: body.games.slice(page - 1, page),
            ...(page < body.games.length ? { nextToken: `t${String(page)}` } : {})
          }),
          { status: 200 }
        );
      }
    });
    expect(ok(await paged.client.online.list())).toHaveLength(2);
  });
});

describe("every refusal has words", () => {
  it("says something plain for each online code", () => {
    for (const code of onlineRefusalCodes) {
      const text = hostRefusalText({ code, online: true });
      expect(text, code).toBeDefined();
      expect(text, code).not.toMatch(/[a-z]+-[a-z]+/u);
    }
    // The local host's quiet codes stay quiet for a local game.
    expect(hostRefusalText({ code: "not-your-seat" })).toBeUndefined();
    for (const reason of ["host", "idle", "needs-version"])
      expect(hostRefusalText({ code: "game-stopped", online: true, reason })).toBeTruthy();
    expect(
      new Set(
        ["host", "idle", "needs-version"].map((reason) =>
          hostRefusalText({ code: "game-stopped", online: true, reason })
        )
      ).size
    ).toBe(3);
  });
});

describe("display names, through the real handlers", () => {
  it("reads and sets a name, says why one is refused, and carries names on the seats and the host", async () => {
    const h = harness();
    const ana = player(h, "ana");
    const bea = player(h, "bea");
    expect(ok(await ana.client.online.profile())).toEqual({});
    expect(ok(await ana.client.online.setName(" Ana  Lopez "))).toBe("Ana Lopez");
    expect(ok(await ana.client.online.profile())).toEqual({ name: "Ana Lopez" });
    expect(await bea.client.online.setName("ana lopez")).toEqual({ ok: false, refusal: { code: "name-taken" } });
    expect(await bea.client.online.setName("x")).toEqual({ ok: false, refusal: { code: "name-invalid" } });
    expect(await bea.client.online.setName("Big Shit")).toEqual({ ok: false, refusal: { code: "name-blocked" } });

    const made = ok(await ana.client.online.create({ scenarioId: scenario.id, timerMinutes: 0 }));
    const seen = ok(await bea.client.online.find({ inviteCode: made.inviteCode ?? "" }));
    expect(seen.hostName).toBe("Ana Lopez");
    expect(seen.seats.find((seat) => seat.factionId === republic)?.name).toBe("Ana Lopez");
    expect(seen.seats.find((seat) => seat.factionId === north)?.name).toBeUndefined();
  });
});
