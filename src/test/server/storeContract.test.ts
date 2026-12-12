import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { playerView } from "../../main/game/projection";
import { recordProblem } from "../../main/game/service";
import type { GameId, GameRecord } from "../../main/game/types";
import { retentionSeconds } from "../../server/store/codec";
import { createDynamoStore } from "../../server/platform/cloud/dynamoStore";
import { createMemoryStore } from "../../server/store/memory";
import { jobStaleMs, StoreError, type GameStore } from "../../server/store/port";
import { type Emulator, localClient, requireEmulator, startDynamoLocal } from "./dynamoLocal";
import { ana, bea, makeTable, newGame, nextCode, scenario, scenarioVersion, south, step } from "./fixtures";

/**
 * One suite, two adapters: the in-memory store and DynamoDB Local must give the same answers. The
 * DynamoDB half skips when there is no emulator, except under CI, where it fails instead.
 */
const day = 86_400_000;
const started: Emulator | undefined = await startDynamoLocal();
afterAll(() => {
  started?.stop();
});

let tables = 0;
const adapters: readonly { readonly name: string; readonly make: () => Promise<GameStore>; readonly skip: boolean }[] =
  [
    { make: () => Promise.resolve(createMemoryStore()), name: "memory", skip: false },
    {
      make: async () => {
        const client = localClient(started?.endpoint ?? "");
        const tableName = `contract-${String(process.pid)}-${String((tables += 1))}-${Date.now().toString(36)}`;
        await makeTable(client, tableName);
        return createDynamoStore({ client, sleep: () => Promise.resolve(), tableName });
      },
      name: "dynamodb",
      skip: started === undefined
    }
  ];

describe("the emulator", () => {
  it("is there when CI runs these tests, and optional elsewhere", () => {
    requireEmulator(started);
  });
});

describe.each(adapters)("the game store ($name)", ({ make, skip }) => {
  const suite = skip ? describe.skip : describe;
  suite("contract", () => {
    let store: GameStore;
    beforeAll(async () => {
      store = await make();
    }, 60_000);
    const all = (now = 1000) => ({ now, turns: "all" }) as const;
    const none = (now = 1000) => ({ now, turns: "none" }) as const;

    /** Makes and stores a game; returns the code it was stored under. */
    async function stored(
      options: Parameters<typeof newGame>[0] = {},
      now = 1000
    ): Promise<{ code: string; game: ReturnType<typeof newGame> }> {
      const game = newGame(options);
      const code = nextCode();
      expect(await store.createGame({ hostId: ana, inviteCode: code, record: game.record }, now)).toEqual({ ok: true });
      return { code, game };
    }

    /** Plays a turn and saves it against the version the game had, as a turn service would. */
    async function advance(
      game: ReturnType<typeof newGame>,
      now: number,
      extra: Parameters<GameStore["saveGame"]>[3] = {}
    ): Promise<GameRecord> {
      const { before, newTurns, next } = step(game);
      expect(await store.saveGame(next, before.version, now, { newTurns, ...extra })).toEqual({ ok: true });
      return next;
    }

    it("keeps a game whole: what is saved is what loads, history and report included", async () => {
      const { game } = await stored({ humans: [ana, bea] });
      for (let turn = 0; turn < 2; turn += 1) await advance(game, 2000 + turn);
      const loaded = await store.loadGame(game.record.gameId, all());
      expect(loaded?.record).toEqual(JSON.parse(JSON.stringify(game.record)));
      expect(loaded?.turnCount).toBe(2);
      expect(loaded?.record.report?.outcomes).toEqual(game.record.turns.at(-1)?.outcomes);
      expect(loaded?.meta).toMatchObject({ createdAt: 1000, hostId: ana, lastTurnAt: 2001 });
      expect(await store.loadGame("nobody" as GameId, all())).toBeUndefined();
    }, 60_000);

    it("loads a game without its history, keeping the report and the count", async () => {
      const { game } = await stored({ humans: [ana] });
      await advance(game, 5);
      const light = await store.loadGame(game.record.gameId, none());
      expect(light?.record.turns).toEqual([]);
      expect(light?.turnCount).toBe(1);
      expect(light?.record.report).toEqual(JSON.parse(JSON.stringify(game.record.report)));
      expect({ ...light?.record, turns: game.record.turns }).toEqual(JSON.parse(JSON.stringify(game.record)));
    }, 60_000);

    it("saves orders and the like without touching history: a light load, a save with no turns", async () => {
      const { game } = await stored({ humans: [ana] });
      await advance(game, 5);
      const light = await store.loadGame(game.record.gameId, none());
      const edited = { ...(light?.record as GameRecord), timerMinutes: 30, version: (light?.record.version ?? 0) + 1 };
      expect(await store.saveGame(edited, light?.record.version ?? 0, 9)).toEqual({ ok: true });
      const again = await store.loadGame(game.record.gameId, all());
      expect(again?.record.turns).toEqual(JSON.parse(JSON.stringify(game.record.turns)));
      expect(again?.record.timerMinutes).toBe(30);
    }, 60_000);

    it("pages through history from any turn", async () => {
      const { game } = await stored();
      for (let turn = 0; turn < 3; turn += 1) await advance(game, 5 + turn);
      expect((await store.loadTurns(game.record.gameId)).map((turn) => turn.turnNumber)).toEqual([1, 2, 3]);
      expect((await store.loadTurns(game.record.gameId, { from: 2, limit: 1 })).map((turn) => turn.turnNumber)).toEqual(
        [2]
      );
      expect(await store.loadTurns(game.record.gameId, { from: 9 })).toEqual([]);
      expect((await store.loadTurn(game.record.gameId, 3))?.turnNumber).toBe(3);
      await expect(store.loadTurns(game.record.gameId, { limit: 101 })).rejects.toMatchObject({ code: "bad-item" });
    }, 60_000);

    it("refuses a lost update: two saves from the same version, one wins", async () => {
      const { game } = await stored();
      const first = { ...game.record, version: game.record.version + 1, timerMinutes: 10 };
      const second = { ...game.record, version: game.record.version + 1, timerMinutes: 30 };
      expect(await store.saveGame(first, game.record.version, 1)).toEqual({ ok: true });
      expect(await store.saveGame(second, game.record.version, 2)).toEqual({
        current: first.version,
        ok: false,
        reason: "version-conflict"
      });
      expect((await store.loadGame(game.record.gameId, all()))?.record.timerMinutes).toBe(10);
    });

    it("lets exactly one of two saves racing from one version win", async () => {
      const { game } = await stored();
      const next = (timerMinutes: number): GameRecord => ({
        ...game.record,
        timerMinutes,
        version: game.record.version + 1
      });
      const results = await Promise.all([
        store.saveGame(next(10), game.record.version, 1),
        store.saveGame(next(30), game.record.version, 1)
      ]);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.find((result) => !result.ok)).toMatchObject({ reason: "version-conflict" });
    });

    it("refuses a save that is not the next version, and never answers a race with an exception", async () => {
      const { game } = await stored();
      const base = game.record;
      await expect(store.saveGame({ ...base, version: base.version + 2 }, base.version, 1)).rejects.toMatchObject({
        code: "bad-version"
      });
      await expect(store.saveGame(base, base.version, 1)).rejects.toMatchObject({ code: "bad-version" });
      await expect(store.saveGame({ ...base, version: base.version }, base.version - 1, 1)).resolves.toMatchObject({
        ok: false,
        reason: "version-conflict"
      });
    });

    it("refuses a save of a game it does not have, and new turns out of order", async () => {
      const { game } = await stored({ humans: [ana] });
      expect(await store.saveGame({ ...game.record, gameId: "ghost" as GameId, version: 2 }, 1, 1)).toEqual({
        ok: false,
        reason: "unknown-game"
      });
      const { before, newTurns, next } = step(game);
      await expect(
        store.saveGame(next, before.version, 1, { newTurns: [...newTurns, ...newTurns] })
      ).rejects.toBeInstanceOf(StoreError);
      expect(await store.saveGame(next, before.version, 1, { newTurns })).toEqual({ ok: true });
      const again = step(game);
      await expect(store.saveGame(again.next, again.before.version, 1, { newTurns: newTurns })).rejects.toMatchObject({
        code: "bad-item"
      });
    }, 60_000);

    it("answers a stale writer with a conflict even when its turns would not fit", async () => {
      const { game } = await stored({ humans: [ana] });
      const first = step(game);
      const second = { ...first.next, timerMinutes: 5 };
      await store.saveGame(first.next, first.before.version, 1, { newTurns: first.newTurns });
      expect(await store.saveGame(second, first.before.version, 1, { newTurns: first.newTurns })).toMatchObject({
        ok: false,
        reason: "version-conflict"
      });
    }, 60_000);

    it("refuses a game id or an invite code used twice", async () => {
      const { code, game } = await stored();
      expect(await store.createGame({ hostId: bea, inviteCode: nextCode(), record: game.record }, 5)).toEqual({
        ok: false,
        reason: "game-exists"
      });
      expect(await store.createGame({ hostId: bea, inviteCode: code, record: newGame().record }, 5)).toEqual({
        ok: false,
        reason: "invite-code-taken"
      });
      expect((await store.loadByInviteCode(code, all()))?.record.gameId).toBe(game.record.gameId);
    });

    it("keeps one holder per name ignoring case, frees a changed name and lets a name change case", async () => {
      expect(await store.getNames([ana, bea])).toEqual({});
      expect(await store.setName(ana, "Ana Lopez", 1)).toEqual({ ok: true });
      expect(await store.setName(bea, "ana lopez", 2)).toEqual({ ok: false, reason: "name-taken" });
      expect(await store.setName(ana, "Ana Lopez", 3)).toEqual({ ok: true });
      expect(await store.setName(ana, "ANA LOPEZ", 4)).toEqual({ ok: true });
      expect(await store.getNames([ana, bea])).toEqual({ [ana]: "ANA LOPEZ" });
      expect(await store.setName(ana, "Anita", 5)).toEqual({ ok: true });
      expect(await store.setName(bea, "ana lopez", 6)).toEqual({ ok: true });
      expect(await store.setName(ana, "BEA", 7)).toEqual({ ok: true });
      expect(await store.getNames([ana, bea])).toEqual({ [ana]: "BEA", [bea]: "ana lopez" });
    });

    it("takes the same new name sent twice at once from one player, and refuses it to another", async () => {
      const results = await Promise.all([store.setName(ana, "Twice Over", 1), store.setName(ana, "Twice Over", 1)]);
      expect(results).toEqual([{ ok: true }, { ok: true }]);
      expect(await store.setName(bea, "twice-over", 2)).toEqual({ ok: false, reason: "name-taken" });
    });

    it("finds a game by its invite code", async () => {
      const { code, game } = await stored({ humans: [bea] });
      const found = await store.loadByInviteCode(code, none());
      expect(found?.record.gameId).toBe(game.record.gameId);
      expect(found?.meta.inviteCode).toBe(code);
      expect(await store.loadByInviteCode("NOPE", all())).toBeUndefined();
    });

    it("lists a player's games newest first, in pages that neither repeat nor skip", async () => {
      const mine: GameId[] = [];
      for (let index = 0; index < 5; index += 1)
        mine.push((await stored({ humans: [bea] }, 10_000 + index)).game.record.gameId);
      await stored({ humans: [ana] }, 20_000);
      const seen: GameId[] = [];
      let token: string | undefined;
      let pages = 0;
      do {
        const page = await store.listGames(bea, 30_000, {
          limit: 2,
          ...(token === undefined ? {} : { nextToken: token })
        });
        expect(page.items.length).toBeLessThanOrEqual(2);
        seen.push(...page.items.map((item) => item.gameId));
        token = page.nextToken;
        pages += 1;
      } while (token !== undefined);
      expect(seen.filter((id) => mine.includes(id))).toEqual([...mine].reverse());
      expect(pages).toBeGreaterThanOrEqual(3);
      const first = await store.listGames(bea, 30_000);
      expect(first.items[0]).toMatchObject({
        factions: ["republic"],
        scenarioId: "spanish-civil-war-1936",
        status: "planning",
        turnNumber: 1
      });
    }, 60_000);

    it("lists nothing for a stranger, refuses a token it did not issue, and a page of 0", async () => {
      expect((await store.listGames("stranger" as typeof ana, 1)).items).toEqual([]);
      await expect(store.listGames(ana, 1, { nextToken: "garbage" })).rejects.toBeInstanceOf(StoreError);
      await expect(store.listGames(ana, 1, { limit: 0 })).rejects.toMatchObject({ code: "bad-item" });
    });

    it("keeps a player's list in step with the record's seats and turns", async () => {
      const { game } = await stored({ humans: [ana, bea] }, 30_000);
      const before = (await store.listGames(bea, 31_000)).items.find((item) => item.gameId === game.record.gameId);
      expect(before).toMatchObject({ lastTurnAt: 30_000, turnNumber: 1 });
      const next = await advance(game, 40_000);
      const after = (await store.listGames(bea, 41_000)).items.find((item) => item.gameId === game.record.gameId);
      expect(after).toMatchObject({ lastTurnAt: 40_000, turnNumber: 2 });
      const freed = {
        ...next,
        seats: { ...next.seats, north: { kind: "computer" as const } },
        version: next.version + 1
      };
      await store.saveGame(freed, next.version, 41_000);
      expect((await store.listGames(bea, 42_000)).items.map((item) => item.gameId)).not.toContain(game.record.gameId);
      expect((await store.listGames(ana, 42_000)).items.map((item) => item.gameId)).toContain(game.record.gameId);
    }, 60_000);

    it("sets the 90-day expiry at creation and moves it on each turn, not on a save without one", async () => {
      const { game } = await stored({ humans: [ana] }, 5 * day);
      const id = game.record.gameId;
      expect(await store.expiresAt(id)).toBe(5 * 86_400 + retentionSeconds);
      const same = { ...game.record, timerMinutes: 10, version: game.record.version + 1 };
      expect(await store.saveGame(same, game.record.version, 9 * day)).toEqual({ ok: true });
      game.record = same;
      expect(await store.expiresAt(id)).toBe(5 * 86_400 + retentionSeconds);
      await advance(game, 20 * day);
      expect(await store.expiresAt(id)).toBe(20 * 86_400 + retentionSeconds);
      await advance(game, 30 * day);
      expect(await store.expiresAt(id)).toBe(30 * 86_400 + retentionSeconds);
      expect(await store.expiresAt("ghost" as GameId)).toBeUndefined();
    }, 60_000);

    it("treats a game past its expiry as gone: loads, lists and saves skip it", async () => {
      const { code, game } = await stored({ humans: [ana] }, 0);
      const id = game.record.gameId;
      const edge = 1000 * retentionSeconds;
      expect(await store.loadGame(id, all(edge - 1000))).toBeDefined();
      expect(await store.loadGame(id, all(edge))).toBeUndefined();
      expect(await store.loadByInviteCode(code, none(edge))).toBeUndefined();
      expect((await store.listGames(ana, edge - 1000)).items.map((item) => item.gameId)).toContain(id);
      expect((await store.listGames(ana, edge)).items.map((item) => item.gameId)).not.toContain(id);
      expect(await store.saveGame({ ...game.record, version: 2 }, 1, edge)).toEqual({
        ok: false,
        reason: "unknown-game"
      });
    });

    it("surfaces a version mismatch so the service can refuse the game", async () => {
      const { game } = await stored();
      const loaded = await store.loadGame(game.record.gameId, all());
      expect(loaded && recordProblem(loaded.record, scenarioVersion)).toBeUndefined();
      expect(loaded && recordProblem(loaded.record, "v2")).toEqual({ code: "version-mismatch" });
      const old = { ...game.record, rulesVersion: 0, version: game.record.version + 1 };
      await store.saveGame(old, game.record.version, 1);
      const reloaded = await store.loadGame(game.record.gameId, all());
      expect(reloaded && recordProblem(reloaded.record, scenarioVersion)).toEqual({ code: "version-mismatch" });
      const stale = { ...old, schemaVersion: 1 as never, version: old.version + 1 };
      await store.saveGame(stale, old.version, 1);
      expect((await store.loadGame(game.record.gameId, all()))?.record.schemaVersion).toBe(1);
    });

    it("keeps entropy on the server: it loads for the service and never reaches a view", async () => {
      const { game } = await stored({ humans: [ana, bea] });
      await advance(game, 50);
      const loaded = await store.loadGame(game.record.gameId, all());
      const secrets = [
        loaded?.record.planningEntropy,
        ...(loaded?.record.turns.flatMap((turn) => [turn.entropy.planning, turn.entropy.resolution]) ?? [])
      ];
      expect(secrets.length).toBeGreaterThan(2);
      for (const secret of secrets) expect(secret).toMatch(/^[0-9a-f]{64}$/u);
      expect((await store.loadTurn(game.record.gameId, 1))?.entropy.resolution).toBe(
        loaded?.record.turns[0]?.entropy.resolution
      );
      expect(await store.loadTurn(game.record.gameId, 99)).toBeUndefined();
      const views = [ana, bea, "watcher"].map((player) =>
        JSON.stringify(playerView(scenario, loaded?.record as GameRecord, player as typeof ana))
      );
      for (const view of views) for (const secret of secrets) expect(view).not.toContain(secret ?? "?");
      const rows = JSON.stringify(await store.listGames(ana, 60));
      for (const secret of secrets) expect(rows).not.toContain(secret ?? "?");
    }, 60_000);

    it("adds, replaces, lists and removes connections", async () => {
      const first = await stored();
      const second = await stored();
      const id = first.game.record.gameId;
      const connection = (connectionId: string, gameId: GameId, playerId = ana) => ({
        connectedAt: 100,
        connectionId,
        gameId,
        playerId
      });
      await store.addConnection(connection("c1", id));
      await store.addConnection(connection("c2", id, bea));
      await store.addConnection(connection("c3", second.game.record.gameId));
      await store.addConnection(connection("c1", id, bea));
      const listed = await store.listConnections(id);
      expect(listed.map((entry) => entry.connectionId).sort()).toEqual(["c1", "c2"]);
      expect(listed.find((entry) => entry.connectionId === "c1")?.playerId).toBe(bea);
      await store.removeConnection("c1");
      await store.removeConnection("nothing");
      expect((await store.listConnections(id)).map((entry) => entry.connectionId)).toEqual(["c2"]);
      expect(await store.listConnections("none" as GameId)).toEqual([]);
    });

    it("keeps an append-only channel in order and refuses a repeated sequence, returning what is there", async () => {
      const { game } = await stored();
      const id = game.record.gameId;
      for (const sequence of [2, 0, 1])
        expect(
          await store.appendItem(
            id,
            { channel: "chat", payload: { line: `m${String(sequence)}` }, sequence },
            70 + sequence
          )
        ).toEqual({ ok: true });
      expect(await store.appendItem(id, { channel: "chat", payload: "again", sequence: 1 }, 99)).toEqual({
        existing: { at: 71, channel: "chat", payload: { line: "m1" }, sequence: 1 },
        ok: false,
        reason: "duplicate-sequence"
      });
      expect(await store.appendItem(id, { channel: "chat-republic-north", payload: ["a"], sequence: 1 }, 99)).toEqual({
        ok: true
      });
      const everything = await store.readItems(id, "chat");
      expect(everything.map((entry) => entry.sequence)).toEqual([0, 1, 2]);
      expect(everything[1]).toEqual({ at: 71, channel: "chat", payload: { line: "m1" }, sequence: 1 });
      expect((await store.readItems(id, "chat", { after: 0, limit: 1 })).map((entry) => entry.sequence)).toEqual([1]);
      expect((await store.readItems(id, "chat-republic-north")).map((entry) => entry.payload)).toEqual([["a"]]);
      expect(await store.readItems(id, "marks")).toEqual([]);
    });

    it("finds the next place from the tail, and two writers racing for it never both land", async () => {
      const { game } = await stored();
      const id = game.record.gameId;
      expect(await store.readItems(id, "chat", { last: 1 })).toEqual([]);
      const post = async (line: string): Promise<number> => {
        for (;;) {
          const [tail] = await store.readItems(id, "chat", { last: 1 });
          const sequence = (tail?.sequence ?? -1) + 1;
          const result = await store.appendItem(id, { channel: "chat", payload: line, sequence }, 1);
          if (result.ok) return sequence;
        }
      };
      const places = await Promise.all(Array.from({ length: 8 }, (_, index) => post(`line ${String(index)}`)));
      expect([...places].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      expect((await store.readItems(id, "chat", { last: 3 })).map((entry) => entry.sequence)).toEqual([5, 6, 7]);
      await expect(store.readItems(id, "chat", { after: 1, last: 2 })).rejects.toMatchObject({ code: "bad-item" });
    }, 60_000);

    it("never lets an append make a save look like a lost update", async () => {
      const { game } = await stored({ humans: [ana] });
      const id = game.record.gameId;
      let version = game.record.version;
      for (let round = 0; round < 5; round += 1) {
        const appends = Array.from({ length: 6 }, (_, index) =>
          store.appendItem(id, { channel: "chat", payload: index, sequence: round * 10 + index }, 1)
        );
        const saved = store.saveGame({ ...game.record, timerMinutes: round, version: version + 1 }, version, 1);
        expect(await saved).toEqual({ ok: true });
        await Promise.all(appends);
        version += 1;
      }
    }, 60_000);

    it("keeps an entry for a game that is gone, until a purge", async () => {
      const id = "orphan" as GameId;
      expect(await store.appendItem(id, { channel: "chat", payload: 1, sequence: 0 }, 1)).toEqual({ ok: true });
      expect(await store.readItems(id, "chat")).toHaveLength(1);
      await store.purgeGame(id);
      expect(await store.readItems(id, "chat")).toEqual([]);
    });

    it("refuses an entry no channel could hold", async () => {
      const { game } = await stored();
      const id = game.record.gameId;
      await expect(store.appendItem(id, { channel: "Bad Name", payload: 1, sequence: 0 }, 1)).rejects.toMatchObject({
        code: "bad-item"
      });
      await expect(
        store.appendItem(id, { channel: "x".repeat(101), payload: 1, sequence: 0 }, 1)
      ).rejects.toMatchObject({ code: "bad-item" });
      await expect(store.appendItem(id, { channel: "chat", payload: 1, sequence: -1 }, 1)).rejects.toMatchObject({
        code: "bad-item"
      });
      await expect(
        store.appendItem(id, { channel: "chat", payload: "x".repeat(400_000), sequence: 0 }, 1)
      ).rejects.toMatchObject({ code: "too-large" });
      await expect(store.readItems(id, "chat", { limit: 501 })).rejects.toMatchObject({ code: "bad-item" });
    });

    it("refuses a game too large for an item rather than risk the limit", async () => {
      const game = newGame();
      // Compressed it must still be past the item limit (random text does not shrink), and a plain size past the cap is refused however well it shrinks.
      await expect(
        store.createGame(
          {
            hostId: ana,
            inviteCode: nextCode(),
            record: { ...game.record, planningEntropy: randomBytes(400_000).toString("base64") }
          },
          1
        )
      ).rejects.toMatchObject({ code: "too-large" });
      await expect(
        store.createGame(
          { hostId: ana, inviteCode: nextCode(), record: { ...game.record, planningEntropy: "0".repeat(3_100_000) } },
          1
        )
      ).rejects.toMatchObject({ code: "too-large" });
      // Well under the limit once compressed, though over it as plain text: it is kept and comes back whole.
      const roomy = { ...game.record, planningEntropy: "0".repeat(400_000) };
      expect(await store.createGame({ hostId: ana, inviteCode: nextCode(), record: roomy }, 1)).toEqual({ ok: true });
      expect((await store.loadGame(roomy.gameId, all(1)))?.record.planningEntropy).toHaveLength(400_000);
    });

    it("keeps one deadline per game, written with the save, and finds the ones due, earliest first", async () => {
      const make = async (deadline?: { at: number; turnNumber: number }) => {
        const game = newGame();
        await store.createGame(
          { hostId: ana, inviteCode: nextCode(), record: game.record, ...(deadline === undefined ? {} : { deadline }) },
          1
        );
        return game;
      };
      const [a, b, c] = [
        await make({ at: 3_000_000, turnNumber: 1 }),
        await make({ at: 1_000_000, turnNumber: 4 }),
        await make()
      ];
      const [ida, idb, idc] = [a.record.gameId, b.record.gameId, c.record.gameId];
      expect(
        await store.saveGame({ ...c.record, version: 2 }, 1, 1, { deadline: { at: 9_000_000_000_000, turnNumber: 2 } })
      ).toEqual({ ok: true });
      expect(
        await store.saveGame({ ...a.record, version: 2 }, 1, 1, { deadline: { at: 2_000_000, turnNumber: 2 } })
      ).toEqual({ ok: true });
      expect(await store.getDeadline(ida)).toEqual({ at: 2_000_000, gameId: ida, turnNumber: 2 });
      const due = (await store.dueDeadlines(2_000_000, 50)).filter((deadline) =>
        [ida, idb, idc].includes(deadline.gameId)
      );
      expect(due.map((deadline) => deadline.gameId)).toEqual([idb, ida]);
      expect(await store.dueDeadlines(2_000_000, 1)).toHaveLength(1);
      expect(await store.saveGame({ ...a.record, version: 3 }, 2, 1, { deadline: "clear" })).toEqual({ ok: true });
      expect(await store.getDeadline(ida)).toBeUndefined();
      expect((await store.dueDeadlines(5_000_000, 50)).map((deadline) => deadline.gameId)).not.toContain(ida);
    });

    it("leaves the deadline alone on a save that does not name one, and on a refused save", async () => {
      const { game } = await stored();
      const id = game.record.gameId;
      await store.saveGame({ ...game.record, version: 2 }, 1, 1, { deadline: { at: 500, turnNumber: 1 } });
      await store.saveGame({ ...game.record, timerMinutes: 5, version: 3 }, 2, 1);
      expect(await store.getDeadline(id)).toEqual({ at: 500, gameId: id, turnNumber: 1 });
      expect(await store.saveGame({ ...game.record, version: 2 }, 1, 1, { deadline: "clear" })).toMatchObject({
        ok: false,
        reason: "version-conflict"
      });
      expect(await store.getDeadline(id)).toEqual({ at: 500, gameId: id, turnNumber: 1 });
    });

    it("lets a late clear for an old turn leave a newer deadline alone", async () => {
      const { game } = await stored({ humans: [ana] });
      const id = game.record.gameId;
      await store.saveGame({ ...game.record, version: 2 }, 1, 1, { deadline: { at: 100, turnNumber: 1 } });
      await store.saveGame({ ...game.record, version: 3 }, 2, 1, { deadline: { at: 200, turnNumber: 2 } });
      await store.clearDeadline(id, 1);
      expect(await store.getDeadline(id)).toEqual({ at: 200, gameId: id, turnNumber: 2 });
      await store.clearDeadline(id, 2);
      expect(await store.getDeadline(id)).toBeUndefined();
      await store.clearDeadline(id, 2);
    });

    it("keeps a job's item, written with a new game or a save, asked for again, listed and deleted", async () => {
      const game = newGame();
      const { gameId } = game.record;
      const setup = { gameId, kind: "setup" } as const;
      expect(
        await store.createGame({ hostId: ana, inviteCode: nextCode(), job: setup, record: game.record }, 1000)
      ).toEqual({
        ok: true
      });
      expect(await store.listJobs(gameId)).toEqual([{ ...setup, createdAt: 1000 }]);
      const { before, next } = step(game);
      const resolve = { gameId, kind: "resolve", turnNumber: 2 } as const;
      expect(await store.saveGame(next, before.version, 1500, { job: resolve })).toEqual({ ok: true });
      expect(await store.listJobs(gameId)).toEqual([
        { ...resolve, createdAt: 1500 },
        { ...setup, createdAt: 1000 }
      ]);
      // A refused save writes no job.
      expect((await store.saveGame(next, before.version, 1600, { job: { ...resolve, turnNumber: 3 } })).ok).toBe(false);
      // Asked for again while its run may be under way: left as it is, and no new run.
      expect(await store.requestJob(resolve, 2000)).toBe(false);
      expect(await store.listJobs(gameId)).toContainEqual({ ...resolve, createdAt: 1500 });
      // Left behind (older than any run): replaced, a new item.
      expect(await store.requestJob(resolve, 1500 + jobStaleMs + 1)).toBe(true);
      // Gone: written.
      await store.deleteJob(setup);
      await store.deleteJob(setup);
      expect(await store.requestJob(setup, 3000)).toBe(true);
      expect(await store.listJobs(gameId)).toEqual([
        { ...resolve, createdAt: 1500 + jobStaleMs + 1 },
        { ...setup, createdAt: 3000 }
      ]);
      await store.purgeGame(gameId);
      expect(await store.listJobs(gameId)).toEqual([]);
    });

    it("purges a game and everything kept for it, and its invite code can be used again", async () => {
      const { code, game } = await stored({ humans: [ana, bea] });
      const id = game.record.gameId;
      await advance(game, 5, { deadline: { at: 1, turnNumber: 2 } });
      await store.addConnection({ connectedAt: 1, connectionId: "gone", gameId: id, playerId: ana });
      await store.appendItem(id, { channel: "chat", payload: "hi", sequence: 0 }, 1);
      await store.deleteGame(id);
      await store.purgeGame(id);
      expect(await store.loadGame(id, all())).toBeUndefined();
      expect(await store.loadByInviteCode(code, all())).toBeUndefined();
      expect(await store.loadTurn(id, 1)).toBeUndefined();
      expect(await store.listConnections(id)).toEqual([]);
      expect(await store.readItems(id, "chat")).toEqual([]);
      expect(await store.getDeadline(id)).toBeUndefined();
      expect((await store.listGames(bea, 10)).items.map((item) => item.gameId)).not.toContain(id);
      expect(await store.createGame({ hostId: ana, inviteCode: code, record: newGame().record }, 1)).toEqual({
        ok: true
      });
    }, 60_000);

    it("frees an invite code from the stream's old image, and never one another game now holds", async () => {
      const first = await stored();
      const code = first.code;
      await store.purgeGame(first.game.record.gameId);
      const second = newGame();
      expect(await store.createGame({ hostId: bea, inviteCode: code, record: second.record }, 1)).toEqual({ ok: true });
      await store.purgeGame(first.game.record.gameId, { inviteCode: code });
      expect((await store.loadByInviteCode(code, all()))?.record.gameId).toBe(second.record.gameId);
    });

    it("handles a game with no human seat", async () => {
      const { game } = await stored();
      expect(game.record.seats[south]).toEqual({ kind: "computer" });
      expect((await store.loadGame(game.record.gameId, all()))?.record.status).toBe("planning");
    });
  });
});
