// A sea zone's place card and the naval handling around it, on the small sea fixture.
import { describe, expect, it } from "vitest";
import type { TerritoryId, UnitId } from "../../main/engine/types";
import { territoryMarkers, markerRowText } from "../../main/map/markers";
import { forcesText, enemySides } from "../../main/presentation/card/forces";
import { markerDragUnits } from "../../main/presentation/card/unitCard";
import {
  placeCardView,
  chooseTarget,
  offersHere,
  openSubject,
  planOrders,
  propose,
  toggleUnit
} from "../../main/state/planning";
import type { PlanningSession } from "../../main/state/planning";
import { forceBlocks } from "../../main/state/planning/blocks";
import { t } from "../../main/i18n";
import { glyphs } from "../../main/presentation/words/glyphs";
import "../../main/i18n/en/card";
import { emptyDraft } from "../../main/state/session";
import { seaBoard, seaWorld, side, zone } from "../support/seaFixture";
import { testGame } from "../support/support";

const scenario = seaWorld();
const state = seaBoard(scenario, [
  ["frigate-b", "blue", "east-sea", "frigate"],
  ["gunboat-b", "blue", "east-sea", "gunboat"],
  ["foot-r", "red", "west-sea", "foot"],
  ["frigate-r", "red", "west-sea", "frigate"],
  ["foot-b", "blue", "harbor", "foot"],
  ["ship-b", "blue", "harbor", "frigate"]
]);
const blue = side("blue");
const red = side("red");
const unit = (id: string): UnitId => id as UnitId;

function session(at: TerritoryId, factionId = blue): PlanningSession {
  return openSubject(
    {
      draft: { ...emptyDraft },
      factionId,
      game: { assignments: {}, gameId: testGame, history: [], ready: [], scenarioId: "sea" as never, state },
      phase: "planning"
    },
    { kind: "place", territoryId: at }
  );
}

describe("a sea zone's card", () => {
  it("shows the fleets in it, and no holder, income, buildings or recruiting", () => {
    const card = placeCardView(scenario, session(zone("east-sea")), zone("east-sea"));
    expect(card.sea).toBe(true);
    expect(card.units.map((each) => each.id)).toEqual(["frigate-b", "gunboat-b"]);
    expect(card.grid.map((fact) => fact.kind)).not.toContain("money");
    expect(card.grid.map((fact) => fact.kind)).not.toContain("people");
    expect(card.production).toEqual([]);
  });

  it("counts another side's ships apart from its soldiers", () => {
    const card = placeCardView(scenario, session(zone("west-sea")), zone("west-sea"));
    const [theirs] = card.enemy?.sides ?? [];
    expect(theirs).toMatchObject({ factionId: red, ships: 1, units: 1 });
    expect(card.enemy?.count).toContain(
      t("card.countBoth", { ships: t("card.countShips", { count: 1 }), units: t("card.countUnits", { count: 1 }) })
    );
    expect(enemySides(scenario, state, blue, zone("east-sea"))).toEqual([]);
  });

  it("says ships in a forces line, and soldiers alone as units", () => {
    const here = Object.values(state.units).filter((each) => each.territoryId === zone("east-sea"));
    expect(forcesText(scenario, state, here)).toContain(t("card.countShips", { count: 2 }));
    const soldiers = Object.values(state.units).filter((each) => each.id === "foot-b");
    expect(forcesText(scenario, state, soldiers)).toContain(t("card.countUnits", { count: 1 }));
  });

  it("lets a ship sail from the card: Move, a target in another zone, and the order is given", () => {
    let current = session(zone("east-sea"));
    current = toggleUnit(scenario, current, unit("frigate-b"));
    expect(offersHere(scenario, current).map((offer) => offer.kind)).toContain("move");
    current = propose(scenario, current, "move");
    current = chooseTarget(scenario, current, { kind: "territory", territoryId: zone("mid-sea") });
    const [order] = planOrders(current.draft.plan);
    expect(order).toMatchObject({ kind: "move", to: "mid-sea", unitId: "frigate-b" });
  });

  it("lets an army at sea land from the card", () => {
    let current = session(zone("west-sea"), red);
    current = toggleUnit(scenario, current, unit("foot-r"));
    current = propose(scenario, current, "move");
    current = chooseTarget(scenario, current, { kind: "territory", territoryId: zone("westfold") });
    expect(planOrders(current.draft.plan)).toMatchObject([{ kind: "move", to: "westfold", unitId: "foot-r" }]);
  });
});

describe("ships on the map and in the lists", () => {
  it("get a marker in the zone they stand in, their count after the figures", () => {
    const markers = territoryMarkers(scenario, state);
    const east = markers.find((marker) => marker.territoryId === zone("east-sea"));
    expect(east?.rows[0]).toMatchObject({ count: 0, ships: 2, factionId: blue });
    const row = east?.rows[0] ?? { aircraft: 0, attack: 0, count: 0, defence: 0 };
    expect(markerRowText(row)).toBe(`${String(row.attack)}-${String(row.defence)} ${glyphs.anchor}2`);
    // A port's marker counts its soldiers and its ships apart.
    expect(markers.find((marker) => marker.territoryId === zone("harbor"))?.rows[0]).toMatchObject({
      count: 1,
      ships: 1
    });
  });

  it("drag a port's soldiers, or its ships when there are none, and everything at sea", () => {
    expect(markerDragUnits(scenario, state, blue, zone("harbor"))).toEqual(["foot-b"]);
    expect(markerDragUnits(scenario, state, blue, zone("east-sea"))).toEqual(["frigate-b", "gunboat-b"]);
    const shipsOnly = seaBoard(scenario, [["ship-b", "blue", "harbor", "frigate"]]);
    expect(markerDragUnits(scenario, shipsOnly, blue, zone("harbor"))).toEqual(["ship-b"]);
  });

  it("are not held back from an invasion they cannot join", () => {
    const blocked = forceBlocks(scenario, session(zone("lowlands")), zone("lowlands"));
    expect([...blocked.keys()]).not.toContain("ship-b");
  });
});
