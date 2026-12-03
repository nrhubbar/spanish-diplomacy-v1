import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { HashRouter } from "react-router";
import { App } from "./app";
import { storedSound } from "./audio/stored";
import { connectionHint } from "./connection";
import { startDisplay } from "./display";
import { RegistryContext } from "./hooks";
import type { PackageSources } from "./scenarios/registry";
import { storedDisplay } from "./state/displaySlice";
import { addErrorNotification } from "./state/notificationSlice";
import { createAppStore } from "./state/store";
import "./style.scss";

async function bootstrap(): Promise<void> {
  const root = document.querySelector<HTMLElement>("#app");
  if (root === null) throw new Error("App root element was not found.");

  // Test fixtures register only in the e2e build mode; this branch is removed from production builds.
  const extraSources: PackageSources[] = import.meta.env.MODE === "e2e"
    ? [(await import("../test/fixtures/scenarios/fixtureSources")).fixtureSources]
    : [];
  // The packages, the loader and Zod load here, outside the initial chunk.
  const { loadBuiltInRegistry } = await import("./scenarios/lazySources");
  const registry = await loadBuiltInRegistry(...extraSources);
  const { createLocalHost, secureSeed } = await import("./game/localHost");
  const client = createLocalHost({ randomSeed: () => secureSeed(window.crypto), scenario: (id) => registry.require(id) });
  const store = createAppStore({ client, preloadedState: { audio: storedSound(() => window.localStorage, connectionHint()), display: storedDisplay(() => window.localStorage) }, registry });
  startDisplay({ registry, root: document.documentElement, storage: () => window.localStorage, store });
  for (const problem of registry.problems) {
    console.error(problem);
    store.dispatch(addErrorNotification("A scenario package failed validation and is unavailable."));
  }

  // Sound loads beside the first screen and never holds it up; without it the game is silent.
  import("./audio/browser").then(({ startBrowserSound }) => { startBrowserSound(store, registry); }).catch(() => undefined);

  createRoot(root).render(
    <StrictMode>
      <Provider store={store}>
        <RegistryContext value={registry}>
          <HashRouter>
            <App />
          </HashRouter>
        </RegistryContext>
      </Provider>
    </StrictMode>
  );
}

void bootstrap();
