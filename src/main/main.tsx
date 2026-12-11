import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { HashRouter } from "react-router";
import { App } from "./app";
import { keepSound, storedSound } from "./audio/stored";
import { connectionHint, createClientSwitch, savingData } from "./connection";
import { startDisplay } from "./display";
import type { DraftBody, FactionId } from "./engine/types";
import type { Advice } from "./game/advice";
import type { GameClient } from "./game/client";
import { GameClientContext, RegistryContext } from "./hooks";
import { createGameSeam, deferredRegistry, installGameSeam, noteChunkFailure } from "./runtime/seam";
import { browserPlatform, watchInstall } from "./pwa/installStore";
import { registerWorker } from "./pwa/register";
import { updatedSinceLastVisit } from "./pwa/updateNote";
import { storedDisplay } from "./state/displaySlice";
import { addInfoNotification } from "./state/notificationSlice";
import { loadSiteConfig, siteValue } from "./siteConfig";
import { createShellStore } from "./state/shellStore";
import { initialUiState, keepUiPrefs, storedUiPrefs } from "./state/uiSlice";
import "./style.scss";

async function bootstrap(): Promise<void> {
  // Before the first await: the browser's install prompt may fire while the rest loads.
  watchInstall(browserPlatform());
  // The stage's online addresses (/config.json), fetched beside the rest of the start; awaited only where online play is decided.
  const siteConfigured = loadSiteConfig();
  const root = document.querySelector<HTMLElement>("#app");
  if (root === null) throw new Error("App root element was not found.");

  // The store starts as a skeleton; the game (engine, AI, schemas, registry, host, its reducers)
  // joins it through the seam when a game is created, resumed or joined, and in idle time after
  // the first screen has painted (`runtime/seam.ts`).
  const client = createClientSwitch();
  const store = createShellStore({
    client,
    preloadedState: {
      audio: storedSound(() => window.localStorage, connectionHint()),
      display: storedDisplay(() => window.localStorage),
      ui: initialUiState(storedUiPrefs(() => window.localStorage))
    }
  });
  const seam = createGameSeam({ client, importInstall: () => import("./runtime/install"), store });
  installGameSeam(seam);
  const registry = deferredRegistry(seam);
  // The levels are kept from the first moment, not when the sound code has loaded: a slider moved and the page left at once must not be lost,
  // however busy the page is loading the game.
  let { audio: heardAudio, ui: heardUi } = store.getState();
  store.subscribe(() => {
    const { audio, ui } = store.getState();
    if (audio !== heardAudio) keepSound(() => window.localStorage, audio);
    // What the player has read and how Manifest is shown are kept on this device.
    if (ui.prefs !== heardUi.prefs) keepUiPrefs(() => window.localStorage, ui.prefs);
    heardAudio = audio;
    heardUi = ui;
  });
  startDisplay({ registry, root: document.documentElement, storage: () => window.localStorage, store });

  // What the screens ask the host directly (advice, an online game's talk): the switch, so it is whichever client is in use.
  let asked: GameClient = client;
  // The browser tests may hand the game a board it could not reach by play (a pact with a computer side); never in a real build.
  if (import.meta.env.MODE === "e2e") {
    (window as unknown as { __e2eStore?: unknown }).__e2eStore = store;
    // And the host's advice, so a shot can show a verdict that play does not reach easily (a close call, a private reason).
    let given: ((asker: FactionId, body: DraftBody) => Advice) | undefined;
    (window as unknown as { __e2eAdvise?: unknown }).__e2eAdvise = (ask: typeof given) => {
      given = ask;
    };
    asked = {
      ...client,
      advise: (asker, body) => (given === undefined ? client.advise(asker, body) : Promise.resolve(given(asker, body)))
    };
  }

  // Offline play: the worker registers in a production build only, and updates apply on the next launch.
  void registerWorker(navigator, import.meta.env.PROD && import.meta.env.MODE !== "e2e");
  const build = document.querySelector<HTMLMetaElement>("meta[name=build-commit]")?.content ?? null;
  if (updatedSinceLastVisit(window.localStorage, build)) store.dispatch(addInfoNotification({ code: "app-updated" }));

  // Sound loads beside the first screen and never holds it up; without it the game is silent.
  import("./audio/browser")
    .then(({ startBrowserSound }) => {
      startBrowserSound(store, registry);
    })
    .catch(() => undefined);

  // Online play and monitoring load only where this build has an online address or monitoring set up.
  await siteConfigured;
  const boot = hasOnlineBuild() ? await import("./screens/online/boot") : undefined;
  const Online = boot?.OnlineProvider ?? (({ children }: { readonly children: ReactNode }) => <>{children}</>);
  createRoot(root).render(
    <StrictMode>
      <Provider store={store}>
        <RegistryContext value={registry}>
          <GameClientContext value={asked}>
            <Online switchClient={client.use}>
              <HashRouter>
                <App />
              </HashRouter>
            </Online>
          </GameClientContext>
        </RegistryContext>
      </Provider>
    </StrictMode>
  );
  boot?.startOnlineBoot(window.location.search);
  // After the Start screen has painted, so the first tap finds the game ready. A player who asked to save data,
  // with no worker yet to fetch it all anyway, waits for the tap (or the first touch of the Start screen).
  window.addEventListener("vite:preloadError", () => {
    noteChunkFailure();
  });
  if (!savingData(connectionHint()) || ("serviceWorker" in navigator && navigator.serviceWorker.controller !== null))
    requestAnimationFrame(() => {
      seam.warm();
    });
}

/** True where the site has an online address or monitoring (from the build or the stage's /config.json). */
const hasOnlineBuild = (): boolean => siteValue("VITE_API_URL") !== "" || siteValue("VITE_RUM_APP_ID") !== "";

void bootstrap();
