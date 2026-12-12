/**
 * Rulesets and rule modules. A scenario names a ruleset; `rule-modules` has a
 * `rules` object that picks one named module per area. The scenario schema repeats these lists as literals (it may import only zod); a unit
 * test keeps the copies identical.
 */

export const supportedRulesets = ["rule-modules"] as const;
export type RulesetId = (typeof supportedRulesets)[number];

/** The areas a `rules` object chooses a module for, in a fixed order. */
export const ruleAreas = ["economy", "recruitment", "weather", "movement", "partition", "air", "generals"] as const;
export type RuleArea = (typeof ruleAreas)[number];

/**
 * The engine's own modules per area. The first of each list leaves the area out.
 * A scenario plugin may register more names for an area (CP3, `engine/modules.ts`).
 */
export const builtInModules = {
  economy: ["none", "development"],
  recruitment: ["none", "buildings"],
  weather: ["none", "seasonal-zones"],
  movement: ["single-step", "allowance"],
  partition: ["none", "provinces"],
  air: ["none", "missions"],
  generals: ["none", "roster"]
} as const satisfies Readonly<Record<RuleArea, readonly string[]>>;

/** One module id per area. Ids are kebab-case names; plugins may add names. */
export type RulesSelection = { readonly [Area in RuleArea]: string };

/** Every order kind. Entrench, Rest and the contested Attack stay derived, never submitted. */
export const orderKinds = [
  "move",
  "withdraw",
  "replenish",
  "disband",
  "recruit",
  "build",
  "air-mission",
  "sack",
  "manifest"
] as const;
export type OrderKind = (typeof orderKinds)[number];

/** Order kinds a unit type may allow; Recruit and Build are given to sites, not units. */
export const unitOrderKinds = ["move", "withdraw", "replenish", "disband", "air-mission", "sack"] as const;
export type UnitOrderKind = (typeof unitOrderKinds)[number];

/** What kind of piece a unit type is. */
/** What kind of piece a unit type is. A naval unit (a ship) sails the sea zones and fights only at sea. */
export const unitKinds = ["ground", "air", "general", "naval"] as const;
export type UnitKind = (typeof unitKinds)[number];

/** A unit type's symbol, named by its NATO APP-6A function. The map package draws it. */
export const unitSymbols = [
  "infantry",
  "militia",
  "security",
  "artillery",
  "cavalry",
  "armour",
  "transport",
  "air-defence",
  "fixed-wing",
  "headquarters",
  "naval"
] as const;
export type UnitSymbol = (typeof unitSymbols)[number];

/** The picture the Build list shows for a building or development track. The app draws it. */
export const buildingIcons = [
  "airfield",
  "barracks",
  "depot",
  "factory",
  "farms",
  "fortifications",
  "fortress",
  "foundry",
  "hospital",
  "mines",
  "paved-airfield",
  "rail-yard",
  "remount",
  "trade"
] as const;
export type BuildingIcon = (typeof buildingIcons)[number];

/** The missions an aircraft may fly. */
export const airMissionKinds = ["raid", "patrol", "support", "recon"] as const;
export type AirMissionKind = (typeof airMissionKinds)[number];

/** Sub-territory terrain. Mountain and swamp cost one move on the way in. */
export const terrainKinds = ["open", "mountain", "swamp"] as const;
export type TerrainKind = (typeof terrainKinds)[number];
