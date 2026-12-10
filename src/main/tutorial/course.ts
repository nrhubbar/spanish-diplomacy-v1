import { findTypeOfUnit } from "../engine/units/lookup";
import { recruitChoices, targetsFor } from "../engine/actions";
import type { FactionId, GameState, Scenario, TerritoryId, UnitState } from "../engine/types";
import { idleUnits, stillToDo } from "../presentation/orders/orderList";

/**
 * Where the guide sends the player this turn, chosen from the board alone (no clocks, no
 * randomness), so the same state always gives the same course. Ties fall to the scenario's
 * territory order.
 */
export interface Course {
  /** Every place an idle force of the side could attack now. */
  readonly attackable: readonly TerritoryId[];
  /** The place with the most idle forces that can attack (else the most idle forces): the guide's first stop. */
  readonly origin?: TerritoryId;
  /** The place the guide asks the player to recruit at, if any offers it. */
  readonly recruitAt?: TerritoryId;
  /** Places where the side has idle forces that Still to do names. */
  readonly waiting: readonly TerritoryId[];
  /** The enemy place, attackable from the origin, with the least defence: the one worth attacking. */
  readonly target?: TerritoryId;
}

interface Stop {
  readonly attacks: readonly TerritoryId[];
  readonly count: number;
  readonly strength: number;
  readonly territoryId: TerritoryId;
  readonly units: readonly UnitState[];
}

/** Whether the stop can attack a place of the focus. */
function reaches(stop: Stop, focus: readonly TerritoryId[]): boolean {
  return stop.attacks.some((id) => focus.includes(id));
}

/** What a place's idle ground forces could attack, as places. */
function attacksFrom(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  units: readonly UnitState[],
  focus: readonly TerritoryId[]
): readonly TerritoryId[] {
  const offers = targetsFor(
    scenario,
    state,
    factionId,
    { from: territoryId, kind: "move", unitIds: units.map((unit) => unit.id) },
    []
  );
  return offers.flatMap((offer) =>
    offer.availability.ok &&
    offer.target.kind === "territory" &&
    // Ground the side already stands in is a battle to join, not an attack; the focus places count either way.
    (offer.relation === "attack" || (offer.relation === "join-battle" && focus.includes(offer.target.territoryId)))
      ? [offer.target.territoryId]
      : []
  );
}

/** The defence of every other side's ground forces at a place: what an attack must beat. */
function defenceAt(scenario: Scenario, state: GameState, factionId: FactionId, territoryId: TerritoryId): number {
  return Object.values(state.units)
    .filter((unit) => unit.factionId !== factionId && unit.territoryId === territoryId)
    .reduce((sum, unit) => sum + (findTypeOfUnit(scenario, state.raised, unit.id)?.defence ?? 0), 0);
}

/**
 * The course for the side at the start of its turn: the plan does not move it, so it holds all turn.
 * With `focus` (the places its goal needs), a stop that can attack one comes first and the target
 * is that place; without it nothing changes.
 */
export function courseOf(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  focus: readonly TerritoryId[] = []
): Course {
  const order = scenario.territories.map(({ id }) => id);
  const rank = (id: TerritoryId): number => order.indexOf(id);
  // Only places Still to do names: forces that fight without orders (contested ground) are not for the guide to ask about.
  const waiting = new Set(
    stillToDo(scenario, state, factionId, [], new Set()).flatMap((row) =>
      row.open?.kind === "place" && row.id.startsWith("idle:") ? [row.open.territoryId] : []
    )
  );
  const idle = idleUnits(scenario, state, factionId, []).filter((unit) => waiting.has(unit.territoryId));
  const stops = [...new Set(idle.map((unit) => unit.territoryId))].map((territoryId): Stop => {
    const units = idle.filter((unit) => unit.territoryId === territoryId);
    return {
      attacks: attacksFrom(scenario, state, factionId, territoryId, units, focus),
      count: units.length,
      strength: units.reduce((sum, unit) => {
        const type = findTypeOfUnit(scenario, state.raised, unit.id);
        return sum + (type?.attack ?? 0) + (type?.defence ?? 0);
      }, 0),
      territoryId,
      units
    };
  });
  const [first] = [...stops].sort(
    (a, b) =>
      Number(reaches(b, focus)) - Number(reaches(a, focus)) ||
      Number(b.attacks.length > 0) - Number(a.attacks.length > 0) ||
      b.count - a.count ||
      b.strength - a.strength ||
      rank(a.territoryId) - rank(b.territoryId)
  );
  const attackable = [...new Set(stops.flatMap((stop) => stop.attacks))].sort((a, b) => rank(a) - rank(b));
  const [target] =
    first === undefined
      ? []
      : [...first.attacks].sort(
          (a, b) =>
            Number(focus.includes(b)) - Number(focus.includes(a)) ||
            defenceAt(scenario, state, factionId, a) - defenceAt(scenario, state, factionId, b) ||
            rank(a) - rank(b)
        );
  const places = [...(first === undefined ? [] : [first.territoryId]), ...order];
  const recruitAt = places.find((territoryId) =>
    recruitChoices(scenario, state, factionId, territoryId, []).some((choice) => choice.availability.ok)
  );
  return {
    attackable,
    waiting: [...waiting],
    ...(first === undefined ? {} : { origin: first.territoryId }),
    ...(recruitAt === undefined ? {} : { recruitAt }),
    ...(target === undefined ? {} : { target })
  };
}
