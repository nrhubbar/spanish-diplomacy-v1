import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { HashRouter } from "react-router";
import { App } from "./app";
import { keepSound, storedSound } from "./audio/stored";
import { connectionHint, createClientSwitch, savingData } from "./connection";
import { startDisplay } from "./display";
import { RegistryContext } from "./hooks";
import { createGameSeam, deferredRegistry, installGameSeam, noteChunkFailure } from "./runtime/seam";
import { browserPlatform, watchInstall } from "./pwa/installStore";
import { registerWorker } from "./pwa/register";
import { updatedSinceLastVisit, updateNoteText } from "./pwa/updateNote";
import { storedDisplay } from "./state/displaySlice";
import { addInfoNotification } from "./state/notificationSlice";
import { createShellStore } from "./state/shellStore";
import "./style.scss";

async function bootstrap(): Promise<void> {
  // Before the first await: the browser's install prompt may fire while the rest loads.
  watchInstall(browserPlatform());
  const root = document.querySelector<HTMLElement>("#app");
  if (root === null) throw new Error("App root element was not found.");

  // The store starts as a skeleton; the game (engine, AI, schemas, registry, host, its reducers)
  // joins it through the seam when a game is created, resumed or joined, and in idle time after
  // the first screen has painted (`runtime/seam.ts`).
  const client = createClientSwitch();
  const store = createShellStore({ client, preloadedState: { audio: storedSound(() => window.localStorage, connectionHint()), display: storedDisplay(() => window.localStorage) } });
  const seam = createGameSeam({ client, importInstall: () => import("./runtime/install"), store });
  installGameSeam(seam);
  const registry = deferredRegistry(seam);
  // The levels are kept from the first moment, not when the sound code has loaded: a slider moved and the page left at once must not be lost,
  // however busy the page is loading the game.
  let heardAudio = store.getState().audio;
  store.subscribe(() => {
    const { audio } = store.getState();
    if (audio === heardAudio) return;
    heardAudio = audio;
    keepSound(() => window.localStorage, audio);
  });
  startDisplay({ registry, root: document.documentElement, storage: () => window.localStorage, store });

  // The browser tests may hand the game a board it could not reach by play (a pact with a computer side); never in a real build.
  if (import.meta.env.MODE === "e2e") {
    (window as unknown as { __e2eStore?: unknown }).__e2eStore = store;
    // And the door to the host's advice, so a shot can show a verdict that play does not reach easily (a close call, a private reason).
    void import("./game/adviceSeam").then(({ provideAdvice }) => { (window as unknown as { __e2eAdvise?: unknown }).__e2eAdvise = provideAdvice; });
  }

  // Offline play: the worker registers in a production build only, and updates apply on the next launch.
  void registerWorker(navigator, import.meta.env.PROD && import.meta.env.MODE !== "e2e");
  const build = document.querySelector<HTMLMetaElement>("meta[name=build-commit]")?.content ?? null;
  if (updatedSinceLastVisit(window.localStorage, build)) store.dispatch(addInfoNotification(updateNoteText()));

  // Sound loads beside the first screen and never holds it up; without it the game is silent.
  import("./audio/browser").then(({ startBrowserSound }) => { startBrowserSound(store, registry); }).catch(() => undefined);

  // Online play and monitoring load only where this build has an online address or monitoring set up.
  const boot = hasOnlineBuild() ? await import("./screens/online/boot") : undefined;
  const Online = boot?.OnlineProvider ?? (({ children }: { readonly children: ReactNode }) => <>{children}</>);
  createRoot(root).render(
    <StrictMode>
      <Provider store={store}>
        <RegistryContext value={registry}>
          <Online switchClient={client.use}>
            <HashRouter>
              <App />
            </HashRouter>
          </Online>
        </RegistryContext>
      </Provider>
    </StrictMode>
  );
  boot?.startOnlineBoot(window.location.search);
  // After the Start screen has painted, so the first tap finds the game ready. A player who asked to save data waits for the tap.
  // A player who asked to save data, with no worker yet to fetch it all anyway, waits for the tap (or the first touch of the Start screen).
  window.addEventListener("vite:preloadError", () => { noteChunkFailure(); });
  if (!savingData(connectionHint()) || ("serviceWorker" in navigator && navigator.serviceWorker.controller !== null)) requestAnimationFrame(() => { seam.warm(); });
}

/** True where the build has an online address or monitoring (build-time values). */
const hasOnlineBuild = (): boolean => (["VITE_API_URL", "VITE_RUM_APP_ID"] as const).some((key) => ((import.meta.env as Record<string, string | undefined>)[key] ?? "") !== "");

void bootstrap();
