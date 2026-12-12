import { createECDH, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { codes } from "../support/codes";
import { actionNames, cast, codeOf, expectShape, type Player } from "../support/driver";
import {
  allGames,
  europe,
  expectRefusal,
  getGame,
  openLobby,
  playTurn,
  soloGame,
  spain,
  startTable,
  turnOf,
  type Table
} from "../support/game";
import { z } from "zod";
import { codesSeen } from "../support/recorder";
import {
  createdReply,
  currentTurnReply,
  deletedReply,
  gameReply,
  gamesReply,
  ordersReply,
  pastTurnReply,
  refusalSchema,
  treatyReply,
  turnsReply,
  unchangedReply
} from "../support/schemas";
import { currentTarget } from "../support/target";

/** The drafts people made: a computer seat drafts treaties of its own at the start of each turn. */
const humans = <Draft extends { readonly author: string }>(
  diplomacy: { readonly drafts?: readonly Draft[] } | undefined
): readonly Draft[] => (diplomacy?.drafts ?? []).filter((draft) => draft.author !== "south");

/**
 * The contract: every action's happy path, and every refusal code a caller can provoke, with its
 * exact HTTP status; then the transport rules (method, JSON, size, sign-in). The last test fails
 * if a code in the table (support/codes.ts) was never provoked here.
 */
const target = currentTarget();
const dev = target.kind === "dev";
const enough = target.capabilities.maxActors >= 3;
/** Codes provoked in another suite (the fast clock; the talk suite, `chat.api.ts`; the names suite, `names.api.ts`). */
const elsewhere = new Set(["bad-chat", "chat-limit", "deadline-passed", "name-invalid", "name-blocked", "name-taken"]);
/** On a deployed stage API Gateway answers these before any code runs, with no code in the body. */
const gatewayOnly = new Set(["unauthorized", "unknown-action"]);

const unknownGame = "g-000000000000000000000000";
const sign = (turnNumber: number, factionId: string, gameId: string) => ({ factionId, gameId, turnNumber });

describe.skipIf(!enough)("contract", () => {
  let ana: Player;
  let bea: Player;
  let dan: Player;
  /** ana (republic) and bea (north) are in; south is open. Never started. */
  let lobby: Table;
  /** ana and bea playing turn 1; south is a computer. */
  let live: Table;
  /** ana alone, playing. */
  let solo: Table;

  beforeAll(async () => {
    [ana, bea, dan] = cast(target, "contract", ["ana", "bea", "dan"]) as [Player, Player, Player];
    lobby = await openLobby(ana, spain, [{ factionId: "north", player: bea }], "republic");
    live = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    solo = await soloGame(ana);
  }, 60_000);
  afterAll(async () => {
    await ana.deleteGame({ gameId: lobby.gameId });
  });

  describe("sign-in and transport", () => {
    it("refuses a call with no token, or a token that is not one, with 401", async () => {
      for (const authorization of [
        null,
        "",
        "garbage",
        "Bearer",
        "Bearer not.a.token",
        "Basic YTpi",
        "Dev",
        "Dev !!"
      ]) {
        const reply = await ana.raw({ authorization, body: "{}", path: "/ListGames" });
        expect(reply.status, `Authorization: ${String(authorization)}`).toBe(401);
        if (!dev) expectRefusal(reply, "unauthorized", 401);
      }
    });

    it("refuses an unknown action", async () => {
      for (const path of ["/NoSuchAction", "/listgames", "/ListGames/", "/", "/ListGames/extra"]) {
        const reply = await ana.raw({ body: "{}", path });
        expect([404, 405], path).toContain(reply.status);
        if (!dev) expectRefusal(reply, "unknown-action", 404);
      }
    });

    it("answers any method but POST with 405 (or the gateway's own refusal)", async () => {
      for (const method of ["GET", "PUT", "DELETE", "PATCH"]) {
        const reply = await ana.raw({ method, path: "/ListGames", ...(method === "GET" ? {} : { body: "{}" }) });
        expect([404, 405], method).toContain(reply.status);
        if (!dev) expectRefusal(reply, "unknown-action", 405);
      }
    });

    it("refuses a body that is not JSON, or not an object, as malformed (400)", async () => {
      for (const body of ["{not json", '{"a":', "undefined", "[]", '"text"', "42", "true"]) {
        expectRefusal(await ana.raw({ body, path: "/ListGames" }), "malformed", 400);
      }
      // Nothing, or null, is an empty object: fine for an action that needs nothing.
      expect((await ana.raw({ body: "", path: "/ListGames" })).status).toBe(200);
      expect((await ana.raw({ body: "null", path: "/ListGames" })).status).toBe(200);
    });

    it("refuses a body over 512 KB with 413", async () => {
      const big = JSON.stringify({ pad: "x".repeat(600 * 1024) });
      expectRefusal(await ana.raw({ body: big, path: "/ListGames" }), "malformed", 413);
    });

    it("drops unknown keys and takes who you are from the token only", async () => {
      const made = expectShape(
        await ana.call("CreateGame", {
          playerId: "someone-else",
          hostId: "someone-else",
          host: false,
          scenarioId: spain,
          timerMinutes: 0
        }),
        createdReply
      ).game;
      expect(made.host).toBe(true);
      expect(expectShape(await dan.getGame({ gameId: made.gameId }), refusalSchema, 404).code).toBe("unknown-game");
      expect((await ana.deleteGame({ gameId: made.gameId })).status).toBe(200);
    });

    it("sends JSON with no-store caching", async () => {
      const reply = await fetch(`${target.baseUrl}/ListGames`, {
        body: "{}",
        headers: { authorization: await ana.authorization(), "content-type": "application/json" },
        method: "POST"
      });
      expect(reply.headers.get("content-type")).toMatch(/application\/json/u);
      expect(reply.headers.get("cache-control")).toBe("no-store");
      await reply.arrayBuffer();
    });
  });

  describe("every action names itself", () => {
    it("has the 16 actions of the contract", () => {
      expect(actionNames).toHaveLength(16);
      for (const name of actionNames)
        expect(
          typeof (ana as unknown as Record<string, unknown>)[name.charAt(0).toLowerCase() + name.slice(1)],
          name
        ).toBe("function");
    });
  });

  describe("CreateGame", () => {
    it("makes a lobby the caller hosts, with their seat taken, the rest open, and an invite code", async () => {
      const game = expectShape(await ana.createGame({ scenarioId: spain, timerMinutes: 0 }), gameReply).game;
      expect(game).toMatchObject({
        host: true,
        scenarioId: spain,
        status: "LOBBY",
        timerMinutes: 0,
        turnNumber: 1,
        version: 1
      });
      expect(game.inviteCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/u);
      expect(game.seats.map((seat) => [seat.factionId, seat.holder, seat.mine])).toEqual([
        ["republic", "PERSON", true],
        ["north", "OPEN", false],
        ["south", "OPEN", false]
      ]);
      await ana.deleteGame({ gameId: game.gameId });
    });
    it("takes any faction and every online timer", async () => {
      for (const [factionId, timerMinutes] of [
        ["south", 10],
        ["north", 30],
        ["republic", 1440],
        ["republic", 4320]
      ] as const) {
        const game = expectShape(await ana.createGame({ factionId, scenarioId: spain, timerMinutes }), gameReply).game;
        expect(game.timerMinutes).toBe(timerMinutes);
        expect(game.seats.find((seat) => seat.mine)?.factionId).toBe(factionId);
        await ana.deleteGame({ gameId: game.gameId });
      }
    });
    it("refuses what is not a game as malformed", async () => {
      for (const body of [
        {},
        { scenarioId: spain },
        { timerMinutes: 0 },
        { scenarioId: "no-such-scenario", timerMinutes: 0 },
        { scenarioId: spain, timerMinutes: 5 },
        { scenarioId: spain, timerMinutes: -10 },
        { scenarioId: spain, timerMinutes: "10" },
        { factionId: "no-such-faction", scenarioId: spain, timerMinutes: 0 },
        { scenarioId: 7, timerMinutes: 0 }
      ]) {
        expectRefusal(await ana.call("CreateGame", body), "malformed", 400);
      }
    });
  });

  describe("GetGame", () => {
    it("shows a game to its host and to a seat holder, and the invite code to both", async () => {
      const mine = expectShape(await ana.getGame({ gameId: lobby.gameId }), gameReply).game;
      const theirs = expectShape(await bea.getGame({ gameId: lobby.gameId }), gameReply).game;
      expect(mine).toMatchObject({ host: true, inviteCode: lobby.inviteCode });
      expect(theirs).toMatchObject({ host: false, inviteCode: lobby.inviteCode });
      expect(theirs.seats.map((seat) => seat.mine)).toEqual([false, true, false]);
    });
    it("answers unchanged for the version you already have", async () => {
      const game = expectShape(await ana.getGame({ gameId: lobby.gameId }), gameReply).game;
      expect(
        expectShape(await ana.getGame({ gameId: lobby.gameId, knownVersion: game.version }), unchangedReply)
      ).toEqual({ unchanged: true, version: game.version });
      expectShape(await ana.getGame({ gameId: lobby.gameId, knownVersion: game.version - 1 }), gameReply);
    });
    it("finds a game by invite code for someone with no seat, without showing them the code", async () => {
      const found = expectShape(await dan.getGame({ inviteCode: lobby.inviteCode }), gameReply).game;
      expect(found).toMatchObject({ gameId: lobby.gameId, host: false });
      expect(found.inviteCode).toBeUndefined();
      // Typed from a phone: lower case, spaces, a dash.
      const typed = `${lobby.inviteCode.slice(0, 4)}-${lobby.inviteCode.slice(4)}`.toLowerCase();
      expect(expectShape(await dan.getGame({ inviteCode: typed }), gameReply).game.gameId).toBe(lobby.gameId);
    });
    it("shows a stranger nothing: unknown-game, whether or not the game exists", async () => {
      expectRefusal(await dan.getGame({ gameId: lobby.gameId }), "unknown-game");
      expectRefusal(await dan.getGame({ gameId: unknownGame }), "unknown-game");
      expectRefusal(await dan.getGame({ inviteCode: "ZZZZZZZZ" }), "unknown-game");
    });
    it("refuses a call that names no game, or a bad version, as malformed", async () => {
      for (const body of [
        {},
        { knownVersion: 1 },
        { gameId: "" },
        { gameId: 12 },
        { gameId: lobby.gameId, knownVersion: -1 },
        { gameId: lobby.gameId, knownVersion: 1.5 }
      ]) {
        expectRefusal(await ana.call("GetGame", body), "malformed", 400);
      }
    });
  });

  describe("ListGames", () => {
    it("lists the caller's games and not a stranger's", async () => {
      const page = expectShape(await ana.listGames(), gamesReply);
      const ids = page.games.map((game) => game.gameId);
      expect(ids).toContain(lobby.gameId);
      expect(ids).toContain(live.gameId);
      const bea2 = expectShape(await bea.listGames(), gamesReply).games.map((game) => game.gameId);
      expect(bea2).toContain(live.gameId);
      if (!dev) expect(expectShape(await dan.listGames(), gamesReply).games).toEqual([]);
      else
        expect(expectShape(await dan.listGames(), gamesReply).games.map((game) => game.gameId)).not.toContain(
          lobby.gameId
        );
    });
    it("refuses a page token that is not one as malformed", async () => {
      for (const nextToken of ["not-a-token", "!!!", "e30"]) {
        const reply = await ana.listGames({ nextToken });
        expect([200, 400], nextToken).toContain(reply.status);
        if (reply.status === 400) expectRefusal(reply, "malformed", 400);
      }
      expectRefusal(await ana.call("ListGames", { nextToken: 5 }), "malformed", 400);
      expectRefusal(await ana.call("ListGames", { nextToken: "x".repeat(401) }), "malformed", 400);
    });
  });

  describe("StartGame, StopGame, DeleteGame", () => {
    it("lets only the host start a lobby; a repeat is fine", async () => {
      const own = await openLobby(ana, spain, [{ factionId: "north", player: bea }], "republic");
      expectRefusal(await bea.startGame({ gameId: own.gameId }), "not-host");
      expectRefusal(await dan.startGame({ gameId: own.gameId }), "unknown-game");
      expectRefusal(await ana.startGame({ gameId: own.gameId }), "not-ready");
      expectShape(await bea.readySeat({ gameId: own.gameId, ready: true }), gameReply);
      const started = expectShape(await ana.startGame({ gameId: own.gameId }), gameReply).game;
      expect(started).toMatchObject({ status: "PLAYING", turnNumber: 1 });
      expect(started.seats.map((seat) => seat.holder)).toEqual(["PERSON", "PERSON", "COMPUTER"]);
      expect(started.seats.filter((seat) => seat.planning).map((seat) => seat.factionId)).toEqual([
        "republic",
        "north"
      ]);
      expectShape(await ana.startGame({ gameId: own.gameId }), gameReply);
      expectRefusal(await ana.startGame({ gameId: unknownGame }), "unknown-game");
      expectRefusal(await ana.call("StartGame", {}), "malformed");
    });
    it("pauses a game only for a host who is its only person, and resumes it", async () => {
      expectRefusal(await ana.stopGame({ gameId: lobby.gameId }), "not-started");
      expectRefusal(await ana.stopGame({ gameId: live.gameId }), "cannot-pause");
      expectRefusal(await bea.stopGame({ gameId: live.gameId }), "not-host");
      expectRefusal(await dan.stopGame({ gameId: live.gameId }), "unknown-game");
      const stopped = expectShape(await ana.stopGame({ gameId: solo.gameId }), gameReply).game;
      expect(stopped).toMatchObject({ reason: "host", status: "STOPPED" });
      expectShape(await ana.stopGame({ gameId: solo.gameId }), gameReply);
      expectRefusal(await ana.startSeat({ ...sign(1, "republic", solo.gameId) }), "game-stopped");
      expectRefusal(
        await ana.createOrders({ ...sign(1, "republic", solo.gameId), orders: [], revision: 1 }),
        "game-stopped"
      );
      expectRefusal(await ana.stopSeat({ ...sign(1, "republic", solo.gameId), revision: 0 }), "game-stopped");
      const resumed = expectShape(await ana.startGame({ gameId: solo.gameId }), gameReply).game;
      expect(resumed.status).toBe("PLAYING");
      expect(resumed.reason).toBeUndefined();
    });
    it("deletes a lobby, only for its host; a started game cannot be deleted", async () => {
      const own = await openLobby(ana, spain, [{ factionId: "north", player: bea }], "republic");
      expectRefusal(await bea.deleteGame({ gameId: own.gameId }), "not-host");
      expectRefusal(await dan.deleteGame({ gameId: own.gameId }), "unknown-game");
      expect(expectShape(await ana.deleteGame({ gameId: own.gameId }), deletedReply)).toEqual({ gameId: own.gameId });
      expectRefusal(await ana.getGame({ gameId: own.gameId }), "unknown-game");
      expectRefusal(await ana.deleteGame({ gameId: own.gameId }), "unknown-game");
      expectRefusal(await ana.deleteGame({ gameId: live.gameId }), "not-lobby");
    });
  });

  describe("AssociateSeat and DisassociateSeat", () => {
    it("takes an open seat with the invite code, and a repeat is fine", async () => {
      const own = await openLobby(ana, spain, [], "republic");
      const joined = expectShape(
        await bea.associateSeat({ factionId: "north", gameId: own.gameId, inviteCode: own.inviteCode }),
        gameReply
      ).game;
      expect(joined.seats.map((seat) => seat.holder)).toEqual(["PERSON", "PERSON", "OPEN"]);
      expectShape(await bea.associateSeat({ factionId: "north", gameId: own.gameId }), gameReply);
      expectRefusal(
        await dan.associateSeat({ factionId: "north", gameId: own.gameId, inviteCode: own.inviteCode }),
        "seat-taken"
      );
      expectRefusal(await dan.associateSeat({ factionId: "south", gameId: own.gameId }), "unknown-game");
      expectRefusal(
        await dan.associateSeat({ factionId: "south", gameId: own.gameId, inviteCode: "ZZZZZZZZ" }),
        "unknown-game"
      );
      expectRefusal(await bea.associateSeat({ factionId: "nowhere", gameId: own.gameId }), "unknown-seat");
      expectRefusal(await bea.call("AssociateSeat", { gameId: own.gameId }), "malformed");
      await ana.deleteGame({ gameId: own.gameId });
    });
    it("gives a seat back: the holder or the host, nobody else", async () => {
      const own = await openLobby(
        ana,
        spain,
        [
          { factionId: "north", player: bea },
          { factionId: "south", player: dan }
        ],
        "republic"
      );
      expectRefusal(await dan.disassociateSeat({ factionId: "north", gameId: own.gameId }), "not-your-seat");
      expectRefusal(await bea.disassociateSeat({ factionId: "nowhere", gameId: own.gameId }), "unknown-seat");
      const freed = expectShape(await bea.disassociateSeat({ factionId: "north", gameId: own.gameId }), gameReply).game;
      expect(freed.seats.map((seat) => seat.holder)).toEqual(["PERSON", "OPEN", "PERSON"]);
      // Having given the seat up, bea is a stranger to the game: asking again is unknown-game, not a repeat that is fine.
      expectRefusal(await bea.disassociateSeat({ factionId: "north", gameId: own.gameId }), "unknown-game");
      const hostFreed = expectShape(
        await ana.disassociateSeat({ factionId: "south", gameId: own.gameId }),
        gameReply
      ).game;
      expect(hostFreed.seats.map((seat) => seat.holder)).toEqual(["PERSON", "OPEN", "OPEN"]);
      // Whoever gave up their seat no longer sees the game.
      expectRefusal(await dan.getGame({ gameId: own.gameId }), "unknown-game");
      await ana.deleteGame({ gameId: own.gameId });
    });
    it("takes and gives seats in a lobby only", async () => {
      expectRefusal(await bea.associateSeat({ factionId: "south", gameId: live.gameId }), "not-lobby");
      expectRefusal(await bea.disassociateSeat({ factionId: "north", gameId: live.gameId }), "not-lobby");
    });
  });

  describe("StartSeat, CreateOrders, StopSeat", () => {
    it("refuses seat actions in a lobby as not-started", async () => {
      expectRefusal(await ana.startSeat(sign(1, "republic", lobby.gameId)), "not-started");
      expectRefusal(
        await ana.createOrders({ ...sign(1, "republic", lobby.gameId), orders: [], revision: 1 }),
        "not-started"
      );
      expectRefusal(await ana.stopSeat({ ...sign(1, "republic", lobby.gameId), revision: 0 }), "not-started");
      expectRefusal(await ana.getTurn({ gameId: lobby.gameId, turnNumber: 1 }), "not-started");
    });

    it("opens a seat, saves orders by revision, and ends the turn", async () => {
      const game = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
      expectShape(await ana.startSeat(sign(1, "republic", game.gameId)), gameReply);
      expectShape(await ana.startSeat(sign(1, "republic", game.gameId)), gameReply);
      const turn = await turnOf(ana, game.gameId, "republic", 1);
      expect(turn.orders).toEqual({ orders: [], revision: 0 });
      const saved = expectShape(
        await ana.createOrders({ ...sign(1, "republic", game.gameId), orders: [], revision: 1 }),
        ordersReply
      ).orders;
      expect(saved).toEqual({ ended: false, orders: [], revision: 1 });
      // Not ended yet: a wrong revision is wrong-revision; the right one ends the turn.
      expectRefusal(await ana.stopSeat({ ...sign(1, "republic", game.gameId), revision: 7 }), "wrong-revision");
      const ended = expectShape(
        await ana.stopSeat({ ...sign(1, "republic", game.gameId), revision: 1 }),
        gameReply
      ).game;
      expect(ended.seats.find((seat) => seat.factionId === "republic")?.planning).toBe(false);
      expect(ended.turnNumber).toBe(1);
      // A repeat of End Turn is fine; saving after it is turn-ended.
      expectShape(await ana.stopSeat({ ...sign(1, "republic", game.gameId), revision: 1 }), gameReply);
      expectRefusal(
        await ana.createOrders({ ...sign(1, "republic", game.gameId), orders: [], revision: 2 }),
        "turn-ended"
      );
      expectRefusal(await ana.startSeat(sign(1, "republic", game.gameId)), "turn-ended");
    });

    it("takes End Turn back with StartSeat reopen, tied to its revision and limited to five a turn", async () => {
      const game = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
      let revision = 0;
      for (let round = 0; round < 5; round += 1) {
        expectShape(await ana.stopSeat({ ...sign(1, "republic", game.gameId), revision }), gameReply);
        expectRefusal(
          await ana.startSeat({ ...sign(1, "republic", game.gameId), reopen: true, revision: revision + 7 }),
          "wrong-revision"
        );
        expectShape(await ana.startSeat({ ...sign(1, "republic", game.gameId), reopen: true, revision }), gameReply);
        revision += 1;
      }
      expectShape(await ana.stopSeat({ ...sign(1, "republic", game.gameId), revision }), gameReply);
      expectRefusal(
        await ana.startSeat({ ...sign(1, "republic", game.gameId), reopen: true, revision }),
        "too-many-changes"
      );
    });

    it("refuses the wrong turn, someone else's seat, and a seat that does not exist", async () => {
      for (const turnNumber of [0, 2, 99]) {
        expectRefusal(await ana.startSeat(sign(turnNumber, "republic", live.gameId)), "wrong-turn");
        expectRefusal(
          await ana.createOrders({ ...sign(turnNumber, "republic", live.gameId), orders: [], revision: 1 }),
          "wrong-turn"
        );
        expectRefusal(await ana.stopSeat({ ...sign(turnNumber, "republic", live.gameId), revision: 0 }), "wrong-turn");
      }
      for (const factionId of ["north", "south", "nowhere"]) {
        expectRefusal(await ana.startSeat(sign(1, factionId, live.gameId)), "not-your-seat");
        expectRefusal(
          await ana.createOrders({ ...sign(1, factionId, live.gameId), orders: [], revision: 1 }),
          "not-your-seat"
        );
        expectRefusal(await ana.stopSeat({ ...sign(1, factionId, live.gameId), revision: 0 }), "not-your-seat");
      }
      expectRefusal(await dan.startSeat(sign(1, "republic", live.gameId)), "unknown-game");
      expectRefusal(
        await dan.createOrders({ ...sign(1, "republic", live.gameId), orders: [], revision: 1 }),
        "unknown-game"
      );
    });

    it("refuses orders the board does not allow with bad-orders and a reason", async () => {
      const game = await startTable(ana, spain, [], "republic");
      const unit = Object.values((await turnOf(ana, game.gameId, "republic", 1)).board.units).find(
        (candidate) => candidate.factionId === "republic"
      );
      if (unit === undefined) throw new Error("no unit");
      const move = (over: Record<string, unknown>) => ({
        factionId: "republic",
        from: unit.territoryId,
        kind: "move",
        to: "madrid",
        unitId: unit.id,
        ...over
      });
      let revision = 0;
      const bad = async (orders: readonly unknown[], reason?: string) => {
        revision += 1;
        const reply = await ana.createOrders({ ...sign(1, "republic", game.gameId), orders, revision });
        expectRefusal(reply, "bad-orders");
        if (reason !== undefined) expect(expectShape(reply, refusalSchema, 409).refusal?.code).toBe(reason);
        revision -= 1; // refused: nothing saved, the revision is free again
      };
      await bad([move({ unitId: "no-such-unit" })], "unknown-unit");
      await bad([move({ to: "no-such-place" })]);
      await bad([move({ to: "galicia" })], "not-connected");
      await bad([move({ factionId: "north" })]);
      await bad([move({}), move({})]);
      // Shapes the parser throws out are malformed, not bad-orders.
      for (const orders of [
        [{ kind: "teleport", factionId: "republic" }],
        [{ kind: "move" }],
        ["move"],
        [null],
        [{ kind: "move", factionId: "republic", unitId: 5 }]
      ]) {
        expectRefusal(
          await ana.createOrders({ ...sign(1, "republic", game.gameId), orders, revision: 1 }),
          "malformed",
          400
        );
      }
      for (const body of [
        { orders: "none", revision: 1 },
        { orders: [], revision: -1 },
        { orders: [], revision: 1.5 },
        { orders: [] },
        { revision: 1 },
        { orders: new Array(601).fill(null), revision: 1 }
      ]) {
        expectRefusal(
          await ana.call("CreateOrders", { ...sign(1, "republic", game.gameId), ...body }),
          "malformed",
          400
        );
      }
    });

    it("refuses a save that is not newer than the saved revision, and returns the saved copy to its owner", async () => {
      const game = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
      const one = expectShape(
        await ana.createOrders({ ...sign(1, "republic", game.gameId), orders: [], revision: 5 }),
        ordersReply
      ).orders;
      expect(one.revision).toBe(5);
      for (const revision of [5, 4, 0]) {
        const reply = await ana.createOrders({ ...sign(1, "republic", game.gameId), orders: [], revision });
        expectRefusal(reply, "stale-revision");
        expect(expectShape(reply, refusalSchema, 409).saved).toEqual({ ended: false, orders: [], revision: 5 });
      }
      expectShape(
        await ana.createOrders({ ...sign(1, "republic", game.gameId), orders: [], revision: 6 }),
        ordersReply
      );
    });
  });

  describe("GetTurn and ListTurns", () => {
    it("shows a seat its own turn: the board, its saved orders, who is ready, and the clock when timed", async () => {
      const turn = expectShape(
        await ana.getTurn({ factionId: "republic", gameId: live.gameId, turnNumber: 1 }),
        currentTurnReply
      ).turn;
      expect(turn).toMatchObject({ planning: true, turnNumber: 1 });
      expect(turn.ready).toEqual(["south"]);
      expect(turn.board.units).toBeTypeOf("object");
      expect(Object.values(turn.board.units).some((unit) => unit.factionId === "republic")).toBe(true);
      // One seat: the faction may be left out.
      expect(
        expectShape(await bea.getTurn({ gameId: live.gameId, turnNumber: 1 }), currentTurnReply).turn.orders
      ).toEqual({ orders: [], revision: 0 });
    });
    it("refuses another seat's view, a turn not yet played, and a game not seen", async () => {
      expectRefusal(await ana.getTurn({ factionId: "north", gameId: live.gameId, turnNumber: 1 }), "not-your-seat");
      expectRefusal(await ana.getTurn({ factionId: "nowhere", gameId: live.gameId, turnNumber: 1 }), "not-your-seat");
      for (const turnNumber of [0, 2, 1000])
        expectRefusal(await ana.getTurn({ gameId: live.gameId, turnNumber }), "wrong-turn");
      expectRefusal(await dan.getTurn({ gameId: live.gameId, turnNumber: 1 }), "unknown-game");
      expectRefusal(await ana.listTurns({ factionId: "north", gameId: live.gameId }), "not-your-seat");
      expectRefusal(await dan.listTurns({ gameId: live.gameId }), "unknown-game");
      for (const body of [
        { gameId: live.gameId },
        { gameId: live.gameId, turnNumber: -1 },
        { gameId: live.gameId, turnNumber: "1" },
        { turnNumber: 1 }
      ])
        expectRefusal(await ana.call("GetTurn", body), "malformed", 400);
      expectRefusal(await ana.call("ListTurns", {}), "malformed", 400);
    });
    it("shows past turns, singly and in pages of ten", async () => {
      // A long game: Europe, played by one passive person, 11 turns. The seed keeps it from ending early on a victory;
      // if it ever did (a different board or dice), there is nothing to page and the test ends here.
      const own = await soloGame(ana, europe, "france", "pages");
      expect(expectShape(await ana.listTurns({ gameId: own.gameId }), turnsReply)).toEqual({ turns: [] });
      const seat = { factionId: "france", player: ana };
      for (let turn = 1; turn <= 11; turn += 1) {
        await playTurn(own, [seat], turn, { empty: ["france"], mayEnd: true });
        if ((await getGame(ana, own.gameId)).status === "ENDED") {
          expect(target.capabilities.seeds, "seed 'pages' no longer keeps this game going; pick another").toBe(false);
          return;
        }
      }
      const first = expectShape(await ana.listTurns({ factionId: "france", gameId: own.gameId }), turnsReply);
      expect(first.turns.map((turn) => turn.turnNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(first.nextToken).toBeTypeOf("string");
      const second = expectShape(
        await ana.listTurns({
          factionId: "france",
          gameId: own.gameId,
          ...(first.nextToken === undefined ? {} : { nextToken: first.nextToken })
        }),
        turnsReply
      );
      expect(second.turns.map((turn) => turn.turnNumber)).toEqual([11]);
      expect(second.nextToken).toBeUndefined();
      const past = expectShape(await ana.getTurn({ gameId: own.gameId, turnNumber: 3 }), pastTurnReply).turn;
      expect(past).toMatchObject({ turnNumber: 3 });
      expect(past.outcomes).toEqual(first.turns[2]?.outcomes);
      expect(
        expectShape(await ana.getTurn({ gameId: own.gameId, turnNumber: 11 }), pastTurnReply).turn.report?.turnNumber
      ).toBe(11);
      for (const nextToken of [
        "garbage",
        Buffer.from("0").toString("base64url"),
        Buffer.from("-4").toString("base64url"),
        Buffer.from("x").toString("base64url")
      ]) {
        expectRefusal(await ana.listTurns({ gameId: own.gameId, nextToken }), "malformed", 400);
      }
    });
  });

  describe("a game that has ended", () => {
    it("is read-only: every action that would change it is game-ended, and its last turn names the victory", async () => {
      // A person who never sends loses in the end, whatever the dice: Spain's passive republic ends by turn 30 (measured over 30 games).
      const own = await soloGame(ana, spain, "republic");
      const seat = { factionId: "republic", player: ana };
      let over = false;
      for (let turn = 1; turn <= 80 && !over; turn += 1) {
        await playTurn(own, [seat], turn, { empty: ["republic"], mayEnd: true });
        over = (await getGame(ana, own.gameId)).status === "ENDED";
      }
      expect(over, "the game never ended in 80 turns").toBe(true);
      const ended = await getGame(ana, own.gameId);
      expect(
        ended.seats.some((item) => item.planning),
        "nobody is planning in a finished game"
      ).toBe(false);
      expect(ended.deadline).toBeUndefined();
      expect((await allGames(ana)).find((game) => game.gameId === own.gameId)?.status).toBe("ENDED");
      const turn = ended.turnNumber;
      const last = expectShape(await ana.getTurn({ gameId: own.gameId, turnNumber: turn }), currentTurnReply).turn;
      expect(last.planning).toBe(false);
      expect(last.report?.["victory"], "the report names the victory").toMatchObject({
        factionIds: expect.any(Array) as unknown
      });
      for (const [name, reply] of [
        ["StartGame", await ana.startGame({ gameId: own.gameId })],
        ["StopGame", await ana.stopGame({ gameId: own.gameId })],
        ["StartSeat", await ana.startSeat(sign(turn, "republic", own.gameId))],
        ["CreateOrders", await ana.createOrders({ ...sign(turn, "republic", own.gameId), orders: [], revision: 99 })],
        ["StopSeat", await ana.stopSeat({ ...sign(turn, "republic", own.gameId), revision: 0 })],
        [
          "AssociateSeat",
          await bea.associateSeat({ factionId: "north", gameId: own.gameId, inviteCode: own.inviteCode })
        ],
        ["DisassociateSeat", await ana.disassociateSeat({ factionId: "republic", gameId: own.gameId })],
        ["RequestSeat", await bea.requestSeat({ factionId: "north", gameId: own.gameId, inviteCode: own.inviteCode })],
        ["ApproveSeat", await ana.approveSeat({ factionId: "north", gameId: own.gameId })]
      ] as const) {
        expect(codeOf(reply), name).toBe("game-ended");
        expectRefusal(reply, "game-ended");
      }
      expectRefusal(await ana.deleteGame({ gameId: own.gameId }), "not-lobby");
      expect(
        expectShape(await ana.listTurns({ factionId: "republic", gameId: own.gameId }), turnsReply).turns.length
      ).toBeGreaterThan(0);
    });
  });

  describe("RequestSeat and ApproveSeat", () => {
    let game: Table;
    beforeAll(async () => {
      game = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    });

    it("refuses a request in a lobby, for a human seat, or for a seat that does not exist", async () => {
      expectRefusal(
        await dan.requestSeat({ factionId: "south", gameId: lobby.gameId, inviteCode: lobby.inviteCode }),
        "in-lobby"
      );
      expectRefusal(
        await dan.requestSeat({ factionId: "north", gameId: game.gameId, inviteCode: game.inviteCode }),
        "seat-taken"
      );
      expectRefusal(
        await dan.requestSeat({ factionId: "nowhere", gameId: game.gameId, inviteCode: game.inviteCode }),
        "unknown-seat"
      );
      expectRefusal(await dan.requestSeat({ factionId: "south", gameId: game.gameId }), "unknown-game");
      expectRefusal(await dan.call("RequestSeat", { gameId: game.gameId }), "malformed", 400);
    });
    it("lets one person ask for a computer seat, the host see it, and a second be told to wait", async () => {
      const asked = expectShape(
        await dan.requestSeat({ factionId: "south", gameId: game.gameId, inviteCode: game.inviteCode }),
        gameReply
      ).game;
      expect(asked.seats.find((seat) => seat.factionId === "south")).toMatchObject({
        holder: "COMPUTER",
        requested: true
      });
      expectShape(
        await dan.requestSeat({ factionId: "south", gameId: game.gameId, inviteCode: game.inviteCode }),
        gameReply
      );
      expectRefusal(await bea.requestSeat({ factionId: "south", gameId: game.gameId }), "request-pending");
      // The host sees every request; another player does not see this one.
      expect(
        expectShape(await ana.getGame({ gameId: game.gameId }), gameReply).game.seats.find(
          (seat) => seat.factionId === "south"
        )?.requested
      ).toBe(true);
      expect(
        expectShape(await bea.getGame({ gameId: game.gameId }), gameReply).game.seats.find(
          (seat) => seat.factionId === "south"
        )?.requested
      ).toBeUndefined();
    });
    it("lets only the host answer: refuse, then ask again and approve", async () => {
      expectRefusal(await bea.approveSeat({ approve: true, factionId: "south", gameId: game.gameId }), "not-host");
      expectRefusal(await ana.approveSeat({ factionId: "nowhere", gameId: game.gameId }), "unknown-seat");
      expectRefusal(await ana.approveSeat({ factionId: "north", gameId: game.gameId }), "no-request");
      const declined = expectShape(
        await ana.approveSeat({ approve: false, factionId: "south", gameId: game.gameId }),
        gameReply
      ).game;
      expect(declined.seats.find((seat) => seat.factionId === "south")).toMatchObject({ holder: "COMPUTER" });
      expectRefusal(await ana.approveSeat({ approve: false, factionId: "south", gameId: game.gameId }), "no-request");
      expectShape(
        await dan.requestSeat({ factionId: "south", gameId: game.gameId, inviteCode: game.inviteCode }),
        gameReply
      );
      const approved = expectShape(await ana.approveSeat({ factionId: "south", gameId: game.gameId }), gameReply).game;
      expect(approved.seats.find((seat) => seat.factionId === "south")).toMatchObject({ holder: "PERSON" });
      // The new holder is a member now, and plays from the computer's draft at revision 0.
      expect(
        expectShape(await dan.getTurn({ gameId: game.gameId, turnNumber: 1 }), currentTurnReply).turn.orders?.revision
      ).toBe(0);
      expectRefusal(await dan.requestSeat({ factionId: "south", gameId: game.gameId }), "seat-taken");
    });
  });

  describe("CreatePushSubscription and DeletePushSubscription", () => {
    /** What a browser hands over: a push-service address and the keys of its subscription. */
    const device = (id: string): { endpoint: string; keys: { auth: string; p256dh: string } } => {
      const ecdh = createECDH("prime256v1");
      ecdh.generateKeys();
      return {
        endpoint: `https://fcm.googleapis.com/fcm/send/${id}-${randomBytes(6).toString("hex")}`,
        keys: { auth: randomBytes(16).toString("base64url"), p256dh: ecdh.getPublicKey().toString("base64url") }
      };
    };

    it("stores a subscription, takes the same one again, and forgets it (also when it was never there)", async () => {
      const phone = device("a");
      expect(expectShape(await bea.createPushSubscription(phone), z.object({ ok: z.literal(true) })).ok).toBe(true);
      expect((await bea.createPushSubscription(phone)).status).toBe(200);
      expect((await bea.deletePushSubscription({ endpoint: phone.endpoint })).status).toBe(200);
      expect((await bea.deletePushSubscription({ endpoint: phone.endpoint })).status).toBe(200);
    });

    it("holds at most five subscriptions a person; another person has their own five", async () => {
      const phones = Array.from({ length: 6 }, (_unused, index) => device(`cap${String(index)}`));
      for (const phone of phones.slice(0, 5)) expect((await dan.createPushSubscription(phone)).status).toBe(200);
      expectRefusal(await dan.createPushSubscription(phones[5] as ReturnType<typeof device>), "too-many-subscriptions");
      expect((await ana.createPushSubscription(phones[5] as ReturnType<typeof device>)).status).toBe(200);
      // Taking the same one again is not a sixth; and a place frees when one is deleted.
      expect((await dan.createPushSubscription(phones[0] as ReturnType<typeof device>)).status).toBe(200);
      await dan.deletePushSubscription({ endpoint: (phones[0] as ReturnType<typeof device>).endpoint });
      expect((await dan.createPushSubscription(phones[5] as ReturnType<typeof device>)).status).toBe(200);
      for (const phone of phones) {
        await dan.deletePushSubscription({ endpoint: phone.endpoint });
        await ana.deletePushSubscription({ endpoint: phone.endpoint });
      }
    });

    it("refuses an address outside the known push services, and keys that are not keys", async () => {
      const phone = device("x");
      for (const endpoint of [
        "https://example.com/push/1",
        "http://fcm.googleapis.com/x",
        "https://fcm.googleapis.com:8443/x",
        "https://user:pw@fcm.googleapis.com/x",
        "https://169.254.169.254/latest"
      ]) {
        expectRefusal(await bea.createPushSubscription({ ...phone, endpoint }), "endpoint-not-allowed");
      }
      expectRefusal(
        await bea.createPushSubscription({
          endpoint: phone.endpoint,
          keys: { auth: "short", p256dh: phone.keys.p256dh }
        }),
        "malformed"
      );
      expectRefusal(
        await bea.createPushSubscription({ endpoint: phone.endpoint, keys: { auth: phone.keys.auth, p256dh: "AAAA" } }),
        "malformed"
      );
      expectRefusal(await bea.call("CreatePushSubscription", {}), "malformed");
      expectRefusal(await bea.call("DeletePushSubscription", { endpoint: 5 }), "malformed");
    });

    it("takes who you are from the token only: a forged identity in the body changes nothing", async () => {
      const phone = device("forged");
      const forged = { ...phone, hostId: "ana", playerId: "ana", sub: "ana" };
      expect((await bea.call("CreatePushSubscription", forged)).status).toBe(200);
      // ana deleting "her" subscription at that address does not touch bea's, and says the same as for one that is not there.
      expect((await ana.call("DeletePushSubscription", { endpoint: phone.endpoint, playerId: "bea" })).status).toBe(
        200
      );
      expect((await bea.createPushSubscription(phone)).status).toBe(200);
      await bea.deletePushSubscription({ endpoint: phone.endpoint });
    });
  });

  describe("CreateDraft, AmendDraft, MarkDraft, AbandonDraft, EndAgreement", () => {
    const note = (extra: object = {}, lifetime = 2) => ({
      clauses: [{ members: ["republic", "north"], type: "non-aggression", ...extra }],
      lifetime,
      parties: ["republic", "north"]
    });
    /** Treaty commands one seat may have accepted in a turn. */
    const treatyLimit = 60;

    it("makes, amends, marks and abandons a draft, each answering the caller's own view, the draft and the version", async () => {
      const game = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
      const made = expectShape(
        await ana.createDraft({ ...sign(1, "republic", game.gameId), body: note() }),
        treatyReply
      );
      expect(made).toMatchObject({ draftId: "republic-1", diplomacy: { treaties: [] } });
      expect(humans(made.diplomacy)).toMatchObject([{ author: "republic", id: "republic-1", marks: {}, revision: 1 }]);
      const amended = expectShape(
        await bea.amendDraft({
          ...sign(1, "north", game.gameId),
          body: note({}, 3),
          draftId: "republic-1",
          revision: 1
        }),
        treatyReply
      );
      expect(humans(amended.diplomacy)[0]).toMatchObject({ lifetime: 3, revision: 2 });
      expect(
        expectShape(
          await bea.markDraft({
            ...sign(1, "north", game.gameId),
            draftId: "republic-1",
            mark: "refused",
            revision: 2
          }),
          treatyReply
        ).diplomacy?.drafts.find((draft) => draft.id === "republic-1")?.marks
      ).toEqual({ north: "refused" });
      expect(
        expectShape(
          await ana.abandonDraft({ ...sign(1, "republic", game.gameId), draftId: "republic-1" }),
          treatyReply
        ).diplomacy?.drafts.filter((draft) => draft.author === "republic")
      ).toEqual([]);
      // Nothing was added to the game's own reply shape but the caller's own view.
      expect(
        expectShape(await ana.getGame({ gameId: game.gameId }), gameReply).game.diplomacy?.drafts.filter(
          (draft) => draft.author === "republic"
        ) ?? []
      ).toEqual([]);
    });

    it("refuses with the engine's reason in `refusal`: bad-treaty for a seat not named, a draft or agreement that is not there", async () => {
      const game = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
      const notParty = await ana.createDraft({
        ...sign(1, "republic", game.gameId),
        body: {
          clauses: [{ members: ["north", "south"], type: "non-aggression" }],
          lifetime: 2,
          parties: ["north", "south"]
        }
      });
      expectRefusal(notParty, "bad-treaty", 409);
      expect((notParty.body as { refusal: unknown }).refusal).toEqual({ code: "not-a-party" });
      for (const [call, why] of [
        [
          () =>
            ana.markDraft({ ...sign(1, "republic", game.gameId), draftId: "republic-9", mark: "signed", revision: 1 }),
          "draft-unknown"
        ],
        [() => ana.abandonDraft({ ...sign(1, "republic", game.gameId), draftId: "republic-9" }), "draft-unknown"],
        [
          () =>
            ana.amendDraft({ ...sign(1, "republic", game.gameId), body: note(), draftId: "republic-9", revision: 1 }),
          "draft-unknown"
        ],
        [
          () => ana.endAgreement({ ...sign(1, "republic", game.gameId), agreementId: "republic-t1", how: "notice" }),
          "agreement-unknown"
        ]
      ] as const) {
        const reply = await call();
        expectRefusal(reply, "bad-treaty", 409);
        expect((reply.body as { refusal: unknown }).refusal).toEqual({ code: why });
      }
    });

    it("refuses a stale mark as draft-changed, and a draft naming someone who has ended their turn as party-committed", async () => {
      const game = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
      expectShape(await ana.createDraft({ ...sign(1, "republic", game.gameId), body: note() }), treatyReply);
      expectRefusal(
        await bea.markDraft({ ...sign(1, "north", game.gameId), draftId: "republic-1", mark: "signed", revision: 9 }),
        "draft-changed",
        409
      );
      expectShape(await bea.stopSeat({ ...sign(1, "north", game.gameId), revision: 0 }), gameReply);
      const committed = await ana.createDraft({ ...sign(1, "republic", game.gameId), body: note({}, 3) });
      expectRefusal(committed, "party-committed", 409);
      expect((committed.body as { refusal: unknown }).refusal).toEqual({ code: "party-committed" });
      // A seat that has ended its turn cannot draft or mark, as with orders; taking End Turn back (reopen) opens it again.
      expectRefusal(
        await bea.createDraft({
          ...sign(1, "north", game.gameId),
          body: {
            ...note(),
            parties: ["north", "south"],
            clauses: [{ members: ["north", "south"], type: "non-aggression" }]
          }
        }),
        "turn-ended",
        409
      );
      expectRefusal(
        await bea.markDraft({ ...sign(1, "north", game.gameId), draftId: "republic-1", mark: "signed", revision: 1 }),
        "turn-ended",
        409
      );
      expectShape(await bea.startSeat({ ...sign(1, "north", game.gameId), reopen: true, revision: 0 }), gameReply);
      expectShape(
        await bea.markDraft({ ...sign(1, "north", game.gameId), draftId: "republic-1", mark: "signed", revision: 1 }),
        treatyReply
      );
    });

    it("refuses the wrong turn, someone else's seat, a stranger, a lobby and a paused game", async () => {
      for (const turnNumber of [0, 2, 99])
        expectRefusal(
          await ana.createDraft({ ...sign(turnNumber, "republic", live.gameId), body: note() }),
          "wrong-turn"
        );
      expectRefusal(await bea.createDraft({ ...sign(1, "republic", live.gameId), body: note() }), "not-your-seat");
      expectRefusal(
        await ana.markDraft({ ...sign(1, "nowhere", live.gameId), draftId: "republic-1", mark: "signed", revision: 1 }),
        "not-your-seat"
      );
      expectRefusal(await dan.createDraft({ ...sign(1, "republic", live.gameId), body: note() }), "unknown-game");
      expectRefusal(await ana.createDraft({ ...sign(1, "republic", unknownGame), body: note() }), "unknown-game");
      expectRefusal(await ana.createDraft({ ...sign(1, "republic", lobby.gameId), body: note() }), "not-started");
      const paused = await soloGame(ana);
      expectShape(await ana.stopGame({ gameId: paused.gameId }), gameReply);
      expectRefusal(await ana.createDraft({ ...sign(1, "republic", paused.gameId), body: note() }), "game-stopped");
    });

    it("refuses what is not a well-formed request as malformed (400), and takes who you are from the token only", async () => {
      const bad: [string, unknown][] = [
        ["CreateDraft", {}],
        ["CreateDraft", { ...sign(1, "republic", live.gameId) }],
        [
          "CreateDraft",
          { ...sign(1, "republic", live.gameId), body: { clauses: [], lifetime: 2, parties: ["republic", "north"] } }
        ],
        [
          "CreateDraft",
          {
            ...sign(1, "republic", live.gameId),
            body: { clauses: [{ type: "no-such-clause" }], lifetime: 2, parties: ["republic", "north"] }
          }
        ],
        [
          "CreateDraft",
          {
            ...sign(1, "republic", live.gameId),
            body: { ...note(), parties: Array.from({ length: 30 }, (_u, index) => `side-${String(index)}`) }
          }
        ],
        ["CreateDraft", { ...sign(1, "republic", live.gameId), body: note(), requestId: "has a space" }],
        ["AmendDraft", { ...sign(1, "republic", live.gameId), body: note(), draftId: "republic-1" }],
        ["MarkDraft", { ...sign(1, "republic", live.gameId), draftId: "republic-1", mark: "maybe", revision: 1 }],
        ["AbandonDraft", { ...sign(1, "republic", live.gameId) }],
        ["EndAgreement", { ...sign(1, "republic", live.gameId), agreementId: "x", how: "never" }],
        ["MarkDraft", { ...sign(-1, "republic", live.gameId), draftId: "republic-1", mark: "signed", revision: 1 }]
      ];
      for (const [action, body] of bad) expectRefusal(await ana.call(action, body), "malformed", 400);
      // A body naming someone else as the player changes nothing: bea is still bea.
      expectRefusal(
        await bea.call("CreateDraft", {
          ...sign(1, "republic", live.gameId),
          body: note(),
          playerId: "ana",
          sub: "ana"
        }),
        "not-your-seat"
      );
    });

    it("caps what one seat may have accepted in a turn (draft-limit, 429), counts only what changed, and leaves the other seat its own count", async () => {
      const game = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
      expectShape(await ana.createDraft({ ...sign(1, "republic", game.gameId), body: note() }), treatyReply);
      for (let index = 1; index < treatyLimit; index += 1) {
        expectShape(
          await ana.markDraft({
            ...sign(1, "republic", game.gameId),
            draftId: "republic-1",
            mark: index % 2 === 0 ? "signed" : "refused",
            revision: 1
          }),
          treatyReply
        );
        // The same mark sent again is no change, and costs nothing.
        if (index === 3)
          expectShape(
            await ana.markDraft({
              ...sign(1, "republic", game.gameId),
              draftId: "republic-1",
              mark: "refused",
              revision: 1
            }),
            treatyReply
          );
      }
      const over = await ana.markDraft({
        ...sign(1, "republic", game.gameId),
        draftId: "republic-1",
        mark: "signed",
        revision: 1
      });
      expectRefusal(over, "draft-limit", 429);
      expect(over.body).toEqual({ code: "draft-limit" });
      expectShape(
        await bea.markDraft({ ...sign(1, "north", game.gameId), draftId: "republic-1", mark: "signed", revision: 1 }),
        treatyReply
      );
    });
  });

  describe("coverage of the table", () => {
    it("has provoked every refusal code in the table that a caller can reach", () => {
      const missing = Object.entries(codes)
        .filter(([code, info]) => info.reachable && !elsewhere.has(code) && !(dev && gatewayOnly.has(code)))
        .map(([code]) => code)
        .filter((code) => !codesSeen().has(code));
      expect(missing, "codes in integration/support/codes.ts that no test here provoked").toEqual([]);
    });
  });
});
