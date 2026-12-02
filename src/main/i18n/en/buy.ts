import { addMessages } from "../index";

/**
 * The place card's Recruit and Build sections: the types to raise and the projects to build,
 * with what is ordered, in training and under way, and the turn each is ready.
 */
export const buy = addMessages({
  "buy.recruitTypes": "Units to raise",
  "buy.recruitComing": "Ordered and in training",
  "buy.recruitNone": "Nothing ordered or in training here.",
  "buy.times": "{name} × {count}",
  "buy.orderedReady": "Ordered this turn, ready on turn {turn}",
  "buy.trainingReady": "In training, ready on turn {turn}",
  "buy.trainingPaused": "In training, paused while the place is contested",
  "buy.buildChoices": "Projects in {district}",
  "buy.buildsHere": "Builds in {district}",
  "buy.buildsNone": "Nothing being built here.",
  "buy.buildingReady": "Building, ready on turn {turn}",
  "buy.waitingReady": "Waiting, ready on turn {turn}",
  "buy.buildPaused": "Paused while the place is contested",
  "buy.buildCount": "{count, plural, =0 {No builds} one {# build} other {# builds}}",
  "buy.icon.airfield": "Airfield",
  "buy.icon.barracks": "Barracks",
  "buy.icon.building": "Building",
  "buy.icon.depot": "Depot",
  "buy.icon.development": "Development",
  "buy.icon.factory": "Factory",
  "buy.icon.farms": "Farms",
  "buy.icon.fortifications": "Fortifications",
  "buy.icon.fortress": "Fortress",
  "buy.icon.foundry": "Gun foundry",
  "buy.icon.hospital": "Hospital",
  "buy.icon.mines": "Mines",
  "buy.icon.pavedAirfield": "Paved airfield",
  "buy.icon.port": "Port",
  "buy.icon.rail": "Railway",
  "buy.icon.railYard": "Rail yard",
  "buy.icon.remount": "Remount depot",
  "buy.icon.trade": "Trade"
} as const);
