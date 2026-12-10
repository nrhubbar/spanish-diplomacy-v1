import { addMessages } from "../index";

/** What the game says when its host turns a command down, for the cases a player can meet. */
export const hostRefusals = addMessages({
  "hostRefusals.cannotPause": "The clock cannot be paused when several people are playing.",
  "hostRefusals.staleRevision": "Those orders were out of date. The orders the game holds are shown again.",
  "hostRefusals.turnEnded": "Your turn has already ended.",
  "hostRefusals.versionMismatch":
    "This game was started with a different version of the rules, so it cannot be continued in this version.",
  "hostRefusals.wrongTurn": "That was for another turn. The game is shown as it stands now."
} as const);
