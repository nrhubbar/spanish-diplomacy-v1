import { describe, expect, it, vi } from "vitest";
import type { GameId } from "../../main/game/types";
import { createSweep, SweepFailed } from "../../server/app/turn";
import { fetchEntropy } from "../../server/entropy/fetch";
import { cloud } from "../../server/platform/cloud";
import { kmsRandom } from "../../server/platform/cloud/kms";
import { createMemoryStore } from "../../server/store/memory";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { scenarioFiles } from "../../server/turn/scenarioFiles";
import { shippedScenarios } from "../../server/turn/scenarios";
import type { TurnDeps } from "../../server/turn";
import { shippedRegistry } from "../support/support";

describe("bundled scenarios", () => {
  it("are every scenario folder, each named by its own id (npm run server:scenarios writes the list)", () => {
    const folders = readdirSync("src/scenarios", { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(`src/scenarios/${entry.name}/scenario.json`))
      .filter(
        (entry) =>
          (JSON.parse(readFileSync(`src/scenarios/${entry.name}/scenario.json`, "utf8")) as { listed?: boolean })
            .listed !== false
      )
      .map((entry) => entry.name)
      .sort();
    expect(Object.keys(scenarioFiles).sort()).toEqual(folders);
    for (const id of folders) expect((scenarioFiles[id]?.document as { id?: unknown }).id).toBe(id);
  });

  it("carry the versions the app computes, load once each, and know no other id", () => {
    const rules = shippedScenarios();
    for (const id of Object.keys(scenarioFiles)) {
      expect(rules(id)?.version).toBe(shippedRegistry().require(id as never).version);
      expect(rules(id)).toBe(rules(id));
    }
    expect(rules("constructor")).toBeUndefined();
  });
});

describe("KMS entropy", () => {
  it("is one call of 64 bytes, split in two, and never short", async () => {
    const asked: unknown[] = [];
    const bytes = Uint8Array.from({ length: 64 }, (_, i) => i);
    const source = kmsRandom({
      send: (command: unknown) => {
        asked.push((command as { input: unknown }).input);
        return Promise.resolve({ Plaintext: bytes });
      }
    });
    const entropy = await fetchEntropy(source);
    expect(asked).toEqual([{ NumberOfBytes: 64 }]);
    expect([...entropy.resolution]).toEqual([...bytes.slice(0, 32)]);
    expect([...entropy.nextPlanning]).toEqual([...bytes.slice(32)]);
    await expect(
      kmsRandom({ send: () => Promise.resolve({ Plaintext: new Uint8Array(3) }) }).generate(64)
    ).rejects.toThrow("wrong amount");
    await expect(kmsRandom({ send: () => Promise.resolve({}) }).generate(64)).rejects.toThrow("wrong amount");
    await expect(fetchEntropy({ generate: () => Promise.resolve(new Uint8Array(5)) })).rejects.toThrow("wrong amount");
  });
});

describe("the Lambda handler", () => {
  const deps = (over: Partial<TurnDeps> = {}): { deps: TurnDeps; sweeps: number } => {
    const store = createMemoryStore();
    return {
      deps: {
        entropy: () => Promise.reject(new Error("no")),
        log: () => undefined,
        now: () => 1,
        scenarios: shippedScenarios(),
        stage: "t",
        store,
        ...over
      },
      sweeps: 0
    };
  };

  it("sweeps on a schedule and answers with counts only", async () => {
    const out = await createSweep(deps().deps)({ source: "aws.events" });
    expect(out).toEqual({ failed: [], resolved: 0, swept: 0 });
  });

  it("resolves a named game on a direct invoke, and says when it is unknown", async () => {
    const out = await createSweep(deps().deps)({ gameId: "nope" });
    expect(out).toEqual({ failed: [], outcome: "unknown-game", resolved: 0, swept: 0 });
  });

  it("fails the invocation, so it is retried and dead-lettered, when a game failed", async () => {
    const d = deps();
    const store = {
      ...d.deps.store,
      dueDeadlines: () => Promise.resolve([{ at: 0, gameId: "g" as GameId, turnNumber: 1 }]),
      loadGame: () => Promise.reject(new Error("boom"))
    };
    const failed = await createSweep({ ...d.deps, store })({}).catch((error: unknown) => error);
    expect(failed).toBeInstanceOf(SweepFailed);
    expect((failed as SweepFailed).message).toBe("1 game(s) failed: g:Error");
    expect((failed as SweepFailed).summary).toEqual({
      failed: [{ error: "Error", gameId: "g" }],
      resolved: 0,
      swept: 0
    });
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
    const thrown = { ...d.deps, store: { ...store, loadGame: () => Promise.reject("plain") } };
    await expect(createSweep(thrown)({})).rejects.toThrow("g:Error");
  });

  it("builds its platform from the environment", async () => {
    const client = { send: () => Promise.resolve({}) } as never;
    const built = cloud(
      { STAGE: "dev", TABLE_NAME: "t" },
      { client, entropy: { generate: () => Promise.resolve(new Uint8Array(64)) } }
    );
    expect(built.settings).toEqual({ socketPush: false, stage: "dev" });
    expect(() => cloud({ TABLE_NAME: "t" }, { client })).toThrow("The setting STAGE is missing.");
    expect(() => cloud({ STAGE: " ", TABLE_NAME: "t" }, { client })).toThrow("STAGE");
    expect(() => cloud({ STAGE: "dev" }, { client })).toThrow("The setting TABLE_NAME is missing.");
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    built.log({
      action: "ResolveTurn",
      durationMs: 1,
      gameId: "g",
      outcome: "resolved",
      reason: "deadline",
      stage: "dev",
      time: "now"
    });
    expect(spy).toHaveBeenCalledWith(
      JSON.stringify({
        action: "ResolveTurn",
        durationMs: 1,
        gameId: "g",
        outcome: "resolved",
        reason: "deadline",
        stage: "dev",
        time: "now"
      })
    );
    spy.mockRestore();
    expect(built.clock()).toBeGreaterThan(0);
    expect((await fetchEntropy(built.entropy)).resolution).toHaveLength(32);
  });

  it("reads every setting from the environment, in one place", () => {
    const client = { send: () => Promise.resolve({}) } as never;
    const full = cloud(
      {
        SOCKET_ENDPOINT: "https://x/s",
        STAGE: "prod",
        TABLE_NAME: "t",
        VAPID_SECRET_ID: "secret",
        VAPID_SUBJECT: "mailto:a@b.c"
      },
      { client }
    );
    expect(full.settings).toEqual({
      socketPush: true,
      stage: "prod",
      webPush: { secretId: "secret", subject: "mailto:a@b.c" }
    });
    // A key needs its sender's address; no key named is no web push.
    const env = { STAGE: "prod", TABLE_NAME: "t" };
    expect(() => cloud({ ...env, VAPID_SECRET_ID: "secret" }, { client })).toThrow("VAPID_SUBJECT");
    expect(cloud({ ...env, VAPID_SECRET_ID: "" }, { client }).settings.webPush).toBeUndefined();
  });
});
