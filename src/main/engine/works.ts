import { onGroundBoard } from "./units/lookup";
import type { Armies } from "./board";
import { hookedCanDigIn } from "./hooks";
import { standingOrder } from "./orders";
import type { TurnDraft } from "./phases/draft";
import type { FactionId, Fortification, GameState, Scenario, TerritoryId, UnitId } from "./types";

/**
 * The units that do not entrench this turn: those with a valid move order, and those whose
 * Replenish order was paid at reveal (a replenishing army holds without
 * entrenching). Both dice modules pass this to `digIn`.
 */
export function notEntrenching(draft: TurnDraft): ReadonlySet<UnitId> {
  const replenishing = draft.scratch.recruitment?.replenishing ?? [];
  return new Set([...draft.orders.origins.keys(), ...replenishing.map((entry) => entry.order.unitId)]);
}

/**
 * At the end of the turn. A faction holds a territory when it controls it and has an
 * army there. A territory held by the same faction at the start and at the end of the turn,
 * where no battle was fought and at least one of the holder's armies entrenched, gains
 * `diggingIn.perTurn` levels for that faction, up to `diggingIn.max`. Otherwise it keeps its
 * level. Works are removed when their faction no longer holds the territory.
 *
 * An army entrenched when it was there and healthy at the start of the turn, had no valid move
 * or paid Replenish order (`moved` lists the armies that had one, `notEntrenching`), and is
 * still there at the end. The
 * selected modules' `canDigIn` hooks may stop the works growing (Snow).
 *
 * The level is the works' pips (`combat.diggingIn`); what a pip is worth
 * on the roll is `worksRoll`'s.
 */
export function digIn(
  scenario: Scenario,
  start: GameState,
  end: { readonly armies: Armies; readonly control: GameState["control"] },
  foughtIn: ReadonlySet<TerritoryId>,
  moved: ReadonlySet<UnitId>
): GameState["fortification"] {
  const { max, perTurn } = scenario.combat.diggingIn;
  const fortification: Record<TerritoryId, Fortification> = {};
  for (const { id } of scenario.territories) {
    const holder = holderOf(scenario, start.raised, end.control, end.armies, id);
    if (holder === undefined) {
      continue;
    }
    const works = start.fortification[id];
    const level = works?.factionId === holder ? works.level : 0;
    const quiet =
      holder === holderOf(scenario, start.raised, start.control, start.units, id) &&
      !foughtIn.has(id) &&
      Object.values(start.units).some(
        (unit) =>
          unit.territoryId === id &&
          unit.factionId === holder &&
          !moved.has(unit.id) &&
          standingOrder(unit) === "entrench" &&
          end.armies[unit.id]?.territoryId === id
      ) &&
      hookedCanDigIn({ factionId: holder, scenario, state: start, territoryId: id });
    const next = quiet ? Math.min(max, level + perTurn) : level;
    if (next > 0) {
      fortification[id] = { factionId: holder, level: next };
    }
  }
  return fortification;
}

/** The faction that controls a territory and has a ground army in it, if any (aircraft hold nothing). */
function holderOf(
  scenario: Scenario,
  raised: GameState["raised"],
  control: GameState["control"],
  armies: Armies,
  territoryId: TerritoryId
): FactionId | undefined {
  const current = control[territoryId];
  if (current?.kind !== "controlled") {
    return undefined;
  }
  return Object.values(armies).some(
    (unit) =>
      unit.territoryId === territoryId &&
      unit.factionId === current.factionId &&
      onGroundBoard(scenario, raised, unit.id)
  )
    ? current.factionId
    : undefined;
}

/**
 * What works of `level` pips take off the attacker's roll, as a positive number.
 * Each pip is worth the d20 block's `worksPerTurn`, up to `worksMax` (2 a pip to 6 in Spain).
 */
export function worksRoll(scenario: Scenario, level: number): number {
  const { worksMax, worksPerTurn } = scenario.d20.modifiers;
  return Math.min(worksMax, level * worksPerTurn);
}
