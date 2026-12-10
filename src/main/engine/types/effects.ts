import type { ResourceId, WeatherId } from "../ids";
import type { CombatRole } from "./scenario";

/**
 * Effects are named in data from coded lists of kinds, each with its numbers. The schema
 * repeats the kind lists as literals; a unit test keeps the copies identical.
 */

export const unitEffectKinds = [
  "roll-bonus-per-points",
  "cannot-attack-alone",
  "transport",
  "mobile",
  "raid-defence",
  "trains-in-contested",
  "command-bonus",
  "rally",
  "battle-support",
  "air-battle"
] as const;

/** A unit type's special effect (unit sheet). */
export type UnitEffect =
  /** +`bonus` on the d20 per `per` points of this type's `role` value on its side, at most `max`; none in `exceptWeather`. */
  | {
      readonly bonus: number;
      readonly exceptWeather: readonly WeatherId[];
      readonly kind: "roll-bonus-per-points";
      readonly max: number;
      readonly per: number;
      readonly role: CombatRole;
    }
  /** A side made only of this type cannot attack. */
  | { readonly kind: "cannot-attack-alone" }
  /** One unit of this type carries `carries` other units, for the army's +1 move. */
  | { readonly carries: number; readonly kind: "transport" }
  /** Needs no transport for the +1 move, and ignores the terrain penalty. */
  | { readonly kind: "mobile" }
  /** Enemy raids on this unit's territory take `roll` (negative) on their roll. */
  | { readonly kind: "raid-defence"; readonly roll: number }
  /** Training finishes even when the territory becomes contested. */
  | { readonly kind: "trains-in-contested" }
  /** +`roll` on the d20 for the army the unit is in; only the best one counts per side. */
  | { readonly kind: "command-bonus"; readonly roll: number }
  /** Restores the morale of the army the unit is in. */
  | { readonly kind: "rally" }
  /** An aircraft on Air Support adds `roll` for its side when its side has the air. */
  | { readonly kind: "battle-support"; readonly roll: number }
  /** An aircraft over a battle (Air Support or Patrol) adds `roll` to its side's air battle d20. */
  | { readonly kind: "air-battle"; readonly roll: number };

export const buildingEffectKinds = [
  "replenish-cap",
  "replenish-discount",
  "rail-capacity",
  "airbase",
  "all-weather-airbase",
  "defence-roll",
  "manifest-slots"
] as const;

/** What a building does beyond gating unit types. */
export type BuildingEffect =
  /** The per-turn Replenish cap rises by `share` of establishment. */
  | { readonly kind: "replenish-cap"; readonly share: number }
  /** Replenish costs `share` less of `resource`. */
  | { readonly kind: "replenish-discount"; readonly resource: ResourceId; readonly share: number }
  /** `units` more units may leave the capital by rail per turn. */
  | { readonly kind: "rail-capacity"; readonly units: number }
  /** Aircraft may be based here. */
  | { readonly kind: "airbase" }
  /** Aircraft based here fly in every weather. */
  | { readonly kind: "all-weather-airbase" }
  /** The defender of the territory gains `roll` on the d20 while it holds this sub-territory. */
  | { readonly kind: "defence-roll"; readonly roll: number }
  /** Manifesting: a faction holding this building has `slots` more Manifest slots. */
  | { readonly kind: "manifest-slots"; readonly slots: number };

export const developmentEffectKinds = ["recruit-slots"] as const;

/** What each level of a development track does beyond its yield. */
export type DevelopmentEffect =
  /** Every level gives its territory `extra` more Recruit orders a turn. */
  { readonly extra: number; readonly kind: "recruit-slots" };

export const weatherEffectKinds = [
  "blocks-digging-in",
  "grounds-aircraft",
  "movement-penalty",
  "frostbite",
  "closes-sea"
] as const;

/** What a weather outcome does, beyond its attack modifier. */
export type WeatherEffect =
  | { readonly kind: "blocks-digging-in" }
  /** Aircraft are grounded unless based at an all-weather airbase. */
  | { readonly kind: "grounds-aircraft" }
  /** The movement allowance drops by `amount` (never below 1). */
  | { readonly amount: number; readonly kind: "movement-penalty" }
  /** A unit that moves loses `share` of its men. */
  | { readonly kind: "frostbite"; readonly share: number }
  /** Sea connections touching a coastal zone with this outcome close in these months (1-12). */
  | { readonly kind: "closes-sea"; readonly months: readonly number[] };

export const traitEffectKinds = ["roll-modifier", "no-rally"] as const;

/** A general's one trait, good or bad. */
export type TraitEffect =
  /** A signed change to the d20 for the general's side when it takes `role`. */
  | { readonly kind: "roll-modifier"; readonly role: CombatRole; readonly roll: number }
  /** The general cannot rally his army. */
  | { readonly kind: "no-rally" };
