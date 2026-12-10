// Every action the queries offer as available, turned into orders, passes the engine's own
// checks against the full state: each order, the whole plan, and the reveal's army checks. A
// greedy plan built only from available offers resolves with nothing refused or held back.
import { describe, expect, it } from "vitest";
import { actionsFor, buildChoices, moveOrdersAlong, recruitChoices, targetsFor } from "../../main/engine/actions";
import { withExtra } from "../../main/engine/actions/plan";
import { judgePlannedMoves } from "../../main/engine/movement/transit";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import {
  isMoveOrder,
  isUnitOrder,
  type FactionId,
  type GameState,
  type Order,
  type Scenario,
  type ScenarioId,
  type TurnOutcome
} from "../../main/engine/types";
import { validateOrder, validateSubmission } from "../../main/engine/validation";
import { viewFor } from "../../main/engine/visibility";
import { shippedRegistry, spainWithAir } from "../support/support";
import { givenAt, placesOf, spainMidGame } from "./sweep";

const europe = (): Scenario => shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;

/** What the engine refuses of each available offer, given on top of `planned`. */
function refusedOffers(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  planned: readonly Order[] = []
): { readonly count: number; readonly refused: readonly string[] } {
  const view = viewFor(scenario, state, factionId);
  const refused: string[] = [];
  let count = 0;
  for (const territoryId of placesOf(scenario, view, factionId)) {
    for (const { label, orders } of givenAt(scenario, view, factionId, territoryId, planned)) {
      count += 1;
      for (const order of orders) {
        const verdict = validateOrder(scenario, state, order);
        if (!verdict.ok) refused.push(`${label}: ${verdict.refusal.code}`);
      }
      const all = withExtra(planned, orders);
      const whole = validateSubmission(scenario, state, factionId, { factionId, orders: all });
      if (!whole.ok) refused.push(`${label}: plan ${whole.refusal.code}`);
      const given = new Set(orders.filter(isUnitOrder).map((order) => order.unitId));
      const held = judgePlannedMoves(scenario, state, all.filter(isMoveOrder)).find(
        ({ army, cause }) => cause !== undefined && army.orders.some((order) => given.has(order.unitId))
      );
      if (held?.cause !== undefined) refused.push(`${label}: held back (${held.cause.reason})`);
    }
  }
  return { count, refused };
}

/** A whole turn's plan from available offers only: recruits and builds while any is offered, Replenish, then every unit moved where it can go. */
function greedyPlan(scenario: Scenario, state: GameState, factionId: FactionId): readonly Order[] {
  const view = viewFor(scenario, state, factionId);
  let planned: readonly Order[] = [];
  const own = new Set(
    Object.values(view.units)
      .filter((unit) => unit.factionId === factionId)
      .map((unit) => unit.territoryId)
  );
  for (const territoryId of placesOf(scenario, view, factionId)) {
    for (let more = true; more;) {
      const choice = recruitChoices(scenario, view, factionId, territoryId, planned).find(
        (each) => each.availability.ok
      );
      if (choice !== undefined)
        planned = [...planned, { factionId, kind: "recruit", territoryId, unitTypeId: choice.unitTypeId }];
      more = choice !== undefined;
    }
    for (let more = true; more;) {
      const choice = buildChoices(scenario, view, factionId, territoryId, planned).find((each) => each.availability.ok);
      if (choice !== undefined)
        planned = [
          ...planned,
          { factionId, kind: "build", project: choice.project, subTerritoryId: choice.subTerritoryId }
        ];
      more = choice !== undefined;
    }
    if (!own.has(territoryId)) continue;
    const offers = actionsFor(scenario, view, factionId, { kind: "place", territoryId }, planned);
    const replenish = offers.find((offer) => offer.kind === "replenish" && offer.availability.ok);
    if (replenish !== undefined)
      planned = withExtra(
        planned,
        replenish.unitIds.map((unitId): Order => ({ factionId, kind: "replenish", unitId }))
      );
    const move = offers.find((offer) => offer.kind === "move" && offer.availability.ok);
    const movers = move?.unitIds.filter((unitId) => !(replenish?.unitIds.includes(unitId) ?? false)) ?? [];
    if (movers.length === 0) continue;
    const targets = targetsFor(
      scenario,
      view,
      factionId,
      { from: territoryId, kind: "move", unitIds: movers },
      planned
    ).filter((target) => target.availability.ok);
    // The farthest way first, so trains and roads fill up.
    const target = [...targets].sort(
      (a, b) => (b.routes[0]?.route.legs.length ?? 0) - (a.routes[0]?.route.legs.length ?? 0)
    )[0];
    const route = target?.routes[0]?.route;
    if (route !== undefined) planned = withExtra(planned, moveOrdersAlong(factionId, movers, route));
  }
  return planned;
}

/** What the reveal refused or held back of the faction's orders. */
function revealProblems(outcomes: readonly TurnOutcome[], factionId: FactionId): readonly string[] {
  const payment = new Set(["payment-short-at-reveal", "upkeep-short", "recruit-slots-full", "resources-short"]);
  return outcomes.flatMap((outcome): string[] => {
    switch (outcome.kind) {
      case "rejected-order":
      case "invalid-order":
        return outcome.order.factionId === factionId
          ? [`${outcome.kind} ${outcome.order.kind} ${outcome.refusal.code}`]
          : [];
      case "move-held-back":
        return outcome.factionId === factionId ? [`held back ${outcome.reason}`] : [];
      case "build-refunded":
      case "training-refunded":
        return outcome.factionId === factionId && outcome.refusal.code !== "site-captured"
          ? [`${outcome.kind} ${outcome.refusal.code}`]
          : [];
      case "replenish-cancelled":
        return outcome.order.factionId === factionId && payment.has(outcome.refusal.code)
          ? [`replenish-cancelled ${outcome.refusal.code}`]
          : [];
      default:
        return [];
    }
  });
}

describe("every available offer validates", () => {
  it("in Spain's opening, for every side", () => {
    const scenario = spainWithAir();
    const state = initialGameState(scenario);
    for (const { id } of scenario.factions) {
      const { count, refused } = refusedOffers(scenario, state, id);
      expect(refused, id).toEqual([]);
      expect(count, id).toBeGreaterThan(20);
    }
  });

  it("in Spain after three turns, for every side, on top of a whole plan", () => {
    const scenario = spainWithAir();
    const state = spainMidGame();
    expect(state.turnNumber).toBeGreaterThan(1);
    for (const { id } of scenario.factions) {
      expect(refusedOffers(scenario, state, id).refused, id).toEqual([]);
      const planned = greedyPlan(scenario, state, id);
      expect(planned.length, id).toBeGreaterThan(0);
      expect(refusedOffers(scenario, state, id, planned).refused, `${id} with a plan`).toEqual([]);
    }
  });

  it("in Europe 1805's opening, for the great powers and a small state", () => {
    const scenario = europe();
    const state = initialGameState(scenario);
    for (const id of ["france", "austria", "russia", "united-kingdom", "ottoman-empire", "bavaria"] as FactionId[]) {
      const { count, refused } = refusedOffers(scenario, state, id);
      expect(refused, id).toEqual([]);
      expect(count, id).toBeGreaterThan(0);
    }
  });
});

describe("a plan made only of available offers", () => {
  it("resolves with nothing refused, refunded or held back, in both scenarios", () => {
    const cases: readonly (readonly [Scenario, GameState, readonly FactionId[]])[] = [
      [spainWithAir(), initialGameState(spainWithAir()), spainWithAir().factions.map((faction) => faction.id)],
      [spainWithAir(), spainMidGame(), spainWithAir().factions.map((faction) => faction.id)],
      [europe(), initialGameState(europe()), ["france", "austria", "united-kingdom"] as FactionId[]]
    ];
    for (const [scenario, state, factionIds] of cases) {
      const submissions = factionIds.map((factionId) => ({
        factionId,
        orders: greedyPlan(scenario, state, factionId)
      }));
      expect(submissions.every((submission) => submission.orders.length > 0)).toBe(true);
      const result = resolveTurn(scenario, state, submissions, 5);
      for (const factionId of factionIds)
        expect(
          revealProblems(result.outcomes, factionId),
          `${scenario.id} ${String(state.turnNumber)} ${factionId}`
        ).toEqual([]);
    }
  });
});
