import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import type { createServe as CreateServe } from "../api/serve";

// findBy* and waitFor wait up to 45 s rather than 1 s, for the same reason as the test timeout:
// the first of a file's tests to reach a lazy screen loads all of it (the map's geometry is the
// slowest part), next to every other file, and the wait only lengthens a test that would fail.
// 20 s was not enough when several worktrees ran the full suite at once: the map
// timed out in 6 or 7 files a run, all passing alone. It stays under the 60 s test timeout.
configure({ asyncUtilTimeout: 45_000 });

// Every success a handler gives is checked against what the generated server wrote from it (a member
// the model does not name would be dropped on the way out, so the model must name everything sent),
// and against what the browser's generated client reads back from that.
const dropped: string[] = [];
vi.mock("../api/serve", async (load) => {
  const real = await load<{ createServe: typeof CreateServe }>();
  return {
    ...real,
    createServe: <Context>(run: Parameters<typeof CreateServe<Context>>[0]) => {
      const given = new Map<Context, unknown>();
      const serve = real.createServe<Context>(async (name, input, context) => {
        const body = await run(name, input, context);
        given.set(context, body);
        return body;
      });
      return async (name: Parameters<ReturnType<typeof CreateServe>>[0], json: string, context: Context) => {
        const served = await serve(name, json, context);
        const body = given.get(context);
        given.delete(context);
        if (served.status === 200 && body !== undefined) {
          const sent = JSON.stringify(JSON.parse(JSON.stringify(body)) as unknown);
          const kept = JSON.stringify(served.body === "" ? {} : (JSON.parse(served.body) as unknown));
          if (sorted(sent) !== sorted(kept)) dropped.push(`${name}: ${sent} became ${kept}`);
          // And the browser's client reads what was written as a success.
          const { callApi } = await import("../api/call");
          const read = await callApi(name, JSON.parse(json) as never, () =>
            Promise.resolve({ status: 200, text: served.body })
          );
          if (read.kind !== "ok") dropped.push(`${name}: the client cannot read ${served.body}`);
        }
        return served;
      };
    }
  };
});
const sorted = (json: string): string =>
  JSON.stringify(JSON.parse(json) as unknown, (_key, value: unknown) =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
      : value
  );
afterEach(() => {
  const found = dropped.splice(0);
  expect(found, "the model leaves out a member the server sends").toEqual([]);
});

// Server tests run under Node, which has no DOM: everything below is for jsdom only.
if (typeof HTMLElement !== "undefined") {
  // Screens are drawn with the game already in the store (`createAppStore`): loading it is nothing to do.
  // A test of the real load installs its own seam (`gameSeam.test.tsx`). Imported here, not at the top, so a
  // test file's own `vi.mock` of a module (the languages) is in place before the module first loads.
  beforeEach(async () => {
    const [{ installGameSeam, readySeam }, { HandoffScreen }, { SetupScreen }] = await Promise.all([
      import("../main/runtime/seam"),
      import("../main/screens/HandoffScreen"),
      import("../main/screens/SetupScreen")
    ]);
    installGameSeam(readySeam(undefined, { HandoffScreen, SetupScreen }));
  });

  // jsdom has no layout engine: give elements a desktop-sized box and a ResizeObserver that
  // reports once, so the map camera can frame itself in component tests.
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1280 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 720 });

  class TestResizeObserver {
    readonly #callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.#callback = callback;
    }
    observe(): void {
      queueMicrotask(() => {
        this.#callback([], this);
      });
    }
    unobserve(): void {}
    disconnect(): void {}
  }
  globalThis.ResizeObserver = TestResizeObserver;

  // jsdom does not implement pointer capture.
  HTMLElement.prototype.setPointerCapture = function setPointerCapture(): void {};

  // jsdom does not scroll.
  HTMLElement.prototype.scrollIntoView = function scrollIntoView(): void {};

  // jsdom has `<dialog>` but not its methods: opening sets `open`, closing clears it and says so.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement): void {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement): void {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
}
