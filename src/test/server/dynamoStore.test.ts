import { recordSchemaVersion, rulesVersion } from "../../main/game/types";
import { ConditionalCheckFailedException, TransactionCanceledException } from "@aws-sdk/client-dynamodb";
import {
  BatchWriteCommand,
  DeleteCommand,
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand
} from "@aws-sdk/lib-dynamodb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { retentionSeconds } from "../../server/store/codec";
import { createDynamoStore } from "../../server/platform/cloud/dynamoStore";
import { keys } from "../../server/store/table";
import { type Emulator, localClient, requireEmulator, startDynamoLocal } from "./dynamoLocal";
import { ana, bea, makeTable, newGame, nextCode, step } from "./fixtures";

/** What only the DynamoDB adapter can show: how a game is cut into items, and what it does when DynamoDB misbehaves. */
const emulator: Emulator | undefined = await startDynamoLocal();
afterAll(() => {
  emulator?.stop();
});
const suite = emulator === undefined ? describe.skip : describe;
const day = 86_400_000;

type Send = (command: unknown) => Promise<unknown>;
let tables = 0;

describe("the emulator for the DynamoDB store", () => {
  it("is there when CI runs these tests", () => {
    requireEmulator(emulator);
  });
});

suite("the DynamoDB store", () => {
  const real = localClient(emulator?.endpoint ?? "");
  const tableOf = async (): Promise<string> => {
    const name = `dynamo-${String(process.pid)}-${String((tables += 1))}-${Date.now().toString(36)}`;
    await makeTable(real, name);
    return name;
  };
  /** The real client with a hook in front: the hook may answer a command itself, or return undefined to let it through. */
  const through = (hook: (command: unknown) => Promise<unknown> | undefined): DynamoDBDocumentClient =>
    ({
      send: ((command: unknown) => hook(command) ?? (real.send as Send)(command)) as Send
    }) as unknown as DynamoDBDocumentClient;
  const cancelled = (...codes: string[]): TransactionCanceledException =>
    new TransactionCanceledException({
      $metadata: {},
      CancellationReasons: codes.map((Code) => ({ Code })),
      message: "cancelled"
    });
  const failedCondition = (): ConditionalCheckFailedException =>
    new ConditionalCheckFailedException({ $metadata: {}, message: "failed" });
  const rows = async (table: string, gameId: string): Promise<readonly Record<string, unknown>[]> => {
    const result = await real.send(
      new QueryCommand({
        ConsistentRead: true,
        ExpressionAttributeValues: { ":pk": `GAME#${gameId}` },
        KeyConditionExpression: "PK = :pk",
        TableName: table
      })
    );
    return (result.Items ?? []) as Record<string, unknown>[];
  };
  const bytes = (row: unknown): number => new TextEncoder().encode(JSON.stringify(row)).length;
  const live = { now: 1000, turns: "all" } as const;
  const instant = { random: () => 0.5, sleep: () => Promise.resolve() };

  let table = "";
  beforeAll(async () => {
    table = await tableOf();
  }, 60_000);
  const storeOn = (client: DynamoDBDocumentClient = real, extra: { sleep?: () => Promise<void> } = {}) =>
    createDynamoStore({ client, ...instant, ...extra, tableName: table });

  async function create(humans: Parameters<typeof newGame>[0] = { humans: [ana, bea] }, now = 1000) {
    const store = storeOn();
    const game = newGame(humans);
    await store.createGame({ hostId: ana, inviteCode: nextCode(), record: game.record }, now);
    return { game, store };
  }

  it("keeps every item of a real 1936 game after ten turns under 100 KB, a quarter of DynamoDB's limit", async () => {
    const { game, store } = await create();
    for (let turn = 0; turn < 10; turn += 1) {
      const { before, newTurns, next } = step(game);
      expect(await store.saveGame(next, before.version, 1000 + turn, { newTurns })).toEqual({ ok: true });
    }
    const items = await rows(table, game.record.gameId);
    const kinds = items.map((row) => String(row["SK"]).split("#")[0]);
    expect(kinds.filter((kind) => kind === "TURN")).toHaveLength(10);
    expect(kinds).toEqual(expect.arrayContaining(["GAME", "REPORT", "MEMBER"]));
    // About 43 KB for the game and the report, 30 KB for a turn at turn ten; the bound leaves room for longer games.
    expect(Math.max(...items.map(bytes))).toBeLessThan(100_000);
    expect(items.reduce((sum, row) => sum + bytes(row), 0)).toBeGreaterThan(Math.max(...items.map(bytes)) * 4);
  }, 120_000);

  it("keeps game, report and turn bodies gzipped with their marker, and still loads rows an earlier build wrote as plain JSON text", async () => {
    const { game, store } = await create();
    const { before, newTurns, next } = step(game);
    await store.saveGame(next, before.version, 1500, { newTurns });
    const sks = ["GAME", "REPORT", "TURN#00001"];
    for (const row of await rows(table, game.record.gameId)) {
      if (!sks.includes(String(row["SK"]))) continue;
      expect(row["enc"], String(row["SK"])).toBe("gzip");
      expect(row["body"]).toBeInstanceOf(Uint8Array);
      // As the old build wrote it: the JSON text, no marker.
      const plain = (await import("node:zlib")).gunzipSync(row["body"] as Uint8Array).toString("utf8");
      const rest = Object.fromEntries(Object.entries(row).filter(([name]) => name !== "enc"));
      await real.send(new PutCommand({ Item: { ...rest, body: plain }, TableName: table }));
    }
    const loaded = await store.loadGame(game.record.gameId, live);
    expect(loaded?.record).toEqual(JSON.parse(JSON.stringify(next)));
  }, 60_000);

  it("refuses, by name, a row not in the shape it reads, instead of passing on a wrong type", async () => {
    const { game, store } = await create();
    const [row] = (await rows(table, game.record.gameId)).filter((item) => item["SK"] === "GAME");
    await real.send(new PutCommand({ Item: { ...row, turnCount: "two" }, TableName: table }));
    await expect(store.loadGame(game.record.gameId, live)).rejects.toThrow(
      "A stored game row is not in the shape this code reads (turnCount)."
    );
  }, 60_000);

  it("refuses a save that would change more than one transaction can hold", async () => {
    const { game, store } = await create();
    const { before, next } = step(game);
    const turns = Array.from({ length: 100 }, (_, index) => ({ ...next.turns[0], turnNumber: index + 1 }));
    await expect(store.saveGame(next, before.version, 1500, { newTurns: turns as typeof next.turns })).rejects.toThrow(
      "at most 100 items"
    );
  }, 60_000);

  it("puts no index key on a large item, so no index ever copies one", async () => {
    const { game, store } = await create();
    const { before, newTurns, next } = step(game);
    await store.saveGame(next, before.version, 5, { deadline: { at: 9, turnNumber: 2 }, newTurns });
    await store.addConnection({ connectedAt: 1, connectionId: "k", gameId: game.record.gameId, playerId: ana });
    for (const row of await rows(table, game.record.gameId)) {
      const indexed = Object.keys(row).some((name) => name.startsWith("GSI"));
      const big = bytes(row) > 5000;
      expect(indexed && big, String(row["SK"])).toBe(false);
      if (["GAME", "REPORT"].includes(String(row["SK"])) || String(row["SK"]).startsWith("TURN#"))
        expect(indexed).toBe(false);
    }
  }, 60_000);

  it("stamps every large item with the versions it was written under", async () => {
    const { game, store } = await create({ humans: [ana] });
    const { before, newTurns, next } = step(game);
    await store.saveGame(next, before.version, 2000, { newTurns });
    for (const row of await rows(table, game.record.gameId)) {
      if (["GAME", "REPORT"].includes(String(row["SK"])) || String(row["SK"]).startsWith("TURN#"))
        expect(row).toMatchObject({ recordSchemaVersion, rulesVersion, scenarioVersion: "v1" });
      if (String(row["SK"]).startsWith("MEMBER#")) expect(JSON.stringify(row)).not.toMatch(/[0-9a-f]{64}/u);
    }
  }, 60_000);

  it("lets only the game item expire, 90 days after its last turn, and connections soon", async () => {
    const { game, store } = await create({ humans: [ana] }, 0);
    await store.addConnection({ connectedAt: 0, connectionId: "short", gameId: game.record.gameId, playerId: ana });
    await store.appendItem(game.record.gameId, { channel: "chat", payload: 1, sequence: 0 }, 0);
    for (const now of [10 * day, 80 * day, 160 * day]) {
      const { before, newTurns, next } = step(game);
      expect(await store.saveGame(next, before.version, now, { newTurns })).toEqual({ ok: true });
    }
    const items = await rows(table, game.record.gameId);
    for (const row of items) {
      if (row["SK"] === "GAME") expect(row["ttl"]).toBe(160 * 86_400 + retentionSeconds);
      else if (String(row["SK"]).startsWith("CONN#")) expect(row["ttl"]).toBeLessThan(86_400);
      else expect(row, String(row["SK"])).not.toHaveProperty("ttl");
    }
    expect(items.map((row) => String(row["SK"]).split("#")[0])).toEqual(
      expect.arrayContaining(["GAME", "CONN", "ITEM", "TURN", "REPORT", "MEMBER"])
    );
    const invite = await real.send(
      new GetCommand({ ConsistentRead: true, Key: keys.invite("nope"), TableName: table })
    );
    expect(invite.Item).toBeUndefined();
  }, 60_000);

  it("writes a save with no turn as one conditional put, and a turn as one transaction", async () => {
    const { game } = await create({ humans: [ana] });
    const seen: string[] = [];
    const store = storeOn(
      through((command) => {
        seen.push((command as { constructor: { name: string } }).constructor.name);
        return undefined;
      })
    );
    await store.saveGame({ ...game.record, timerMinutes: 10, version: 2 }, 1, 1);
    expect(seen.filter((name) => ["PutCommand", "TransactWriteCommand"].includes(name))).toEqual(["PutCommand"]);
    seen.length = 0;
    const { before, newTurns, next } = step(game);
    await store.saveGame({ ...next, version: 3 }, 2, 1, { newTurns });
    expect(before.version).toBe(1);
    expect(seen.filter((name) => ["PutCommand", "TransactWriteCommand"].includes(name))).toEqual([
      "TransactWriteCommand"
    ]);
  }, 60_000);

  it("retries two transactions meeting, and when they keep meeting says contention, not a lost update", async () => {
    const { game } = await create({ humans: [ana] });
    const next = { ...game.record, timerMinutes: 10, version: 2 };
    let conflicts = 1;
    const waits: number[] = [];
    const flaky = createDynamoStore({
      client: through((command) =>
        command instanceof TransactWriteCommand && conflicts-- > 0
          ? Promise.reject(cancelled("TransactionConflict"))
          : undefined
      ),
      random: () => 0.5,
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
      tableName: table
    });
    // A save with a deadline is a transaction, so the hook sees it.
    expect(await flaky.saveGame(next, 1, 1, { deadline: { at: 5, turnNumber: 1 } })).toEqual({ ok: true });
    expect(waits).toEqual([25]);
    const always = createDynamoStore({
      client: through((command) =>
        command instanceof TransactWriteCommand ? Promise.reject(cancelled("TransactionConflict")) : undefined
      ),
      ...instant,
      tableName: table
    });
    expect(await always.saveGame({ ...next, timerMinutes: 5, version: 3 }, 2, 1, { deadline: "clear" })).toEqual({
      ok: false,
      reason: "contention"
    });
    expect(await always.createGame({ hostId: ana, inviteCode: nextCode(), record: newGame().record }, 1)).toEqual({
      ok: false,
      reason: "contention"
    });
  }, 60_000);

  it("answers a failed condition as a lost update, and any other failure as an error", async () => {
    const { game } = await create({ humans: [ana] });
    const next = { ...game.record, timerMinutes: 10, version: 2 };
    const lost = storeOn(
      through((command) => (command instanceof PutCommand ? Promise.reject(failedCondition()) : undefined))
    );
    expect(await lost.saveGame(next, 1, 1)).toEqual({ current: 1, ok: false, reason: "version-conflict" });
    const raced = storeOn(
      through((command) =>
        command instanceof TransactWriteCommand
          ? Promise.reject(cancelled("None", "ConditionalCheckFailed"))
          : undefined
      )
    );
    expect(await raced.saveGame(next, 1, 1, { deadline: "clear" })).toEqual({
      current: 1,
      ok: false,
      reason: "version-conflict"
    });
    const throttled = storeOn(
      through((command) =>
        command instanceof TransactWriteCommand ? Promise.reject(cancelled("ThrottlingError")) : undefined
      )
    );
    await expect(throttled.saveGame(next, 1, 1, { deadline: "clear" })).rejects.toBeInstanceOf(
      TransactionCanceledException
    );
    const broken = storeOn(
      through((command) =>
        command instanceof PutCommand || command instanceof TransactWriteCommand
          ? Promise.reject(new Error("boom"))
          : undefined
      )
    );
    await expect(broken.saveGame(next, 1, 1)).rejects.toThrow("boom");
    await expect(
      broken.appendItem(game.record.gameId, { channel: "chat", payload: 1, sequence: 0 }, 1)
    ).rejects.toThrow("boom");
    expect(
      await storeOn(
        through((command) =>
          command instanceof TransactWriteCommand
            ? Promise.reject(cancelled("None", "ConditionalCheckFailed"))
            : undefined
        )
      ).createGame({ hostId: ana, inviteCode: nextCode(), record: newGame().record }, 1)
    ).toEqual({ ok: false, reason: "invite-code-taken" });
  }, 60_000);

  it("answers a conflict with the stored version, even if the game vanished meanwhile", async () => {
    const { game } = await create({ humans: [ana] });
    const store = storeOn(
      through((command) =>
        command instanceof PutCommand
          ? real
              .send(new DeleteCommand({ Key: keys.game(game.record.gameId), TableName: table }))
              .then(() => Promise.reject(failedCondition()))
          : undefined
      )
    );
    expect(await store.saveGame({ ...game.record, version: 2 }, 1, 1)).toEqual({
      current: 1,
      ok: false,
      reason: "version-conflict"
    });
  });

  it("treats a game whose turns or report are missing or disagree as gone, after rereading", async () => {
    const { game, store } = await create({ humans: [ana] });
    for (let turn = 0; turn < 2; turn += 1) {
      const { before, newTurns, next } = step(game);
      await store.saveGame(next, before.version, 5 + turn, { newTurns });
    }
    const id = game.record.gameId;
    // A read that straddled a save sees a count that disagrees once, and the reread agrees.
    let hidden = 1;
    const once = storeOn(
      through((command) =>
        command instanceof QueryCommand && hidden-- > 0 ? Promise.resolve({ Items: [] }) : undefined
      )
    );
    expect((await once.loadGame(id, live))?.record.turns).toHaveLength(2);
    // A report from another commit than the game does not pass, with or without history.
    await real.send(new PutCommand({ Item: { ...keys.report(id), body: "{}", turnCount: 1 }, TableName: table }));
    expect(await store.loadGame(id, { now: 1000, turns: "none" })).toBeUndefined();
    expect(await store.loadGame(id, live)).toBeUndefined();
    // A game whose turn items are gone is not returned, and does not throw.
    const { game: other, store: second } = await create({ humans: [ana] });
    const stepped = step(other);
    await second.saveGame(stepped.next, stepped.before.version, 5, { newTurns: stepped.newTurns });
    await real.send(new DeleteCommand({ Key: keys.turn(other.record.gameId, 1), TableName: table }));
    expect(await second.loadGame(other.record.gameId, live)).toBeUndefined();
    expect(await second.loadGame(other.record.gameId, { now: 1000, turns: "none" })).toBeDefined();
  }, 60_000);

  it("skips expired games while paging, reading on until the page is full", async () => {
    const store = storeOn();
    const older = newGame({ humans: [bea] });
    await store.createGame({ hostId: bea, inviteCode: nextCode(), record: older.record }, 0);
    const turn = step(older);
    await store.saveGame(turn.next, turn.before.version, 85 * day, { newTurns: turn.newTurns });
    const newer = newGame({ humans: [bea] });
    await store.createGame({ hostId: bea, inviteCode: nextCode(), record: newer.record }, 80 * day);
    const page = await store.listGames(bea, 172 * day, { limit: 1 });
    expect(page.items.map((item) => item.gameId)).toEqual([older.record.gameId]);
  }, 60_000);

  it("reads an expired game row as gone before it reads the rest, whatever shape an older build left", async () => {
    const store = storeOn();
    await real.send(new PutCommand({ Item: { ...keys.game("old-shape" as never), ttl: 1 }, TableName: table }));
    expect(await store.loadGame("old-shape" as never, { now: 5000, turns: "all" })).toBeUndefined();
  }, 60_000);

  it("leaves a game list row it cannot read out of the list, and logs it", async () => {
    const lines: object[] = [];
    const store = createDynamoStore({ client: real, ...instant, log: (line) => lines.push(line), tableName: table });
    const game = newGame({ humans: ["cy" as never] });
    await store.createGame({ hostId: "cy" as never, inviteCode: nextCode(), record: game.record }, 1000);
    const odd = { ...keys.member("odd" as never, "cy"), GSI1PK: keys.playerIndex("cy"), GSI1SK: "9", summary: {} };
    await real.send(new PutCommand({ Item: odd, TableName: table }));
    expect((await store.listGames("cy" as never, 1000)).items.map((item) => item.gameId)).toEqual([game.record.gameId]);
    expect(lines).toEqual([expect.objectContaining({ action: "ListGames", outcome: "skipped-row", SK: "MEMBER#cy" })]);
  }, 60_000);

  it("maps a start key DynamoDB rejects to a bad token, and passes other errors on", async () => {
    const plain = storeOn();
    for (const now of [0, 1])
      await plain.createGame({ hostId: ana, inviteCode: nextCode(), record: newGame({ humans: [ana] }).record }, now);
    const token = (await plain.listGames(ana, 2, { limit: 1 })).nextToken;
    expect(token).toBeDefined();
    const invalid = Object.assign(new Error("bad key"), { name: "ValidationException" });
    const rejecting = storeOn(
      through((command) => (command instanceof QueryCommand ? Promise.reject(invalid) : undefined))
    );
    await expect(rejecting.listGames(ana, 2, { nextToken: token ?? "" })).rejects.toMatchObject({ code: "bad-token" });
    await expect(rejecting.listGames(ana, 2)).rejects.toBe(invalid);
  }, 60_000);

  it("repeats deletes DynamoDB hands back, gives up after five tries, and passes other errors on", async () => {
    const { game } = await create({ humans: [ana] });
    let left = 1;
    const retried = storeOn(
      through((command) =>
        command instanceof BatchWriteCommand && left-- > 0
          ? Promise.resolve({ UnprocessedItems: command.input.RequestItems })
          : undefined
      )
    );
    await retried.purgeGame(game.record.gameId);
    expect(await rows(table, game.record.gameId)).toEqual([]);
    const other = await create({ humans: [ana] });
    const stuck = storeOn(
      through((command) =>
        command instanceof BatchWriteCommand
          ? Promise.resolve({ UnprocessedItems: command.input.RequestItems })
          : undefined
      )
    );
    await expect(stuck.purgeGame(other.game.record.gameId)).rejects.toThrow(/would not take/u);
    const odd = storeOn(
      through((command) => (command instanceof DeleteCommand ? Promise.reject(new Error("denied")) : undefined))
    );
    await expect(odd.purgeGame(other.game.record.gameId)).rejects.toThrow("denied");
    await expect(odd.clearDeadline(other.game.record.gameId, 1)).rejects.toThrow("denied");
  }, 60_000);

  it("gives up on an entry that keeps being refused and then is not there", async () => {
    const store = storeOn(
      through((command) => (command instanceof PutCommand ? Promise.reject(failedCondition()) : undefined))
    );
    await expect(store.appendItem("g" as never, { channel: "chat", payload: 1, sequence: 0 }, 1)).rejects.toThrow(
      /vanishing/u
    );
  });

  it("never calls an entry DynamoDB kept refusing for contention kept", async () => {
    const store = storeOn(
      through((command) =>
        command instanceof PutCommand ? Promise.reject(cancelled("TransactionConflict")) : undefined
      )
    );
    await expect(store.appendItem("g" as never, { channel: "chat", payload: 1, sequence: 0 }, 1)).rejects.toThrow(
      /contention/u
    );
  });

  it("is the table the CDK stack will build", async () => {
    const { gameTable } = await import("../../server/store/table");
    expect(gameTable.keySchema).toEqual({ partitionKey: "PK", sortKey: "SK" });
    expect(gameTable.globalSecondaryIndexes.map((index) => index.name)).toEqual(["GSI1", "GSI2"]);
    expect(gameTable.ttlAttribute).toBe("ttl");
  });
});
