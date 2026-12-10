import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import { afterAll, describe, expect, it } from "vitest";
import type { FactionId, ScenarioId } from "../../main/engine/types";
import { applyCommand, createGame, drawEntropy } from "../../main/game/service";
import type { GameId, GameRecord, PlayerId, Seat } from "../../main/game/types";
import { createDynamoStore } from "../../server/platform/cloud/dynamoStore";
import { itemLimitBytes } from "../../server/store/codec";
import { createMemoryStore } from "../../server/store/memory";
import type { GameStore } from "../../server/store/port";
import { seededEntropy } from "../../sim/entropy";
import { shippedRegistry } from "../support/support";
import { type Emulator, localClient, requireEmulator, startDynamoLocal } from "./dynamoLocal";
import { makeTable } from "./fixtures";
import { worstDiplomacy } from "./worstDiplomacy";

/**
 * The stored record with diplomacy at the scenario's limits, for the biggest scenario (22 sides), through
 * the real store port: it saves, loads back whole, and no item reaches the store's limit.
 */
const started: Emulator | undefined = await startDynamoLocal();
afterAll(() => {
  started?.stop();
});

const europe = shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;
const sides = europe.factions.map((faction) => faction.id);
const [ana, bea] = ["ana" as PlayerId, "bea" as PlayerId];

/**
 * Europe played for real through `turns` turns (two people and twenty computers: every turn full of battles, builds and moves), each
 * step kept; then the last turn's boards (the game and its report) are given the worst diplomacy, so the biggest item is the last.
 */
function busyGame(turns: number): GameRecord[] {
  const seats = Object.fromEntries(
    sides.map((id, index): [FactionId, Seat] => [
      id,
      index === 0
        ? { kind: "human", playerId: ana }
        : index === 1
          ? { kind: "human", playerId: bea }
          : { kind: "computer" }
    ])
  ) as GameRecord["seats"];
  const entropy = seededEntropy(11);
  let record = createGame(
    europe,
    { gameId: "worst-case" as GameId, scenarioVersion: "v1", seats, timerMinutes: 0 },
    0,
    entropy()
  );
  const steps = [record];
  for (let turn = 1; turn <= turns; turn += 1) {
    for (const [index, player] of [ana, bea].entries()) {
      const result = applyCommand(
        europe,
        record,
        player,
        { factionId: sides[index] as FactionId, kind: "end-turn", orders: [], revision: 1, turnNumber: turn },
        0,
        drawEntropy(entropy)
      );
      if (!result.ok) throw new Error(JSON.stringify(result.refusal));
      record = result.record;
    }
    steps.push(record);
  }
  const diplomacy = worstDiplomacy(europe.diplomacy as NonNullable<typeof europe.diplomacy>, sides);
  const report = record.report;
  if (report === undefined) throw new Error("no turn resolved");
  steps[steps.length - 1] = {
    ...record,
    diplomacyActs: {
      by: Object.fromEntries(sides.map((id) => [id, 60])),
      requests: Object.fromEntries(sides.map((id) => [id, { draftId: `${id}-9999`, id: "a".repeat(64) }])),
      turn: record.state.turnNumber
    },
    report: { ...report, finalState: { ...report.finalState, diplomacy } },
    state: { ...record.state, diplomacy }
  };
  return steps;
}

/** What DynamoDB counts of an item: attribute names and values (strings and binary by their bytes; a number at most 21). */
const itemBytes = (row: Record<string, unknown>): number =>
  Object.entries(row).reduce(
    (sum, [name, value]) =>
      sum +
      name.length +
      (typeof value === "string"
        ? new TextEncoder().encode(value).length
        : value instanceof Uint8Array
          ? value.length
          : typeof value === "number"
            ? 21
            : JSON.stringify(value).length),
    0
  );

let busy: GameRecord[] | undefined;

describe("the biggest stored record: Europe's 22 sides, four busy turns, diplomacy at every limit", () => {
  it.each([{ name: "memory" }, { name: "dynamodb" }])(
    "saves each turn and loads back whole through the $name store, with every item under the limit",
    async ({ name }) => {
      if (name === "dynamodb") {
        requireEmulator(started);
        if (started === undefined) return;
      }
      // Played once for both stores: the game is the same, and playing Europe is what takes the time.
      busy ??= busyGame(4);
      const steps = busy;
      const last = steps.at(-1) as GameRecord;
      expect(JSON.stringify(last.state.diplomacy).length).toBeGreaterThan(100_000);
      const client = name === "dynamodb" ? localClient(started?.endpoint ?? "") : undefined;
      const table = `worst-${String(process.pid)}-${Date.now().toString(36)}`;
      if (client !== undefined) await makeTable(client, table);
      const store: GameStore =
        client === undefined
          ? createMemoryStore()
          : createDynamoStore({ client, sleep: () => Promise.resolve(), tableName: table });
      const first = steps[0] as GameRecord;
      expect(await store.createGame({ hostId: ana, inviteCode: "WORSTCASE", record: first }, 1000)).toEqual({
        ok: true
      });
      // The store's own count of versions: one more with each save.
      let stored = first.version;
      for (const [index, step] of steps.slice(1).entries()) {
        const before = steps[index] as GameRecord;
        expect(
          await store.saveGame({ ...step, version: stored + 1 }, stored, 2000 + index, {
            newTurns: step.turns.slice(before.turns.length)
          })
        ).toEqual({ ok: true });
        stored += 1;
      }
      const loaded = await store.loadGame(first.gameId, { now: 3000, turns: "all" });
      expect(loaded?.record).toEqual(JSON.parse(JSON.stringify({ ...last, version: stored })));
      if (client !== undefined) {
        const result = await client.send(
          new QueryCommand({
            ConsistentRead: true,
            ExpressionAttributeValues: { ":pk": `GAME#${first.gameId}` },
            KeyConditionExpression: "PK = :pk",
            TableName: table
          })
        );
        const sizes = (result.Items ?? []).map(
          (row) => [String(row["SK"]).split("#")[0] ?? "", itemBytes(row)] as const
        );
        expect(sizes.map(([kind]) => kind)).toEqual(expect.arrayContaining(["GAME", "REPORT", "TURN"]));
        // Measured (22 sides, four turns, worst diplomacy): about a tenth of the plain size; the biggest item stays far from the 350 kB limit and the 400 kB DynamoDB limit.
        // The bound is the store's own item limit; the share is printed so the headroom stays visible.
        console.info(
          `worst case items: ${sizes.map(([kind, bytes]) => `${kind} ${String(bytes)} bytes = ${((bytes / itemLimitBytes) * 100).toFixed(1)}%`).join(", ")} of the item limit`
        );
        for (const [kind, bytes] of sizes) expect(bytes, kind).toBeLessThan(itemLimitBytes);
        const plain = (kind: string): number =>
          JSON.stringify(kind === "REPORT" ? last.report : kind === "GAME" ? last.state : last.turns.at(-1)).length;
        for (const kind of ["GAME", "REPORT"])
          expect(plain(kind), `${kind} is big enough to be a test`).toBeGreaterThan(200_000);
      }
    },
    300_000
  );
});
