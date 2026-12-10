// The place card's view: what the card shows of a place, built once from the planning session.
import { describe, expect, it } from "vitest";
import { initialGameState } from "../../../main/engine/resolution";
import type { FactionId, Order, TerritoryId, UnitId } from "../../../main/engine/types";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/card";
import { emptyDraft } from "../../../main/state/session";
import {
  type PlanningSession,
  pieceCardView,
  placeCardView,
  planFromOrders,
  unitKey
} from "../../../main/state/planning";
import { faction, spainId, spainWithAir, territory, testGame, unit } from "../../support/support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const madrid = territory("madrid");
const castilla = territory("castilla-y-leon");
const wadRas = unit("rep-wad-ras-1");

function session(at: TerritoryId, orders: readonly Order[] = [], ready: readonly FactionId[] = []): PlanningSession {
  return {
    draft: { ...emptyDraft, cursor: { subject: { kind: "place", territoryId: at } }, plan: planFromOrders(orders) },
    factionId: republic,
    game: { assignments: {}, gameId: testGame, history: [], ready, scenarioId: spainId, state: start },
    phase: "planning"
  };
}

describe("the place card's view", () => {
  it("shows the viewer's place with its units and its own order rows, and no invasion", () => {
    const card = placeCardView(scenario, session(madrid), madrid);
    expect(card.sent).toBe(false);
    expect(card.units.length).toBeGreaterThan(0);
    // Nothing is ticked yet, so the place offers only what it does itself; Recruit has its own section.
    expect(card.rows.map((row) => row.kind)).toEqual(["reinforce"]);
    expect(card.invasion).toBeUndefined();
    expect(card.facts.holderFactionId).toBe(republic);
  });

  it("lists a move that touches the place apart from the moves of its own units", () => {
    const move: Order = { factionId: republic, from: madrid, kind: "move", to: castilla, unitId: wadRas };
    expect(placeCardView(scenario, session(madrid, [move]), madrid).ordersHere).toEqual([]);
    const there = placeCardView(scenario, session(castilla, [move]), castilla);
    expect(there.ordersHere.map((row) => row.keys)).toEqual([[unitKey(wadRas)]]);
  });

  it("shows an enemy place's forces, what could join them, and the invasion being assembled", () => {
    const card = placeCardView(scenario, session(castilla), castilla);
    const [first] = card.enemy?.sides ?? [];
    expect(first?.unitsLabel).toBe(t("card.enemyUnits", { side: first?.side }));
    expect(first?.mostDefence).toBeGreaterThanOrEqual(first?.defence ?? 0);
    expect(card.units).toEqual([]);
    const total = card.invasion?.forces.reduce((sum, force) => sum + force.unitIds.length, 0) ?? 0;
    expect(card.invasion?.count).toBe(t("card.invadeTicked", { count: 0, total }));
    expect(card.invasion?.adding).toBe(0);
  });

  it("is read only once the orders are sent", () => {
    expect(placeCardView(scenario, session(madrid, [], [republic]), madrid).sent).toBe(true);
  });

  it("gives a piece of the viewer's its order and rows, and another side's only what it is", () => {
    const fighters = unit("rep-ni52-fighters");
    const patrol: Order = {
      factionId: republic,
      kind: "air-mission",
      mission: { kind: "patrol", territoryId: madrid },
      unitId: fighters
    };
    const own = pieceCardView(scenario, session(madrid, [patrol]), madrid, fighters);
    expect(own.order).toEqual({ key: unitKey(fighters), name: expect.any(String), text: t("card.unitFlying") });
    expect(own.rows.length).toBeGreaterThan(0);
    const theirs = Object.values(start.units).find((each) => each.factionId !== republic)?.id as UnitId;
    const other = pieceCardView(scenario, session(madrid), start.units[theirs]!.territoryId, theirs);
    expect([other.order, other.rows]).toEqual([undefined, []]);
  });
});
