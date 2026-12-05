import { addMessages } from "../index";

/** The first prompt and the guide steps that follow it: one short line each, pointing and never lecturing. */
export const guide = addMessages({
  "guide.first.title": "Your move",
  "guide.first.detail": "{place} has {count, plural, one {# unit} other {# units}} waiting. Tap it.",
  "guide.close": "Close"
});
