import { addMessages } from "../index";

/**
 * Counted words several screens share. Kept small: the planning screens load it at start, so it
 * sits in the initial script.
 */
export const common = addMessages({
  "common.aircraft": "{count, plural, one {one aircraft} other {# aircraft}}",
  "common.nothing": "nothing",
  "common.dieValue": "{value} on the die",
  "common.iconTip": "{name}: what this means",
  "common.contested": "Contested",
  "common.underAPoint": "under a point, added to later orders",
  "common.mod.dugIn": "Dug in {level} (+{bonus})",
  "common.mod.beyond": "Odds beyond 6:1",
  "common.mod.below": "Odds below 1:1 ({count, plural, one {# halving} other {# halvings}})",
  "common.mod.general": "General",
  "common.mod.trait": "General's trait: {trait}",
  "common.mod.barricades": "City held",
  "common.mod.supportingArms": "Supporting arms",
  "common.mod.fatigued": "Fatigued",
  "common.mod.defendersFatigued": "Defenders fatigued",
  "common.mod.amphibious": "Amphibious assault",
  "common.mod.atSea": "Caught at sea",
  "common.mod.bomber": "Bomber support",
  "common.mod.bomberDefender": "Bomber support for the defender",
  "common.mod.fortifications": "Fortifications",
  "common.mod.item": "Manifest item",
  "common.work.newRail": "New rail line",
  "common.work.railUpgrade": "Rail upgrade",
  "common.work.roadUpgrade": "Road upgrade",
  "common.work.rail": "Rail",
  "common.work.port": "Port",
  "common.effect.recruitOrders": "{count, plural, one {+# Recruit order} other {+# Recruit orders}} a turn",
  "common.effect.replenishMore": "replenishes {share} more men a turn",
  "common.effect.replenishCheaper": "replenishing costs {share} less {resource}",
  "common.effect.railUnits": "{count, plural, one {+# unit} other {+# units}} a turn by rail",
  "common.effect.basesAircraft": "bases aircraft",
  "common.effect.allWeather": "flies in Mud and Snow",
  "common.effect.defence": "+{roll} defence",
  "common.effect.manifestSlots": "{count, plural, one {+# Manifest slot} other {+# Manifest slots}}",
  "common.effect.recruits": "recruits {types}",
  "common.effect.yields": "{amount} {resource} a turn",
  "common.effect.longerRail": "longer rail moves",
  "common.effect.moreLandings": "lands more units",
  "common.effect.truckRoad": "a road trucks can use"
} as const);
