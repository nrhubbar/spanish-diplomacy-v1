import { addMessages } from "../index";

/**
 * Milestone 5 (rail-reasons): why a unit can't join the move being planned, in the words its
 * greyed row's icon and the info pane's row say. Other reasons use the engine's own refusals
 * (`refusals.*`); only the train's capacity is worded for one unit here.
 */
export const unitBlock = addMessages({
  "unitBlock.label": "Can't join: {reason}",
  "unitBlock.railFull": "{territory} is out of train capacity",
  "unitBlock.railShort": "{territory} has room on its trains for only {left, plural, one {# more place} other {# more places}}",
  "unitBlock.rowTitle": "Can't join this move"
} as const);
