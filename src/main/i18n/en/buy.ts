import { addMessages } from "../index";

/**
 * The place card's Recruit and Build sections: the types to raise and the projects to build,
 * with what is ordered, in training and being built, and the turn each is ready.
 */
export const buy = addMessages({
  "buy.typesLabel": "Units to raise",
  "buy.fewerOf": "One fewer {name}",
  "buy.moreOf": "One more {name}",
  "buy.ordered": "{count} ordered",
  "buy.recruitNone": "Nothing can be raised here.",
  "buy.comingTitle": "In training",
  "buy.comingNone": "Nothing ordered or in training here.",
  "buy.times": "{name} × {count}",
  "buy.orderedReady": "Ordered this turn, ready on turn {turn}",
  "buy.trainingReady": "In training, ready on turn {turn}",
  "buy.trainingPaused": "In training, paused while the place is contested",
  "buy.remove": "Remove",
  "buy.removeNamed": "Remove {name}",
  "buy.projectsLabel": "Projects in {district}",
  "buy.addNamed": "Add {name}",
  "buy.nothingToBuild": "Nothing to build here now.",
  "buy.buildsTitle": "Being built",
  "buy.buildsNone": "Nothing being built here.",
  "buy.buildCount": "{count, plural, one {# build} other {# builds}}",
  "buy.buildingReady": "Under way, ready on turn {turn}",
  "buy.waitingReady": "Waiting, ready on turn {turn}",
  "buy.buildPaused": "Paused while the place is contested",
  "buy.trainingTitle": "In training",
  "buy.turnsLeft": "{count, plural, one {# turn left} other {# turns left}}",
  "buy.progressOf": "Progress of {name}",
  "buy.progressText": "{done} of {total} turns done",
  "buy.atDistrict": "{district} {dot} {status}",
  "buy.productionTitle": "Production",
  "buy.productionNone": "Nothing in training or being built.",
  "buy.productionIntro": "Everything your side is training or building, by place. Tap a row to open its place.",
  "buy.openAt": "Open {place}: {name}"
} as const);
