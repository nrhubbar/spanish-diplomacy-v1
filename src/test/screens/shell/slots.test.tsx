// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it } from "vitest";
import { TopBar } from "../../../main/screens/shell/TopBar";
import { initialGameState } from "../../../main/engine/resolution";
import { testStore, tiny } from "../../support/support";

afterEach(cleanup);

describe("the top bar without an economy or a timer", () => {
  it("shows only whose turn it is, World and Menu", () => {
    const store = testStore();
    const scenario = tiny();
    const { container } = render(
      <Provider store={store}>
        <TopBar
          menuOpen={false}
          onMenu={() => undefined}
          onOpen={() => undefined}
          scenario={scenario}
          state={initialGameState(scenario)}
          viewer={scenario.factions[0]!.id}
        />
      </Provider>
    );
    expect([...container.querySelectorAll(".top-bar > *")].map((element) => element.className)).toEqual([
      "top-side top-turn",
      "top-stats",
      "top-chip top-button top-menu" // wording-ok: author or tool message, fixture or id, not player wording
    ]);
    expect([...container.querySelectorAll(".top-stats > *")].map((element) => element.className)).toEqual([
      "top-chip top-button top-world" // wording-ok: author or tool message, fixture or id, not player wording
    ]);
  });
});
