import { addMessages } from "../index";

/**
 * The turn's date as the scenario's calendar counts it: half-months ("Late July 1936"), months
 * ("July 1936") or seasons ("Autumn 1936"). `{year}` is given as text, so it is never grouped.
 */
export const calendar = addMessages({
  "calendar.early": "Early {month} {year}",
  "calendar.late": "Late {month} {year}",
  "calendar.month": "{month} {year}",
  "calendar.season": "{season} {year}",

  "calendar.month.1": "January",
  "calendar.month.2": "February",
  "calendar.month.3": "March",
  "calendar.month.4": "April",
  "calendar.month.5": "May",
  "calendar.month.6": "June",
  "calendar.month.7": "July",
  "calendar.month.8": "August",
  "calendar.month.9": "September",
  "calendar.month.10": "October",
  "calendar.month.11": "November",
  "calendar.month.12": "December",

  "calendar.season.winter": "Winter",
  "calendar.season.spring": "Spring",
  "calendar.season.summer": "Summer",
  "calendar.season.autumn": "Autumn",
  "calendar.turn": "Turn {turn}"
});
