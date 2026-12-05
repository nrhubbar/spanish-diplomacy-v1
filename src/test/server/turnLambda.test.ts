// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { GameId } from "../../main/game/types";
import { createSweep } from "../../server/app/turn";
import { fetchEntropy } from "../../server/entropy/fetch";
import { cloud } from "../../server/platform/cloud";
import { kmsRandom } from "../../server/platform/cloud/kms";
import { createMemoryStore } from "../../server/store/memory";
import { bundledScenarios } from "../../server/turn/scenarios";
import type { TurnDeps } from "../../server/turn";
import { shippedRegistry } from "../support";

describe("bundled scenarios", () => {
  it("carry the versions the app computes", () => {
    const rules = bundledScenarios();
    for (const id of ["spanish-civil-war-1936", "third-coalition-1805"]) {
      expect(rules(id as never).version).toBe(shippedRegistry().require(id as never).version);
      expect(rules(id as never)).toBe(rules(id as never));
    }
    expect(() => rules("constructor" as never)).toThrow("Unknown scenario");
  });
});

describe("KMS entropy", () => {
  it("is one call of 64 bytes, split in two, and never short", async () => {
    const asked: unknown[] = [];
    const bytes = Uint8Array.from({ length: 64 }, (_, i) => i);
    const source = kmsRandom({ send: (command: unknown) => { asked.push((command as { input: unknown }).input); return Promise.resolve({ Plaintext: bytes }); } });
    const entropy = await fetchEntropy(source);
    expect(asked).toEqual([{ NumberOfBytes: 64 }]);
    expect([...entropy.resolution]).toEqual([...bytes.slice(0, 32)]);
    expect([...entropy.nextPlanning]).toEqual([...bytes.slice(32)]);
    await expect(kmsRandom({ send: () => Promise.resolve({ Plaintext: new Uint8Array(3) }) }).generate(64)).rejects.toThrow("wrong amount");
    await expect(kmsRandom({ send: () => Promise.resolve({}) }).generate(64)).rejects.toThrow("wrong amount");
    await expect(fetchEntropy({ generate: () => Promise.resolve(new Uint8Array(5)) })).rejects.toThrow("wrong amount");
  });
});

describe("the Lambda handler", () => {
  const deps = (over: Partial<TurnDeps> = {}): { deps: TurnDeps; sweeps: number } => {
    const store = createMemoryStore();
    return { deps: { entropy: () => Promise.reject(new Error("no")), log: () => undefined, now: () => 1, scenarios: bundledScenarios(), stage: "t", store, ...over }, sweeps: 0 };
  };

  it("sweeps on a schedule and answers with counts only", async () => {
    const out = await createSweep(deps().deps)({ source: "aws.events" });
    expect(out).toEqual({ failed: 0, resolved: 0, swept: 0 });
  });

  it("resolves a named game on a direct invoke, and says when it is unknown", async () => {
    const out = await createSweep(deps().deps)({ gameId: "nope" });
    expect(out).toEqual({ failed: 0, outcome: "unknown-game", resolved: 0, swept: 0 });
  });

  it("fails the invocation, so it is retried and dead-lettered, when a game failed", async () => {
    const d = deps();
    const store = { ...d.deps.store, dueDeadlines: () => Promise.resolve([{ at: 0, gameId: "g" as GameId, turnNumber: 1 }]), loadGame: () => Promise.reject(new Error("boom")) };
    await expect(createSweep({ ...d.deps, store })({})).rejects.toThrow("1 game(s) failed");
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
    const thrown = { ...d.deps, store: { ...store, loadGame: () => Promise.reject("plain") } };
    await expect(createSweep(thrown)({})).rejects.toThrow("g:Error");
  });

  it("builds its platform from the environment", async () => {
    const client = { send: () => Promise.resolve({}) } as never;
    const built = cloud({ STAGE: "dev", TABLE_NAME: "t" }, { client, entropy: { generate: () => Promise.resolve(new Uint8Array(64)) } });
    expect(built.settings).toEqual({ socketPush: false, stage: "dev" });
    expect(cloud({ TABLE_NAME: "t" }, { client }).settings.stage).toBe("unknown");
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    built.log({ action: "ResolveTurn", durationMs: 1, gameId: "g", outcome: "resolved", reason: "deadline", stage: "dev", time: "now" });
    expect(spy).toHaveBeenCalledWith(JSON.stringify({ action: "ResolveTurn", durationMs: 1, gameId: "g", outcome: "resolved", reason: "deadline", stage: "dev", time: "now" }));
    spy.mockRestore();
    expect(built.clock()).toBeGreaterThan(0);
    expect((await fetchEntropy(built.entropy)).resolution).toHaveLength(32);
  });

  it("reads every setting from the environment, in one place", () => {
    const client = { send: () => Promise.resolve({}) } as never;
    const full = cloud({ SOCKET_ENDPOINT: "https://x/s", STAGE: "prod", TABLE_NAME: "t", VAPID_SECRET_ID: "secret", VAPID_SUBJECT: "mailto:a@b.c" }, { client });
    expect(full.settings).toEqual({ socketPush: true, stage: "prod", webPush: { secretId: "secret", subject: "mailto:a@b.c" } });
    expect(cloud({ TABLE_NAME: "t", VAPID_SECRET_ID: "secret" }, { client }).settings.webPush?.subject).toBe("https://spanish-diplomacy.invalid");
    // No key named, or no table to keep subscriptions in: no web push.
    expect(cloud({ TABLE_NAME: "t", VAPID_SECRET_ID: "" }, { client }).settings.webPush).toBeUndefined();
    expect(cloud({ VAPID_SECRET_ID: "s" }, { client }).settings.webPush).toBeUndefined();
  });
});
