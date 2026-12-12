import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveTurn } from "../../main/engine/resolution";
import { entropyBytes, entropyRolls, fromHex, toHex } from "../../main/engine/rolls";
import type { GameEvent } from "../../main/game/client";
import { createLocalHost, e2eEntropy, secureEntropy } from "../../main/game/localHost";
import { playerView } from "../../main/game/projection";
import { applyCommand, createGame, drawEntropy, replayTurn } from "../../main/game/service";
import type { GameId, GameRecord, ResolveEntropy, PlayerId, Seat } from "../../main/game/types";
import { seededEntropy } from "../../sim/entropy";
import { faction, seedNextGame, shippedRegistry, spainId, spainWithAir, testHost } from "../support/support";

const scenario = spainWithAir();
const [republic, north, south] = [faction("republic"), faction("north"), faction("south")];
const ana = "ana" as PlayerId;
const computer: Seat = { kind: "computer" };

const bytesOf = (fill: number): Uint8Array => new Uint8Array(entropyBytes).fill(fill);
const draws = (source: () => number, count = 8): number[] => Array.from({ length: count }, () => source());

function allComputer(planning: Uint8Array): GameRecord {
  return createGame(
    scenario,
    {
      gameId: "g" as GameId,
      scenarioVersion: "v",
      seats: { [republic]: computer, [north]: computer, [south]: computer },
      timerMinutes: 0
    },
    0,
    planning
  );
}

function advance(record: GameRecord, entropy: ResolveEntropy): GameRecord {
  const result = applyCommand(
    scenario,
    record,
    ana,
    { kind: "advance", turnNumber: record.state.turnNumber },
    0,
    entropy
  );
  if (!result.ok) throw new Error(JSON.stringify(result.refusal));
  return result.record;
}

describe("a turn's entropy", () => {
  it("gives the same dice for the same bytes, and different dice for different bytes", () => {
    expect(draws(entropyRolls(bytesOf(7)).stream("battle", 3, 0))).toEqual(
      draws(entropyRolls(bytesOf(7)).stream("battle", 3, 0))
    );
    expect(draws(entropyRolls(bytesOf(7)).stream("battle", 3, 0))).not.toEqual(
      draws(entropyRolls(bytesOf(8)).stream("battle", 3, 0))
    );
    expect(draws(entropyRolls(bytesOf(7)).computer(3, 1))).not.toEqual(draws(entropyRolls(bytesOf(8)).computer(3, 1)));
  });

  it("gives the same turn result for the same bytes", () => {
    const record = allComputer(seededEntropy(1)());
    const submissions = scenario.factions.map((entry) => ({
      factionId: entry.id,
      orders: record.orders[entry.id]?.orders ?? []
    }));
    const run = (fill: number) =>
      JSON.stringify(resolveTurn(scenario, record.state, submissions, entropyRolls(bytesOf(fill))));
    expect(run(5)).toBe(run(5));
  });

  it("never shares a stream between two turns, kinds or indexes", () => {
    const rolls = entropyRolls(bytesOf(9));
    const seen = new Set<string>();
    for (const turn of [1, 2, 3]) {
      for (const index of [0, 1]) {
        for (const kind of ["battle", "weather", "raid", "general-death", "air-battle"] as const)
          seen.add(draws(rolls.stream(kind, turn, index)).join());
        seen.add(draws(rolls.computer(turn, index)).join());
      }
    }
    expect(seen.size).toBe(3 * 2 * 6);
  });

  it("refuses bytes of the wrong length", () => {
    expect(() => allComputer(new Uint8Array(16))).toThrow(/32 bytes/);
  });

  it("round-trips through hex", () => {
    expect(fromHex(toHex(bytesOf(171)))).toEqual(bytesOf(171));
    expect(toHex(bytesOf(171))).toBe("ab".repeat(32));
  });
});

describe("the record keeps each turn's bytes for replay", () => {
  it("reproduces a resolved turn from its recorded bytes", () => {
    const port = seededEntropy(4);
    const before = allComputer(port());
    const after = advance(before, drawEntropy(port));
    const turn = after.turns[0];
    expect(turn).toBeDefined();
    const submissions = scenario.factions.map((entry) => ({
      factionId: entry.id,
      orders: before.orders[entry.id]?.orders ?? []
    }));
    const replayed = replayTurn(
      scenario,
      before.state,
      submissions,
      turn?.entropy.resolution ?? "",
      scenario.factions.map((entry) => entry.id)
    );
    expect(replayed.outcomes).toEqual(after.report?.outcomes);
    expect(replayed.finalState).toEqual(after.report?.finalState);
    expect(turn?.entropy.planning).toMatch(/^[0-9a-f]{64}$/);
    expect(turn?.entropy.resolution).not.toBe(turn?.entropy.planning);
  });

  it("holds no game-long seed: the record has no seed fields", () => {
    const record = allComputer(seededEntropy(2)());
    for (const key of ["seed", "seedChosen", "rollScheme"]) expect(Object.keys(record)).not.toContain(key);
  });
});

describe("the entropy a caller supplies", () => {
  it("is one pair per call: never throws, and no bytes are used twice across resolving and opening", () => {
    const port = seededEntropy(12);
    let record = allComputer(port());
    const used = [record.planningEntropy];
    for (let turn = 0; turn < 4; turn += 1) {
      record = advance(record, drawEntropy(port));
      used.push(record.turns.at(-1)?.entropy.resolution ?? "", record.planningEntropy);
    }
    expect(used.every((value) => /^[0-9a-f]{64}$/.test(value))).toBe(true);
    expect(new Set(used).size).toBe(used.length);
    expect(record.turns.map((turn) => turn.entropy.planning)).toEqual(
      used.filter((_value, index) => index % 2 === 0).slice(0, 4)
    );
  });

  it("drops what a command does not use, and the bytes it holds never reach the record", () => {
    const record = allComputer(seededEntropy(3)());
    const pair = drawEntropy(seededEntropy(99));
    const result = applyCommand(scenario, record, ana, { kind: "expire", turnNumber: 1 }, 0, pair);
    expect(result).toEqual({ ok: true, record });
    expect(JSON.stringify(result)).not.toContain(toHex(pair.resolution));
  });

  it("opens a turn from its recorded planning bytes to the same weather and computer orders", () => {
    const planning = seededEntropy(21)();
    const first = allComputer(planning);
    const again = allComputer(fromHex(first.planningEntropy));
    expect([again.state.weather, again.orders]).toEqual([first.state.weather, first.orders]);
    const port = seededEntropy(22);
    const before = advance(first, drawEntropy(port));
    const after = advance(before, drawEntropy(port));
    const turn = before.turns[0];
    const replayed = advance(first, {
      nextPlanning: fromHex(before.planningEntropy),
      resolution: fromHex(turn?.entropy.resolution ?? "")
    });
    expect([replayed.state.weather, replayed.orders]).toEqual([before.state.weather, before.orders]);
    expect(JSON.stringify(replayed)).toBe(JSON.stringify(before));
    expect(after.state.turnNumber).toBe(3);
  });
});

describe("hex entropy", () => {
  it.each(["zz", "abc", "AB", "0g"])("refuses %s rather than reading it as zeros", (text) => {
    expect(() => fromHex(text)).toThrow("not lowercase hex");
  });
});

describe("what players are sent", () => {
  it("holds no seed and no entropy, for any seat or none", () => {
    const port = seededEntropy(6);
    let record = allComputer(port());
    const secrets: string[] = [];
    let checked = 0;
    for (let turn = 0; turn < 3; turn += 1) {
      record = advance(record, drawEntropy(port));
      secrets.push(
        ...record.turns.flatMap((entry) => [entry.entropy.planning, entry.entropy.resolution]),
        record.planningEntropy
      );
    }
    const seats = {
      [republic]: { kind: "human", playerId: ana },
      [north]: { kind: "human", playerId: ana },
      [south]: computer
    } as GameRecord["seats"];
    for (const ended of [record, { ...record, seats, status: "ended" as const }]) {
      for (const viewer of [undefined, republic, north, south]) {
        const sent = JSON.stringify(playerView(scenario, { ...ended, seats }, ana, viewer));
        for (const secret of secrets.filter((value) => value !== "")) {
          expect(sent).not.toContain(secret);
          checked += 1;
        }
        expect(sent).not.toMatch(/entropy|"seed/i); // wording-ok: author or tool message, fixture or id, not player wording
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("holds none in anything the local host sends", () => {
    // wording-ok: author or tool message, fixture or id, not player wording
    const filled = {
      getRandomValues: <T extends ArrayBufferView | null>(array: T): T => {
        new Uint8Array((array as ArrayBufferView).buffer).fill(0xab);
        return array;
      }
    };
    const events: GameEvent[] = [];
    const client = createLocalHost({ random: filled, scenario: (id) => shippedRegistry().require(id) });
    client.subscribe((event) => events.push(event));
    client.send({
      assignments: { north: "computer", republic: "local-human", south: "computer" } as never, // wording-ok: author or tool message, fixture or id, not player wording
      kind: "create", // wording-ok: author or tool message, fixture or id, not player wording
      scenarioId: spainId,
      timerMinutes: 0
    });
    const game = client.record();
    client.send({
      command: { factionId: republic, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 }, // wording-ok: author or tool message, fixture or id, not player wording
      gameId: game?.gameId ?? ("" as GameId), // wording-ok: author or tool message, fixture or id, not player wording
      kind: "game" // wording-ok: author or tool message, fixture or id, not player wording
    });
    expect(client.record()?.turns).toHaveLength(1);
    const sent = JSON.stringify(events);
    expect(sent).not.toContain("abab");
    expect(sent).not.toMatch(/entropy|"seed/i);
  });
});

describe("the local host", () => {
  it("draws 32 fresh bytes from the secure source for each turn", () => {
    let calls = 0;
    const lengths: number[] = [];
    const fake = {
      getRandomValues: <T extends ArrayBufferView | null>(array: T): T => {
        calls += 1;
        lengths.push((array as ArrayBufferView).byteLength);
        new Uint8Array((array as ArrayBufferView).buffer).fill(calls);
        return array;
      }
    };
    const client = createLocalHost({ random: fake, scenario: (id) => shippedRegistry().require(id) });
    client.send({
      assignments: { north: "computer", republic: "local-human", south: "computer" } as never,
      kind: "create",
      scenarioId: spainId,
      timerMinutes: 0
    });
    expect(calls).toBe(1);
    const gameId = client.record()?.gameId ?? ("" as GameId);
    client.send({
      command: { factionId: republic, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 },
      gameId,
      kind: "game"
    });
    // The resolution drew once, and so did the opening of turn 2.
    expect(calls).toBe(3);
    expect(lengths).toEqual([32, 32, 32]);
    const record = client.record();
    expect(record?.turns[0]?.entropy).toEqual({ planning: toHex(bytesOf(1)), resolution: toHex(bytesOf(2)) });
    expect(record?.planningEntropy).toBe(toHex(bytesOf(3)));
  });

  it("lets a test name the seed of a second game on the same host", () => {
    const client = testHost();
    const make = () => {
      seedNextGame("5");
      client.send({
        assignments: { north: "computer", republic: "local-human", south: "computer" } as never,
        kind: "create",
        scenarioId: spainId,
        timerMinutes: 0
      });
      return client.record()?.planningEntropy;
    };
    const first = make();
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(make()).toBe(first);
  });

  it("makes its draws from the platform's source by default", () => {
    expect(secureEntropy(globalThis.crypto)).toHaveLength(entropyBytes);
    expect(toHex(secureEntropy(globalThis.crypto))).not.toBe(toHex(secureEntropy(globalThis.crypto)));
  });
});

describe("the browser tests' seeded dice", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("repeat for one seed and key, differ by seed and by key, and exist only in the e2e build", () => {
    vi.stubEnv("MODE", "e2e");
    const first = e2eEntropy("t1|0", "one");
    expect(first).toHaveLength(entropyBytes);
    expect(e2eEntropy("t1|0", "one")).toEqual(first);
    expect(e2eEntropy("t1|1", "one")).not.toEqual(first);
    expect(e2eEntropy("t1|0", "two")).not.toEqual(first);
    expect(e2eEntropy("t1|0", undefined)).toBeUndefined();
    vi.stubEnv("MODE", "production");
    expect(e2eEntropy("t1|0", "one")).toBeUndefined();
  });
});
