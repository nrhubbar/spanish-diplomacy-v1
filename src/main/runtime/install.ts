import { createLocalHost, runHostClock } from "../game/localHost";
import { createPlanPool, type PlanWorker, poolSize } from "../game/planPool";
import { loadAppRegistry } from "../scenarios/appRegistry";
import { addErrorNotification } from "../state/notificationSlice";
import { gamePartsFor } from "../state/store";
import { HandoffScreen } from "../screens/HandoffScreen";
import { SetupScreen } from "../screens/SetupScreen";
import type { InstalledGame, InstallContext } from "./seam";

/**
 * The game's side of the seam (`seam.ts`): the one module the first load reaches only through a
 * dynamic import. It brings in the engine, the AI, the schemas and the loader (through the
 * registry), the report wording, the local host and the game's reducers, and puts them into the
 * store. Everything a running game needs but the first screens do not hangs off this file.
 */
export async function installGame({ client, store }: InstallContext): Promise<InstalledGame> {
  const registry = await loadAppRegistry();
  // Manifest wording ships only with a game that has Manifesting.
  if (registry.list().some((summary) => registry.require(summary.id).scenario.manifest !== undefined))
    await import("../presentation/manifest/words");
  // The computer players plan in workers, all at once, so the screen stays live while they think.
  const pool =
    typeof Worker === "undefined"
      ? undefined
      : createPlanPool({
          size: poolSize(navigator.hardwareConcurrency),
          spawn: () =>
            new Worker(new URL("../game/planWorker.ts", import.meta.url), { type: "module" }) as unknown as PlanWorker,
          version: (id) => registry.require(id).version
        });
  pool?.warm();
  const local = createLocalHost({
    random: window.crypto,
    scenario: (id) => registry.require(id),
    ...(pool === undefined ? {} : { planner: pool.planner })
  });
  // The host keeps the time; the screen's timer only shows it.
  runHostClock(local);
  // The store speaks to the in-process host until an online game is opened (`OnlineProvider`).
  client.attachLocal(local);
  store.provideGame(gamePartsFor(registry));
  for (const problem of registry.problems) {
    console.error(problem);
    store.dispatch(addErrorNotification({ code: "packages-invalid" }));
  }
  // The screens the first tap opens come with the game, so they never wait on a second fetch.
  return { registry, screens: { HandoffScreen, SetupScreen } };
}
