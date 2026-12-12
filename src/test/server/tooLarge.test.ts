import { describe, expect, it } from "vitest";
import type { GameId } from "../../main/game/types";
import { StoreError, type GameStore } from "../../server/store/port";
import { resolveTurn, type LogLine, type TurnDeps } from "../../server/turn";
import { scenario, scenarioVersion } from "./fixtures";
import { bodyOf, harness, started } from "./http/harness";

describe("a game that has grown too large to save", () => {
  it("is parked, not retried for ever: stopped with its reason, its deadline cleared, one error line, and the host told why", async () => {
    const h = harness();
    const { gameId } = await started(h, 30);
    expect(await h.store.getDeadline(gameId as GameId)).toBeDefined();
    // Every save that carries a resolved turn is too large, as a runaway record would be.
    const big: GameStore = {
      ...h.store,
      saveGame: (record, expected, now, change) => {
        if ((change?.newTurns?.length ?? 0) > 0)
          return Promise.reject(new StoreError("too-large", "The report is larger than 350000 bytes once compressed."));
        return h.store.saveGame(record, expected, now, change);
      }
    };
    const lines: LogLine[] = [];
    const deps: TurnDeps = {
      entropy: () =>
        Promise.resolve({ nextPlanning: new Uint8Array(32).fill(1), resolution: new Uint8Array(32).fill(2) }),
      log: (line) => {
        lines.push(line);
      },
      now: () => h.clock.now,
      scenarios: () => ({ scenario, version: scenarioVersion }),
      stage: "test",
      store: big
    };
    for (const [person, faction] of [
      ["ana", "republic"],
      ["bea", "north"]
    ] as const)
      await handle(h, person, faction, gameId);
    const result = await resolveTurn(deps, gameId as GameId, "all-sent");
    expect(result.outcome).toBe("too-large");
    const record = (await h.store.loadGame(gameId as GameId, { now: h.clock.now, turns: "none" }))?.record;
    expect(record).toMatchObject({ status: "stopped", stopReason: "too-large" });
    expect(record?.state.turnNumber).toBe(1);
    expect(await h.store.getDeadline(gameId as GameId)).toBeUndefined();
    expect(lines.filter((line) => line.outcome === "too-large")).toHaveLength(1);
    expect(lines.at(-1)).toMatchObject({
      action: "ResolveTurn",
      error: expect.stringContaining("larger than") as unknown
    });
    // A second call finds a stopped game and does nothing.
    expect((await resolveTurn(deps, gameId as GameId, "all-sent")).outcome).toBe("stopped");
    const game = bodyOf(await h.call("ana", "GetGame", { gameId }))["game"];
    expect(game).toMatchObject({ reason: "too-large", status: "STOPPED" });
  });

  it("checks the save that parks it: a lost race is decided again, a store that stays busy says contention", async () => {
    const h = harness();
    const { gameId } = await started(h, 30);
    for (const [person, faction] of [
      ["ana", "republic"],
      ["bea", "north"]
    ] as const)
      await handle(h, person, faction, gameId);
    let parks = 0;
    const store = (parkAnswer: () => Promise<{ ok: false; reason: "contention" } | undefined>): GameStore => ({
      ...h.store,
      saveGame: async (record, expected, now, change) => {
        if ((change?.newTurns?.length ?? 0) > 0)
          return Promise.reject(new StoreError("too-large", "The report is larger than 350000 bytes once compressed."));
        parks += 1;
        return (await parkAnswer()) ?? h.store.saveGame(record, expected, now, change);
      }
    });
    const deps = (given: GameStore): TurnDeps => ({
      entropy: () =>
        Promise.resolve({ nextPlanning: new Uint8Array(32).fill(1), resolution: new Uint8Array(32).fill(2) }),
      log: () => undefined,
      now: () => h.clock.now,
      scenarios: () => ({ scenario, version: scenarioVersion }),
      stage: "test",
      store: given
    });
    const busy = store(() => Promise.resolve({ ok: false, reason: "contention" }));
    expect((await resolveTurn(deps(busy), gameId as GameId, "all-sent")).outcome).toBe("contention");
    expect(parks).toBe(4);
    let first = true;
    const once = store(() => {
      const answer = first ? { ok: false as const, reason: "contention" as const } : undefined;
      first = false;
      return Promise.resolve(answer);
    });
    expect((await resolveTurn(deps(once), gameId as GameId, "all-sent")).outcome).toBe("too-large");
  });
});

async function handle(
  h: ReturnType<typeof harness>,
  person: "ana" | "bea",
  factionId: string,
  gameId: string
): Promise<void> {
  const { handle: run } = await import("../../server/http/handlers");
  const { people } = await import("./http/harness");
  await run(
    "StopSeat",
    { ...h.deps, startJob: () => Promise.resolve() },
    { playerId: people[person] },
    { factionId, gameId, revision: 0, turnNumber: 1 }
  );
}
