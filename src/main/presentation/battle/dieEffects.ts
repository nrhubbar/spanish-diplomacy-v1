import { battleModifiers, type FightingSide, fightingSide } from "../../engine/d20/modifiers";
import type { CombatModifier, CombatRole, GameState, Scenario, UnitId, WeatherId } from "../../engine/types";
import { type MessageKey, t } from "../../i18n";
import "../../i18n/en/card";
import { modifierName } from "./odds";
import { requireBuilding } from "../../engine/lookup";

/**
 * Every change to a battle's die in one reading, for the place's facts,
 * a unit's details, the invasion and the report. Values read as the attacker's roll, as the
 * engine signs them (`battleModifiers`): + helps the attacker, − the defender.
 */

/** The icon a die effect is drawn with (the facts grid's icons, `FactIcon`). */
export type DieKind =
  | "works"
  | "weather"
  | "barricades"
  | "resistance"
  | "fort"
  | "pass"
  | "general"
  | "arms"
  | "fatigue"
  | "amphibious"
  | "air"
  | "odds";

/** One change to the die: its icon, its name, what it means, and its signed value on the attacker's roll. */
export interface DieEffect {
  readonly kind: DieKind;
  readonly name: string;
  readonly note: string;
  readonly value: number;
  /** The weather's own icon, for a weather effect. */
  readonly weatherId?: WeatherId;
}

/** Each effect's icon and note, by the engine's modifier kind. */
const kinds: Readonly<Record<CombatModifier["kind"], readonly [DieKind, MessageKey]>> = {
  "air-support": ["air", "card.note.air"],
  amphibious: ["amphibious", "card.note.amphibious"],
  "at-sea": ["amphibious", "card.note.atSea"],
  barricades: ["barricades", "card.note.barricades"],
  building: ["fort", "card.note.fort"],
  "dug-in": ["works", "card.note.works"],
  faction: ["resistance", "card.note.resistance"],
  fatigue: ["fatigue", "card.note.fatigue"],
  general: ["general", "card.note.general"],
  item: ["arms", "card.note.item"],
  "odds-halving": ["odds", "card.note.odds"],
  "odds-overflow": ["odds", "card.note.odds"],
  pass: ["pass", "card.note.pass"],
  trait: ["general", "card.note.trait"],
  "unit-bonus": ["arms", "card.note.arms"],
  weather: ["weather", "card.note.weather"]
};

/** A modifier's name on its own, without the value its chip shows. */
function effectLabel(scenario: Scenario, modifier: CombatModifier): string {
  switch (modifier.kind) {
    case "faction":
      return modifier.name;
    case "pass":
      return t("card.factPass", { name: modifier.name });
    case "building":
      return requireBuilding(scenario, modifier.buildingId).name;
    case "dug-in":
      return t("card.dieWorks", { level: modifier.level });
    case "barricades":
      return t("card.factBarricades");
    default:
      return modifierName(modifier, scenario);
  }
}

/** One engine modifier as a die effect. */
export function dieEffect(scenario: Scenario, modifier: CombatModifier): DieEffect {
  const [kind, note] = kinds[modifier.kind];
  return {
    kind,
    name: effectLabel(scenario, modifier),
    note: t(note),
    value: modifier.roll,
    ...(modifier.kind === "weather" ? { weatherId: modifier.weatherId } : {})
  };
}

/** The effects that change the roll, in the engine's order, and their total. */
export function dieEffects(
  scenario: Scenario,
  modifiers: readonly CombatModifier[]
): { readonly effects: readonly DieEffect[]; readonly total: number } {
  const effects = modifiers.filter((modifier) => modifier.roll !== 0).map((modifier) => dieEffect(scenario, modifier));
  return { effects, total: effects.reduce((sum, effect) => sum + effect.value, 0) };
}

/** A unit's own effects on the die, attacking and defending. */
export interface UnitDieEffects {
  readonly attacking: readonly DieEffect[];
  readonly defending: readonly DieEffect[];
}

/**
 * What a unit brings to the die by itself, from the engine's own list for a
 * battle it fights alone on the road (no place, no weather): its general and his trait, its
 * type's arms bonus, its fatigue. Signed as the attacker's roll, so a defending bonus is negative.
 */
export function unitDieEffects(scenario: Scenario, state: GameState, unitId: UnitId): UnitDieEffects {
  const unit = state.units[unitId];
  if (unit === undefined) return { attacking: [], defending: [] };
  const alone = (role: CombatRole): FightingSide => ({
    role,
    side: fightingSide(scenario, state, [{ from: unit.territoryId, unit }], role),
    units: [unit]
  });
  const nobody = (role: CombatRole): FightingSide => ({ role, side: { armies: [], value: 0 }, units: [] });
  const other = scenario.factions.find((faction) => faction.id !== unit.factionId)?.id ?? unit.factionId;
  const attacking = battleModifiers(
    scenario,
    state,
    undefined,
    { attackerFactionId: unit.factionId, defenderFactionIds: [other], diggingIn: false },
    alone("attack"),
    nobody("defence")
  );
  const defending = battleModifiers(
    scenario,
    state,
    undefined,
    { attackerFactionId: other, defenderFactionIds: [unit.factionId], diggingIn: false },
    nobody("attack"),
    alone("defence")
  );
  return { attacking: dieEffects(scenario, attacking).effects, defending: dieEffects(scenario, defending).effects };
}
