// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { initialGameState } from "../../../main/engine/resolution";
import { selectionRoutes } from "../../../main/presentation/board/routes";
import { faction, spainWithAir, territory, tiny, unit } from "../../support/support";

/** The routes offered for a selection, on shipped Spain. */

const t = territory;

describe("the routes offered for a selection (X5, M1)", () => {
  const scenario = spainWithAir();

  it("offers no routes without a selection, and none under single steps", () => {
    const state = initialGameState(scenario);
    expect(selectionRoutes(scenario, state, faction("republic"), undefined, [], [])?.size).toBe(0);
    expect(
      selectionRoutes(tiny(), state, faction("republic"), t("madrid"), [unit("rep-wad-ras-1")], [])
    ).toBeUndefined();
  });
});
