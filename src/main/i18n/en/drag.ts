import { addMessages } from "../index";

/**
 * Revision 3: units dragged onto a place (item 1) and the small unit cards they are dragged by
 * (item 21): the ghost under the pointer, the label on the place below it, and what a drop did.
 */
export const drag = addMessages({
  "drag.ghost": "{count, plural, one {# unit} other {# units}} · {values}",
  "drag.move": "Move to {place}",
  "drag.attack": "Attack {place}",
  "drag.join": "Join the battle in {place}",
  "drag.withdraw": "Fall back to {place}",
  "drag.withOdds": "{what} · {odds}",
  "drag.outOfReach": "{place} is out of reach",
  "drag.given": "{count, plural, one {# unit} other {# units}} ordered to {place}",
  "drag.notGiven": "Nothing ordered to {place}.",
  "drag.partial": "Nothing ordered to {place}: only {ordered} of {places} places could send their units, so none went.",
  "drag.undo": "Undo",
  "drag.undone": "Order taken back",
  "drag.hint": "Drag onto a place to order it there, or tick it, then choose Move or attack and a place.",
  "drag.hintMarker": "Drag onto another place to move your units from here, or open the place and choose Move or attack."
});
