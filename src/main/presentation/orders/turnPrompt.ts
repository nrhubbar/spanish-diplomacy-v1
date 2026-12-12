import { placeIds } from "../../engine/lookup";
import { findTypeOfUnit } from "../../engine/units/lookup";
import { targetsFor } from "../../engine/actions";
import type { FactionId, GameState, Order, Scenario, TerritoryId, UnitId, UnitState } from "../../engine/types";
import type { MessageKey } from "../../i18n";
import "../../i18n/en/guide";
import { idleUnits, stillToDo } from "./orderList";
import { territoryName } from "../words/names";

/**
 * The first prompt: turn 1 opens with a ring and one line on the place
 * that most needs the player. It is the first step of a guide: a step names what it points at,
 * the words it says, and what finishes it, so the tutorial (Stage 5.4) can chain more steps.
 */

/** What a guide step points at. Only places so far. */
export type GameTarget = { readonly kind: "place"; readonly territoryId: TerritoryId };

/** What finishes a step: the target's card opens, any card opens, any order is given, or the player closes it. */
export type GuideDone = "target-opened" | "any-card-opened" | "order-given" | "closed";

/** Why this place: units can attack from it, units can move from it, or only that forces wait there. */
export type PromptReason = "attack-available" | "move-available" | "idle-forces";

/** A step's words: a title and one short line, as catalog keys with their values. */
export interface GuideWords {
  readonly detail: MessageKey;
  readonly title: MessageKey;
  readonly values: Readonly<Record<string, string | number>>;
}

export interface GuideStep {
  /** Finished by the first of these. */
  readonly doneWhen: readonly GuideDone[];
  readonly id: string;
  readonly reason: PromptReason;
  readonly target: GameTarget;
  readonly words: GuideWords;
}

/** Ground units at a place without an order: what ranks it. */
interface Candidate {
  readonly count: number;
  readonly reach: 0 | 1 | 2;
  readonly strength: number;
  readonly territoryId: TerritoryId;
}

const reasons: Readonly<Record<0 | 1 | 2, PromptReason>> = {
  0: "idle-forces",
  1: "move-available",
  2: "attack-available"
};

/** 2 when some idle unit of the place can attack now, 1 when it can move, else 0. */
function reachOf(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  units: readonly UnitState[],
  planned: readonly Order[],
  territoryId: TerritoryId
): 0 | 1 | 2 {
  const offers = targetsFor(
    scenario,
    view,
    factionId,
    { from: territoryId, kind: "move", unitIds: units.map((unit) => unit.id) },
    planned
  ).filter((offer) => offer.availability.ok);
  if (offers.some((offer) => offer.relation === "attack")) return 2;
  return offers.length > 0 ? 1 : 0;
}

/** True when the plan holds an order that starts, ends or is built at the place. */
function hasOrders(scenario: Scenario, view: GameState, planned: readonly Order[], territoryId: TerritoryId): boolean {
  return planned.some((order) => {
    switch (order.kind) {
      case "move":
      case "withdraw":
        return order.from === territoryId || order.to === territoryId;
      case "recruit":
        return order.territoryId === territoryId;
      case "build":
        return scenario.index.subTerritories.get(order.subTerritoryId)?.territoryId === territoryId;
      default:
        return "unitId" in order && view.units[order.unitId]?.territoryId === territoryId;
    }
  });
}

/**
 * The one place that most needs the player on turn 1: the viewer's strongest idle forces (then the
 * most numerous) among places where an attack or a move is available, else among the rest; ties fall
 * to the scenario's territory order. Nothing after turn 1, once the place has orders, or once
 * the player dismissed the prompt. The idle forces are those of Still to do.
 */
export function turnPrompt(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  planned: readonly Order[],
  dugIn: ReadonlySet<UnitId>,
  dismissed: boolean
): GuideStep | undefined {
  if (dismissed || view.turnNumber !== 1) return undefined;
  const idle = idleUnits(scenario, view, factionId, planned).filter((unit) => !dugIn.has(unit.id));
  const places = stillToDo(scenario, view, factionId, planned, dugIn).flatMap((row) =>
    row.open?.kind === "place" && row.id.startsWith("idle:") ? [row.open.territoryId] : []
  );
  const candidates = places.map((territoryId): Candidate => {
    const here = idle.filter((unit) => unit.territoryId === territoryId);
    return {
      count: here.length,
      reach: reachOf(scenario, view, factionId, here, planned, territoryId),
      strength: here.reduce(
        (sum, unit) =>
          sum +
          (findTypeOfUnit(scenario, view.raised, unit.id)?.attack ?? 0) +
          (findTypeOfUnit(scenario, view.raised, unit.id)?.defence ?? 0),
        0
      ),
      territoryId
    };
  });
  const order = placeIds(scenario);
  const [best] = [...candidates].sort(
    (a, b) =>
      Number(b.reach > 0) - Number(a.reach > 0) ||
      b.strength - a.strength ||
      b.count - a.count ||
      order.indexOf(a.territoryId) - order.indexOf(b.territoryId)
  );
  if (best === undefined || hasOrders(scenario, view, planned, best.territoryId)) return undefined;
  return {
    doneWhen: ["target-opened", "any-card-opened", "order-given", "closed"],
    id: "first-prompt",
    reason: reasons[best.reach],
    target: { kind: "place", territoryId: best.territoryId },
    words: {
      detail: "guide.first.detail",
      title: "guide.first.title",
      values: { count: best.count, place: territoryName(scenario, best.territoryId) }
    }
  };
}

/** True when any of the events that happened is one the step is done on. */
export function stepDone(step: GuideStep, happened: ReadonlySet<GuideDone>): boolean {
  return step.doneWhen.some((event) => happened.has(event));
}
