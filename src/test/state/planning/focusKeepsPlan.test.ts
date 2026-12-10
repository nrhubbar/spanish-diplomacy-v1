import { describe, expect, it } from "vitest";
import { initialGameState } from "../../../main/engine/resolution";
import type { UnitId } from "../../../main/engine/types";
import {
  cancelProposal,
  chooseProposalTarget,
  clickMapTerritory,
  giveProposal,
  openSubject,
  proposeAction
} from "../../../main/state/gameActions";
import type { PlanningSession } from "../../../main/state/planning";
import { submittedDraftOrders } from "../../../main/state/planning/submitted";
import { emptyDraft } from "../../../main/state/session";
import { faction, shippedRegistry, spainId, spainWithAir, territory, testGame, testStore } from "../../support/support";

/** Spain as shipped, aircraft and generals included, with the Republic planning. */
function planning() {
  const game = {
    assignments: {
      [faction("republic")]: "local-human" as const,
      [faction("north")]: "computer" as const,
      [faction("south")]: "computer" as const
    },
    history: [],
    ready: [],
    scenarioId: spainId,
    gameId: testGame,
    state: initialGameState(spainWithAir())
  };
  return testStore(
    { game: { session: { draft: emptyDraft, factionId: faction("republic"), game, phase: "planning" } } },
    shippedRegistry()
  );
}

const planned = (store: ReturnType<typeof planning>) =>
  submittedDraftOrders((store.getState().game.session as PlanningSession).draft)
    .map((order) => order.kind)
    .sort();

describe("looking at a district never drops planned orders (U-31)", () => {
  it("keeps air missions and a general's sacking through the districts of a Build list, another place, and back", () => {
    const store = planning();
    store.dispatch(openSubject({ kind: "unit", unitId: "rep-general-miaja" as UnitId }));
    store.dispatch(proposeAction("sack"));
    store.dispatch(giveProposal());
    store.dispatch(openSubject({ kind: "unit", unitId: "rep-ni52-fighters" as UnitId }));
    store.dispatch(proposeAction("patrol"));
    store.dispatch(chooseProposalTarget({ kind: "territory", territoryId: territory("madrid") }));
    store.dispatch(giveProposal());
    const before = planned(store);
    expect(before).toEqual(["air-mission", "sack"]);
    // The Build list's districts are rows of Madrid's card; looking at them and leaving changes no order.
    store.dispatch(clickMapTerritory(territory("madrid")));
    store.dispatch(proposeAction("build"));
    store.dispatch(cancelProposal());
    store.dispatch(clickMapTerritory(territory("catalunya")));
    store.dispatch(openSubject(undefined));
    expect(planned(store)).toEqual(before);
  });
});
