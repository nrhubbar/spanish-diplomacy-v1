import { addMessages } from "../index";

/** Pattern 3 (U-17, U-18): the Orders list, its Still to do, Everyone else, and Send orders. */
export const orders = addMessages({
  "orders.title": "Orders",
  "orders.stillToDo": "Still to do",
  "orders.given": "Orders given",
  "orders.everyoneElse": "Everyone else",
  "orders.none": "No orders yet. Tap a place.",
  "orders.sendOrders": "Send orders",
  "orders.sentTitle": "Orders sent",
  "orders.change": "Change orders",
  "orders.sentPlace": "Orders sent. Change orders to give new orders.",

  "orders.groupMoves": "Moves",
  "orders.groupWithdrawals": "Falling back",
  "orders.groupAir": "Command",
  "orders.groupReplenish": "Replenish",
  "orders.groupDisband": "Disband",
  "orders.groupRecruits": "Recruits",
  "orders.groupBuilds": "Builds",
  "orders.groupManifest": "Manifest",

  "orders.route": "{from} to {to}",
  "orders.units": "{count, plural, one {# unit} other {# units}}",
  "orders.fallingBack": "{count, plural, one {# unit falls} other {# units fall}} back",
  "orders.replenishing": "{count, plural, one {# unit replenishes} other {# units replenish}}",
  "orders.disbanding": "{count, plural, one {# unit disbands} other {# units disband}}",
  "orders.flies": "{mission} over {place}",
  "orders.manifestResumes": "Resumes, paid already",
  "orders.manifestPauses": "pauses {item}",
  "orders.manifestReady": "ready on turn {turn}",
  "orders.sacked": "Sacked at the end of the turn",

  "orders.overspent": "These orders cost {amount} more than you have. Remove one.",
  "orders.shortage": "{amount} short next turn. Units will lose men.",
  "orders.idle": "{place}: {count, plural, one {# unit} other {# units}}, no orders",
  "orders.unspent": "{amount} unspent",
  "orders.grounded": "{unit} on the ground at {place}",

  "orders.othersDigIn": "{count, plural, one {# unit digs} other {# units dig}} in: {places}",
  "orders.othersRest": "{count, plural, one {# unit rests} other {# units rest}}: {places}",
  "orders.othersAttack": "{count, plural, one {# unit keeps} other {# units keep}} attacking: {places}",
  "orders.othersHold": "{count, plural, one {# unit holds} other {# units hold}}: {places}"
} as const);
