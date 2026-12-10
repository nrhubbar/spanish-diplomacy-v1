import { armyValue } from "../../engine/combat";
import { requireUnitType } from "../../engine/lookup";
import { requireTypeOfUnit, requireUnitDefinition } from "../../engine/units/lookup";
import type { StandingOrder } from "../../engine/orders";
import { worksRoll } from "../../engine/works";
import type {
  CombatRole,
  DisbandOrder,
  GameState,
  MoveOrder,
  ReplenishOrder,
  Scenario,
  UnitState,
  WithdrawOrder
} from "../../engine/types";

/**
 * An army's one order this turn: a move or Replenish, or the standing order it follows
 * without one; in contested ground, Attack (Hold when demoralized) or Withdraw.
 */
export type ArmyOrder =
  | MoveOrder["kind"]
  | WithdrawOrder["kind"]
  | ReplenishOrder["kind"]
  | DisbandOrder["kind"]
  | StandingOrder
  | "attack"
  | "hold";

/**
 * What a counter or an army row shows: the values that fight now, the type's full values,
 * the men, morale, and the works the army defends behind. Everything here is read from the
 * engine; nothing is recomputed differently for display.
 */
export interface ArmyFigures {
  readonly attack: number;
  readonly defence: number;
  readonly demoralized: boolean;
  /** The fatigue track, 0 to 3; shown from 1. */
  readonly fatigue: number;
  /** Dug-in level (pips, 1 to 3) of the territory's works when they belong to this army's faction. */
  readonly dugIn?: number;
  /** What those works take off an attacker's roll, set with `dugIn` (2 a pip on the d20). */
  readonly dugInRoll?: number;
  readonly fullAttack: number;
  readonly fullDefence: number;
  readonly fullStrength: number;
  /** True when the current values differ from the type's full values. */
  readonly reduced: boolean;
  readonly strength: number;
}

export function armyFigures(scenario: Scenario, state: GameState, unit: UnitState): ArmyFigures {
  const definition = requireUnitDefinition(scenario, state.raised, unit.id);
  const type = requireUnitType(scenario, definition.type);
  const attack = printedValue(scenario, state.raised, unit, "attack");
  const defence = printedValue(scenario, state.raised, unit, "defence");
  const works = state.fortification[unit.territoryId];
  const dugIn = works !== undefined && works.factionId === unit.factionId && works.level > 0 ? works.level : undefined;
  return {
    attack,
    defence,
    demoralized: unit.morale.demoralized,
    fatigue: unit.fatigue,
    ...(dugIn === undefined ? {} : { dugIn, dugInRoll: worksRoll(scenario, dugIn) }),
    fullAttack: type.attack,
    fullDefence: type.defence,
    fullStrength: definition.fullStrength,
    reduced: attack !== type.attack || defence !== type.defence,
    strength: unit.strength
  };
}

/** A type worth nothing in a role prints 0 (trucks, generals, an aircraft's attack); any other unit prints the value it fights with. */
export function printedValue(
  scenario: Scenario,
  raised: GameState["raised"],
  unit: UnitState,
  role: CombatRole
): number {
  const type = requireTypeOfUnit(scenario, raised, unit.id);
  return type[role] === 0 ? 0 : armyValue(scenario, raised, unit, role);
}

/** The works the figures show and what they add on the die (one a pip when unknown); undefined without works. */
export function figuresWorks(figures: ArmyFigures): { readonly dugIn: number; readonly dugInRoll: number } | undefined {
  return figures.dugIn === undefined
    ? undefined
    : { dugIn: figures.dugIn, dugInRoll: figures.dugInRoll ?? figures.dugIn };
}

/**
 * Several armies of one faction in one territory, as one compact counter: their values and men
 * summed (a side's value is the sum of its armies' rounded values), how many are
 * demoralized, and the works they share.
 */
export interface GroupFigures extends ArmyFigures {
  readonly count: number;
  readonly demoralizedCount: number;
}

export function groupFigures(scenario: Scenario, state: GameState, units: readonly UnitState[]): GroupFigures {
  const each = units.map((unit) => armyFigures(scenario, state, unit));
  const sum = (pick: (figures: ArmyFigures) => number) => each.reduce((total, figures) => total + pick(figures), 0);
  const attack = sum((figures) => figures.attack);
  const defence = sum((figures) => figures.defence);
  const fullAttack = sum((figures) => figures.fullAttack);
  const fullDefence = sum((figures) => figures.fullDefence);
  const demoralizedCount = each.filter((figures) => figures.demoralized).length;
  const works = each.map(figuresWorks).find((entry) => entry !== undefined);
  return {
    attack,
    count: each.length,
    defence,
    demoralized: demoralizedCount > 0,
    demoralizedCount,
    ...works,
    // A group shows its most tired army's fatigue.
    fatigue: Math.max(0, ...each.map((figures) => figures.fatigue)),
    fullAttack,
    fullDefence,
    fullStrength: sum((figures) => figures.fullStrength),
    reduced: attack !== fullAttack || defence !== fullDefence,
    strength: sum((figures) => figures.strength)
  };
}
