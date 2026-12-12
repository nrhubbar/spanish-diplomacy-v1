import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlanAnswer, PlanMessage } from "../../main/game/planPool";
import { shippedRegistry, spainId } from "../support/support";

// A planning worker's entry: it loads the scenarios once and answers each seat it is sent.

const loaded = vi.hoisted(() => ({ fail: false }));
vi.mock("../../main/scenarios/appRegistry", () => ({
  loadAppRegistry: () => (loaded.fail ? Promise.reject(new Error("no data")) : Promise.resolve(shippedRegistry()))
}));

interface Scope {
  onmessage: ((event: { readonly data: PlanMessage }) => void) | null;
  postMessage: (answer: PlanAnswer) => void;
}

async function workerScope(): Promise<{ answers: PlanAnswer[]; scope: Scope }> {
  const answers: PlanAnswer[] = [];
  const scope: Scope = { onmessage: null, postMessage: (answer) => answers.push(answer) };
  vi.stubGlobal("self", scope);
  vi.resetModules();
  await import("../../main/game/planWorker");
  return { answers, scope };
}

const message = { id: 3, scenarioId: spainId, scenarioVersion: "not this data" } as unknown as PlanMessage;

afterEach(() => {
  vi.unstubAllGlobals();
  loaded.fail = false;
});

describe("the planning worker", () => {
  it("answers each message against the scenarios it loaded", async () => {
    const { answers, scope } = await workerScope();
    scope.onmessage?.({ data: message });
    await vi.waitFor(() => {
      expect(answers).toEqual([{ error: expect.stringContaining("not this data"), id: 3, ok: false }]);
    });
  });

  it("refuses every seat when its scenarios would not load", async () => {
    loaded.fail = true;
    const { answers, scope } = await workerScope();
    scope.onmessage?.({ data: message });
    await vi.waitFor(() => {
      expect(answers).toEqual([{ error: expect.stringContaining("no data"), id: 3, ok: false }]);
    });
  });
});
