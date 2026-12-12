import { addMessages } from "../index";

/**
 * Goals in words: each faction's goal as a line of things to do, for the turn chip's
 * goal panel and the Factions list. Plain English, written so it reads for any faction.
 */
export const goals = addMessages({
  "goals.itemDone": "finish {item}",
  "goals.itemClosed": "have {item} closed off",
  "goals.unlocked": "unlock {type}",
  "goals.holdsTerritory": "hold {territory}",
  "goals.holdsCity": "hold {city}",
  "goals.aCity": "a city",
  "goals.holdsAirfield": "hold an airfield",
  "goals.holdsAirfieldIn": "hold an airfield in {territory}",
  "goals.hasBuilding": "have {building}",
  "goals.hasBuildingIn": "have {building} in {territory}",
  "goals.turnAtLeast": "last until turn {turn}",
  "goals.turnAtMost": "by turn {turn}",
  "goals.enemyNext": "have hostile units next to {faction}'s seat",
  "goals.holdsCount": "hold {count, plural, one {# territory} other {# territories}}",
  "goals.holdsCountOf": "hold {count} of {places}",
  "goals.sideAtMost": "keep {side} to {count, plural, one {# territory} other {# territories}} or fewer",
  "goals.sideAtMostOf": "keep {side} to {count} of {places} or fewer",
  "goals.survive": "survive",
  "goals.sideAlive": "keep {side} in the war",
  "goals.sideGone": "drive {side} off the map",
  "goals.treaty": "keep a treaty with {side} that has {clause}",
  "goals.trust": "earn {side}'s trust, {value} or more out of 100",
  "goals.anyOf": "{options}",
  "goals.share": "hold {territories} of the {allTerritories} territories, or {cities} of the {allCities} cities",
  "goals.now": "{text} ({held} now)",
  "goals.line": "{conditions}.",
  "goals.lineHoldOut": "{conditions}, when the game ends.",
  "goals.endTurn": "The game ends after turn {turn} at the latest.",
  "goals.endsWhenHeld":
    "The game ends as soon as a faction reaches its goal. Every faction whose goal holds then wins.",
  "goals.held": "Done",
  "goals.notHeld": "Not yet"
});
