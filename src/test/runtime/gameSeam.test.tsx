// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { Suspense } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { createClientSwitch } from "../../main/connection";
import { RegistryContext } from "../../main/hooks";
import { gated } from "../../main/components/GameLoading";
import {
  createGameSeam,
  deferredRegistry,
  forgetChunkFailures,
  type GameSeam,
  installGameSeam,
  type InstalledGame,
  loadGame,
  readySeam,
  whenIdle
} from "../../main/runtime/seam";
import { HandoffScreen } from "../../main/screens/HandoffScreen";
import { SetupScreen } from "../../main/screens/SetupScreen";
import { chooseScenario, openSetup, startGame } from "../../main/state/gameActions";
import { createShellStore } from "../../main/state/shellStore";
import { gamePartsFor } from "../../main/state/store";
import { spainId, testRegistry } from "../support/support";
import { flushPromises } from "../support/flush";

/** The idle warm-up runs only when a test asks for it: on its own it would race the screen's first load on a real timer. */
const neverIdle = (): void => undefined;

/**
 * The game's download as the network gives it: it fails while offline and works once online, however
 * many times the app asks (how often it asks is not part of the contract, and React may render twice).
 */
function network(store: ReturnType<typeof skeleton>["store"]) {
  let online = false;
  let calls = 0;
  return {
    calls: () => calls,
    goOnline: () => {
      online = true;
    },
    importInstall: () => {
      calls += 1;
      return online
        ? Promise.resolve({
            installGame: () => {
              store.provideGame(gamePartsFor(testRegistry()));
              return Promise.resolve(installed());
            }
          })
        : Promise.reject(new Error("offline"));
    }
  };
}

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

const screens = { HandoffScreen, SetupScreen };
const installed = (): InstalledGame => ({ registry: testRegistry(), screens });

/** Puts the ready seam back, as `setup.ts` leaves it, for the next file's tests. */
afterEach(() => {
  cleanup();
  forgetChunkFailures();
  installGameSeam(readySeam(undefined, screens));
});

function skeleton(preloadedState?: Parameters<typeof createShellStore>[0]["preloadedState"]) {
  const client = createClientSwitch();
  return { client, store: createShellStore({ client, ...(preloadedState === undefined ? {} : { preloadedState }) }) };
}

describe("the store without the game", () => {
  it("starts as a skeleton: the session is idle, and the game's slices are absent until it loads", () => {
    const { store } = skeleton();
    const state = store.getState() as unknown as Record<string, unknown>;
    expect(store.getState().game.session).toEqual({ phase: "idle" });
    expect(Object.keys(state).sort()).toEqual([
      "audio",
      "display",
      "game",
      "mapAssets",
      "notifications",
      "timer",
      "tutorial",
      "ui"
    ]);
    // A game action does nothing yet, and nothing throws.
    store.dispatch(openSetup());
    expect(store.getState().game.session).toEqual({ phase: "idle" });
    expect(() => store.dispatch({ type: "unrelated" })).not.toThrow();
  });

  it("refuses the registry before the game has loaded, and gives it after", () => {
    const { store } = skeleton();
    const thunk = (_dispatch: unknown, _state: unknown, extra: { readonly registry: unknown }) => extra.registry;
    expect(() => store.dispatch(thunk as never)).toThrow("The game has not been loaded.");
    store.provideGame(gamePartsFor(testRegistry()));
    expect(store.dispatch(thunk as never)).toBe(testRegistry());
  });

  it("keeps what the store held when the game's reducers are injected, and then answers the game's actions", () => {
    const assignments = { north: "computer", republic: "local-human" } as const;
    const { store } = skeleton({
      display: { size: "large" } as never,
      game: { session: { assignments, phase: "setup", scenarioId: spainId } }
    });
    expect(store.getState().game.session.phase).toBe("setup");
    store.provideGame(gamePartsFor(testRegistry()));
    // The saved setup is still there after injection, in the slices that were held and in the ones that join.
    expect(store.getState().game.session).toEqual({ assignments, phase: "setup", scenarioId: spainId });
    expect(store.getState().display.size).toBe("large");
    expect(store.getState().standing).toEqual({ dugIn: [] });
    expect(store.getState().briefing).toEqual({ autoOpenedFor: [] });
    expect(store.getState().mapLayers.chosen.length).toBeGreaterThan(0);
    store.dispatch(chooseScenario(spainId));
    store.dispatch(startGame());
    expect(store.getState().game.session.phase).toBe("setup");
  });

  it("rehydrates a view of a game saved before the page was reloaded, after the reducers are in", () => {
    const { store } = skeleton();
    store.provideGame(gamePartsFor(testRegistry()));
    store.dispatch(openSetup());
    expect(store.getState().game.session.phase).toBe("setup");
  });
});

describe("the seam", () => {
  const fake = (results: readonly (Error | undefined)[]) => {
    const { client, store } = skeleton();
    let calls = 0;
    const importInstall = vi.fn(() => {
      const failure = results[calls];
      calls += 1;
      return failure === undefined
        ? Promise.resolve({ installGame: () => Promise.resolve(installed()) })
        : Promise.reject(failure);
    });
    const idle = vi.fn((callback: () => void) => {
      callback();
    });
    return { idle, importInstall, seam: createGameSeam({ client, idle, importInstall, store }) };
  };

  it("loads once however often it is asked, and then says ready", async () => {
    const { importInstall, seam } = fake([undefined]);
    expect(seam.status()).toBe("idle");
    const heard: string[] = [];
    seam.subscribe(() => {
      heard.push(seam.status());
    });
    await Promise.all([seam.load(), seam.load()]);
    await seam.load();
    expect(importInstall).toHaveBeenCalledTimes(1);
    expect(heard).toEqual(["loading", "ready"]);
    expect(seam.registry()).toBe(testRegistry());
    expect(seam.screens()).toBe(screens);
  });

  it("fails loudly when the chunk cannot be fetched, and tries again on the next ask", async () => {
    const { importInstall, seam } = fake([new Error("offline"), undefined]);
    await expect(seam.load()).rejects.toThrow("offline");
    expect(seam.status()).toBe("failed");
    await seam.load();
    expect(seam.status()).toBe("ready");
    expect(importInstall).toHaveBeenCalledTimes(2);
  });

  it("warms in idle time, swallowing a failure and going back to idle, and does nothing once started", async () => {
    const { idle, seam } = fake([new Error("offline"), undefined]);
    seam.warm();
    await waitFor(() => {
      expect(seam.status()).toBe("idle");
    });
    expect(idle).toHaveBeenCalledTimes(1);
    seam.warm();
    await waitFor(() => {
      expect(seam.status()).toBe("ready");
    });
    seam.warm();
    expect(idle).toHaveBeenCalledTimes(2);
  });

  it("waits for an idle moment, by requestIdleCallback or else a timer", () => {
    vi.useFakeTimers();
    const callback = vi.fn();
    whenIdle(callback);
    vi.advanceTimersByTime(3000);
    expect(callback).toHaveBeenCalledTimes(1);
    const original = window.requestIdleCallback;
    const request = vi.fn((run: () => void) => {
      run();
      return 0;
    });
    window.requestIdleCallback = request as never;
    whenIdle(callback);
    expect(request).toHaveBeenCalledTimes(1);
    window.requestIdleCallback = original;
    vi.useRealTimers();
  });

  it("answers the registry only once the game is in", async () => {
    const { seam } = fake([undefined]);
    const registry = deferredRegistry(seam);
    expect(registry.problems).toEqual([]);
    expect(() => registry.list()).toThrow("not been loaded");
    await seam.load();
    expect(registry.list().length).toBeGreaterThan(0);
    expect(registry.require(spainId)).toBe(testRegistry().require(spainId));
    expect(registry.peekAssets(spainId)).toBe(testRegistry().peekAssets(spainId));
    await expect(registry.loadAssets(spainId)).resolves.toBeDefined();
  });

  it("really installs the game into a skeleton store: reducers, host, registry", async () => {
    const { client, store } = skeleton();
    const seam = createGameSeam({
      idle: neverIdle,
      client,
      importInstall: () => import("../../main/runtime/install"),
      store
    });
    installGameSeam(seam);
    await loadGame();
    expect(seam.status()).toBe("ready");
    expect(seam.registry()?.list().length).toBeGreaterThan(0);
    store.dispatch(openSetup());
    expect(store.getState().game.session.phase).toBe("setup");
    // The host answers through the client the switch now follows.
    store.dispatch(chooseScenario(spainId));
    store.dispatch(startGame());
    await waitFor(() => {
      expect(store.getState().game.session.phase).not.toBe("setup");
    });
  });
});

describe("the Start screen before the game has loaded", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      addEventListener: vi.fn(),
      matches: true,
      media: query,
      removeEventListener: vi.fn()
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function startScreen(seam: GameSeam, store: ReturnType<typeof skeleton>["store"]) {
    installGameSeam(seam);
    render(
      <Provider store={store}>
        <RegistryContext value={deferredRegistry(seam)}>
          <MemoryRouter initialEntries={["/"]}>
            <App />
          </MemoryRouter>
        </RegistryContext>
      </Provider>
    );
    return userEvent.setup();
  }

  it("paints without the game, says what it is doing on a tap, and opens the setup when the game is in", async () => {
    const { client, store } = skeleton();
    let finish: () => void = () => undefined;
    const seam = createGameSeam({
      idle: neverIdle,
      client,
      importInstall: () =>
        new Promise((resolve) => {
          finish = () => {
            resolve({
              installGame: () =>
                Promise.resolve(installed()).then((game) => {
                  store.provideGame(gamePartsFor(game.registry));
                  return game;
                })
            });
          };
        }),
      store
    });
    const user = startScreen(seam, store);
    const note = screen.getByRole("status");
    expect(note).toBeEmptyDOMElement();
    await user.click(screen.getByRole("button", { name: "Local" }));
    expect(note).toHaveTextContent("Setting up the board.");
    expect(store.getState().game.session.phase).toBe("idle");
    await act(async () => {
      finish();
      await seam.load();
    });
    expect(await screen.findByRole("heading", { name: "Choose the players" })).toBeVisible();
    expect(store.getState().game.session.phase).toBe("setup");
  });

  it("says so when the game cannot be fetched, with Retry that tries again", async () => {
    const { client, store } = skeleton();
    const net = network(store);
    const seam = createGameSeam({ idle: neverIdle, client, importInstall: net.importInstall, store });
    const user = startScreen(seam, store);
    await user.click(screen.getByRole("button", { name: "Local" }));
    expect(await screen.findByText(/could not be loaded/u)).toBeVisible();
    net.goOnline();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Choose the players" })).toBeVisible();
  });

  it("leaves a player who went to Settings meanwhile where they are", async () => {
    const { client, store } = skeleton();
    let finish: () => void = () => undefined;
    const seam = createGameSeam({
      idle: neverIdle,
      client,
      importInstall: () =>
        new Promise((resolve) => {
          finish = () => {
            resolve({
              installGame: () => {
                store.provideGame(gamePartsFor(testRegistry()));
                return Promise.resolve(installed());
              }
            });
          };
        }),
      store
    });
    const user = startScreen(seam, store);
    await user.click(screen.getByRole("button", { name: "Local" }));
    await user.click(screen.getByRole("button", { name: "Settings" }));
    await act(async () => {
      finish();
      await seam.load();
    });
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeVisible();
    expect(store.getState().game.session.phase).toBe("idle");
  });

  it("shows the same calm failure with Retry where a route needs the game, not the error screen", async () => {
    const { client, store } = skeleton();
    const net = network(store);
    const seam = createGameSeam({ idle: neverIdle, client, importInstall: net.importInstall, store });
    installGameSeam(seam);
    render(
      <Provider store={store}>
        <RegistryContext value={deferredRegistry(seam)}>
          <MemoryRouter initialEntries={["/online"]}>
            <App />
          </MemoryRouter>
        </RegistryContext>
      </Provider>
    );
    expect(await screen.findByText(/could not be loaded/u)).toBeVisible();
    expect(screen.queryByText("This screen could not be shown")).toBeNull();
    net.goOnline();
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    // The game loads this time; the online screens then render without their provider here, which is no business of the gate's.
    await waitFor(() => {
      expect(screen.queryByText(/could not be loaded/u)).toBeNull();
    });
  });

  /** A seam whose install is held until `release()`, counting what the store is asked. */
  function held() {
    const { client, store } = skeleton();
    let release: () => void = () => undefined;
    const importInstall = vi.fn(
      () =>
        new Promise<{ readonly installGame: () => Promise<InstalledGame> }>((resolve) => {
          release = () => {
            resolve({
              installGame: () => {
                store.provideGame(gamePartsFor(testRegistry()));
                return Promise.resolve(installed());
              }
            });
          };
        })
    );
    const seam = createGameSeam({ idle: neverIdle, client, importInstall, store });
    const opened = vi.fn();
    store.listenToActions((_before, _after, action) => {
      if (openSetup.match(action)) opened();
    });
    return {
      importInstall,
      opened,
      release: () => {
        release();
      },
      seam,
      store
    };
  }

  it("starts one game however often the player taps while the game loads: the first tap wins", async () => {
    const { opened, release, seam, store } = held();
    const user = startScreen(seam, store);
    const guide = screen.getByRole("button", { name: "Tutorial" });
    const create = screen.getByRole("button", { name: "Local" });
    await user.click(guide);
    await user.click(guide);
    await user.click(create);
    expect(guide).toHaveAttribute("aria-busy", "true");
    expect(create).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Setting up the board.");
    await act(async () => {
      release();
      await seam.load();
    });
    await waitFor(() => {
      expect(opened).toHaveBeenCalledTimes(1);
    });
    await act(flushPromises);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("starts nothing when the player leaves for Settings while the game loads", async () => {
    const { opened, release, seam, store } = held();
    const user = startScreen(seam, store);
    await user.click(screen.getByRole("button", { name: "Local" }));
    await user.click(screen.getByRole("button", { name: "Settings" }));
    await act(async () => {
      release();
      await seam.load();
    });
    await act(flushPromises);
    expect(opened).not.toHaveBeenCalled();
  });

  it("starts loading the game on the first touch of a button, before the tap lands", async () => {
    const { importInstall, seam, store } = held();
    const user = startScreen(seam, store);
    expect(importInstall).not.toHaveBeenCalled();
    await user.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("button", { name: "Local" }) });
    expect(importInstall).toHaveBeenCalledTimes(1);
  });

  it("offers Reload after a second failure", async () => {
    const { client, store } = skeleton();
    const seam = createGameSeam({
      idle: neverIdle,
      client,
      importInstall: () => Promise.reject(new Error("gone")),
      store
    });
    const user = startScreen(seam, store);
    await user.click(screen.getByRole("button", { name: "Local" }));
    expect(await screen.findByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Reload" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Reload" })).toBeVisible();
  });

  it("keeps Credits whole when the game cannot load, and shows the map sources on a later visit", async () => {
    const { client, store } = skeleton();
    const net = network(store);
    const seam = createGameSeam({ idle: neverIdle, client, importInstall: net.importInstall, store });
    const user = startScreen(seam, store);
    await user.click(screen.getByRole("button", { name: "Credits" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Credits" })).toBeVisible();
    await waitFor(() => {
      expect(net.calls()).toBeGreaterThan(0);
    });
    await act(flushPromises);
    expect(screen.queryByText("This screen could not be shown")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Credits" })).toBeVisible();
    expect(screen.queryByText(/geoBoundaries/)).toBeNull();
    net.goOnline();
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(await screen.findByRole("button", { name: "Credits" }));
    expect(await screen.findByText(/geoBoundaries/)).toBeInTheDocument();
  });

  it("treats a failure of the screen's own chunk like a failure of the game, and retries it", async () => {
    installGameSeam(readySeam(undefined, screens));
    let online = false;
    const Screen = gated<object>(() =>
      online ? Promise.resolve({ default: () => <p>The screen.</p> }) : Promise.reject(new Error("404"))
    );
    render(
      <Suspense fallback={null}>
        <Screen />
      </Suspense>
    );
    expect(await screen.findByText(/could not be loaded/u)).toBeVisible();
    online = true;
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("The screen.")).toBeVisible();
  });
});
