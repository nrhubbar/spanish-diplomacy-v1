import { type ComponentType, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ClientSwitch } from "../connection";
import type { ScenarioRegistry } from "../scenarios/registry";
import type { AppStore } from "../state/shellStore";

/**
 * The seam between the first load (the shell) and the game: everything a running game needs (the
 * engine, the AI, the scenario schemas and loader, the registry, the wording of the report, the
 * map, the host) is behind `loadGame()`, one dynamic import. This file is the shell's side of it
 * and imports nothing of the game (`scripts/check-budgets.mjs` fails the build if the first load
 * holds any). The game's side is `install.ts`.
 *
 * A lazy feature of the game's own, loaded with the game: `README.md` here, "Adding a lazy feature".
 */

export type GameLoadStatus = "idle" | "loading" | "ready" | "failed";

/** What `install.ts` gives back once the game is in the store. */
export interface InstalledGame {
  readonly registry: ScenarioRegistry;
  readonly screens: GameScreens;
}

/** The game's own screens the shell routes to, handed over by the game once loaded so a route can draw them at once. */
export interface GameScreens {
  readonly HandoffScreen: ComponentType;
  readonly SetupScreen: ComponentType;
}

/** What `install.ts` is asked: the store and the client switch to put the game into. */
export interface InstallContext {
  readonly client: ClientSwitch;
  readonly store: AppStore;
}

export interface GameSeam {
  /** The game's scenario registry once loaded. */
  readonly registry: () => ScenarioRegistry | undefined;
  /** The game's screens once loaded. */
  readonly screens: () => GameScreens | undefined;
  /** Loads the game (once; a call while loading shares it, and a call after a failure tries again). Rejects when the chunk cannot be fetched. */
  readonly load: (quiet?: boolean) => Promise<void>;
  readonly status: () => GameLoadStatus;
  readonly subscribe: (listener: () => void) => () => void;
  /** Loads the game quietly in idle time, so the first tap finds it ready. A failure is swallowed: the tap tries again and says so. `now` skips the wait (a first touch on the Start screen). */
  readonly warm: (now?: boolean) => void;
}

export interface SeamOptions {
  readonly client: ClientSwitch;
  /** The dynamic import of `install.ts`; a function so the bundler splits it and a test can fail it. */
  readonly importInstall: () => Promise<{ readonly installGame: (context: InstallContext) => Promise<InstalledGame> }>;
  /** Runs `callback` when the browser is idle (`requestIdleCallback`, else a short timer). */
  readonly idle?: (callback: () => void) => void;
  readonly store: AppStore;
}

/** Calls `callback` in an idle moment, or soon after where the browser has no `requestIdleCallback`. */
export function whenIdle(callback: () => void): void {
  if (typeof window !== "undefined" && typeof window.requestIdleCallback === "function")
    window.requestIdleCallback(callback, { timeout: 3000 });
  else setTimeout(callback, 200);
}

/**
 * How many times in a row a piece of the game could not be fetched. A browser may keep a failed
 * module fetch for the life of the page, and a deployment while the page is open removes the old
 * hashed files, so after a second failure the note offers Reload (`needsReload`). Vite's own
 * `vite:preloadError` counts too (`main.tsx`).
 */
let chunkFailures = 0;

export function noteChunkFailure(): void {
  chunkFailures += 1;
}

/** For tests: the count starts again. */
export function forgetChunkFailures(): void {
  chunkFailures = 0;
}

export function needsReload(): boolean {
  return chunkFailures >= 2;
}

export function createGameSeam({ client, idle = whenIdle, importInstall, store }: SeamOptions): GameSeam {
  const listeners = new Set<() => void>();
  let status: GameLoadStatus = "idle";
  let registry: ScenarioRegistry | undefined;
  let screens: GameScreens | undefined;
  let pending: Promise<void> | undefined;
  const set = (next: GameLoadStatus): void => {
    status = next;
    for (const listener of [...listeners]) listener();
  };
  const load = (quiet = false): Promise<void> => {
    if (status === "ready") return Promise.resolve();
    pending ??= (async () => {
      set("loading");
      try {
        const { installGame } = await importInstall();
        ({ registry, screens } = await installGame({ client, store }));
        chunkFailures = 0;
        set("ready");
      } catch (error) {
        pending = undefined;
        // A quiet try (the idle warm-up, a first touch) fails without being held against the player.
        if (!quiet) noteChunkFailure();
        set("failed");
        throw error;
      }
    })();
    return pending;
  };
  return {
    load,
    registry: () => registry,
    screens: () => screens,
    status: () => status,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    warm: (now = false) => {
      if (status !== "idle") return;
      const run = (): void => {
        load(true).catch(() => {
          if (status === "failed") set("idle");
        });
      };
      if (now) run();
      else idle(run);
    }
  };
}

/** A registry that answers once the game has loaded: what the screens read through `RegistryContext` while the app starts without it. */
export function deferredRegistry(seam: Pick<GameSeam, "registry">): ScenarioRegistry {
  const loaded = (): ScenarioRegistry => {
    const registry = seam.registry();
    if (registry === undefined) throw new Error("The game has not been loaded.");
    return registry;
  };
  return {
    list: () => loaded().list(),
    loadAssets: (id) => loaded().loadAssets(id),
    peekAssets: (id) => loaded().peekAssets(id),
    get problems() {
      return seam.registry()?.problems ?? [];
    },
    require: (id) => loaded().require(id)
  };
}

/**
 * A seam for a screen drawn on its own (a test, a tool) whose store already holds the game
 * (`createAppStore`): loading is nothing to do, and the screens are the ones given.
 */
export function readySeam(registry: ScenarioRegistry | undefined, screens: GameScreens): GameSeam {
  return {
    load: () => Promise.resolve(),
    registry: () => registry,
    screens: () => screens,
    status: () => "ready",
    subscribe: () => () => undefined,
    warm: () => undefined
  };
}

/** The app's seam; absent in a screen drawn on its own (a test, a tool), where the game is already in the store. */
let installed: GameSeam | undefined;

/** Installs the app's seam. Called once at start (`main.tsx`), and by tests that exercise the real load. */
export function installGameSeam(seam: GameSeam | undefined): void {
  installed = seam;
}

/** Brings the game in: resolves when its reducers are in the store and its host is running. Where no seam is installed the game is already there. */
export function loadGame(): Promise<void> {
  return installed === undefined ? Promise.resolve() : installed.load();
}

/** The game's screens, when the game is already loaded: a route draws them at once instead of waiting a tick on a lazy import. */
export function loadedScreens(): GameScreens | undefined {
  return installed?.screens();
}

/** The game is in the store (true too where no seam is installed). */
export function gameReady(): boolean {
  return installed === undefined || installed.status() === "ready";
}

/** Starts loading the game in idle time; see `GameSeam.warm`. */
export function warmGame(): void {
  installed?.warm();
}

/** What the loader's status is for a screen's own words ("ready" where no seam is installed). */
export function useGameStatus(): GameLoadStatus {
  const seam = installed;
  return useSyncExternalStore(
    (listener) => seam?.subscribe(listener) ?? (() => undefined),
    () => seam?.status() ?? "ready"
  );
}

/** What a screen shows while it brings the game in for the player's tap. */
export interface GameStarter {
  /** The game could not be fetched: show the failure, with Retry (and Reload after a second failure). */
  readonly failed: boolean;
  /** Loading, after a tap. */
  readonly loading: boolean;
  /** Starts the load early, on a touch or focus, before the tap lands. */
  readonly prime: () => void;
  /** Reload the page is the way out: the browser may have kept the failure. */
  readonly reload: boolean;
  /** Tries the last tap again. */
  readonly retry: () => void;
  /**
   * Loads the game, then runs `then` (unless the screen has gone: a player who left meanwhile, to
   * Settings or by Back, is not sent anywhere). While a start waits, further taps are ignored: the
   * first one wins, so two taps never start two games.
   */
  readonly start: (then: () => void) => void;
}

export function useGameStarter(): GameStarter {
  const [state, setState] = useState<"failed" | "idle" | "loading">("idle");
  const last = useRef<(() => void) | undefined>(undefined);
  const waiting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const start = useCallback((then: () => void): void => {
    if (waiting.current) return;
    last.current = then;
    // Already there (the idle warm-up, a second tap): no loading state at all, so the tap is as quick as before.
    if (installed === undefined || installed.status() === "ready") {
      then();
      return;
    }
    waiting.current = true;
    setState("loading");
    installed.load().then(
      () => {
        waiting.current = false;
        if (!mounted.current) return;
        setState("idle");
        then();
      },
      () => {
        waiting.current = false;
        if (mounted.current) setState("failed");
      }
    );
  }, []);
  const retry = useCallback((): void => {
    const then = last.current;
    if (then !== undefined) start(then);
  }, [start]);
  const prime = useCallback((): void => {
    installed?.warm(true);
  }, []);
  return {
    failed: state === "failed",
    loading: state === "loading",
    prime,
    reload: state === "failed" && needsReload(),
    retry,
    start
  };
}
