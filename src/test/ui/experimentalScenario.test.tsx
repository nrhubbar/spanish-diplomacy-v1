// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it } from "vitest";
import { t } from "../../main/i18n";
import "../../main/i18n/en/app";
import { RegistryContext } from "../../main/hooks";
import type { ScenarioRegistry } from "../../main/scenarios/registry";
import { SetupScreen } from "../../main/screens/SetupScreen";
import { chooseScenario, openSetup } from "../../main/state/gameActions";
import { createAppStore } from "../../main/state/store";
import { spainId, testRegistry } from "../support/support";

afterEach(cleanup);

/** The shipped registry, with Spain (the scenario setup opens on) marked experimental or not. */
function registryWith(spainExperimental: boolean): ScenarioRegistry {
  const registry = testRegistry();
  const list = registry
    .list()
    .map((summary) => (summary.id === spainId ? { ...summary, experimental: spainExperimental } : summary));
  return { ...registry, list: () => list };
}

function renderSetup(registry: ScenarioRegistry): void {
  const store = createAppStore({ registry });
  store.dispatch(openSetup());
  render(
    <Provider store={store}>
      <RegistryContext value={registry}>
        <SetupScreen />
      </RegistryContext>
    </Provider>
  );
}

describe("an experimental scenario", () => {
  it("is flagged in the shipped data for the world only", () => {
    const flagged = testRegistry()
      .list()
      .filter((summary) => summary.experimental)
      .map((summary) => summary.id);
    expect(flagged).toEqual(["world-war-1938"]);
  });

  it("shows the Experimental tag after the chosen scenario's name, and in its option", () => {
    renderSetup(registryWith(true));
    expect(screen.getByText(t("app.setup.experimental"))).toBeInTheDocument();
    const spain = testRegistry().require(spainId).scenario.name;
    expect(screen.getByRole("option", { name: t("app.setup.experimentalName", { name: spain }) })).toBeInTheDocument();
  });

  it("shows no tag for a finished scenario, and marks only the experimental options", () => {
    renderSetup(registryWith(false));
    expect(screen.queryByText(t("app.setup.experimental"))).not.toBeInTheDocument();
    const spain = testRegistry().require(spainId).scenario.name;
    expect(screen.getByRole("option", { name: spain })).toBeInTheDocument();
    const world = testRegistry().require("world-war-1938" as never).scenario.name;
    expect(screen.getByRole("option", { name: t("app.setup.experimentalName", { name: world }) })).toBeInTheDocument();
  });
});

describe("the world's default players", () => {
  it("opens with the United States at this device and every other faction the computer's", () => {
    const store = createAppStore({ registry: testRegistry() });
    store.dispatch(openSetup());
    store.dispatch(chooseScenario("world-war-1938" as never));
    const { session } = store.getState().game;
    if (session.phase !== "setup") throw new Error("not in setup");
    const humans = Object.entries(session.assignments).filter(([, kind]) => kind === "local-human");
    expect(humans).toEqual([["united-states", "local-human"]]);
    expect(Object.values(session.assignments).filter((kind) => kind === "computer")).toHaveLength(
      Object.keys(session.assignments).length - 1
    );
  });
});
