import { addMessages } from "../index";

/** What an online game says when it cannot do what was asked, for every case a player can meet. */
export const remote = addMessages({
  "remote.badResponse":
    "The game server sent something this version of the game does not understand. The app may be out of date: close it and open it again to update.",
  "remote.busy": "The game server is busy. Please try again in a moment.",
  "remote.deadlinePassed": "Time is up for this turn, so no more orders are taken.",
  "remote.gameEnded": "This game is over.",
  "remote.gameStopped.host": "The host has paused this game. It continues when they resume it.",
  "remote.gameStopped.idle": "This game stopped because nobody played for three turns. The host can start it again.",
  "remote.gameStopped.tooLarge": "This game has grown too large to save. The host can end it.",
  "remote.gameStopped.needsVersion":
    "This game needs a version of the rules that is not available yet, so it cannot be continued for now.",
  "remote.gameStopped.plain": "This game is paused.",
  "remote.internal": "Something went wrong on the game server. Please try again.",
  "remote.malformed": "That could not be sent. Please check it and try again.",
  "remote.network": "The game could not be reached. Check your connection and try again.",
  "remote.noRequest": "Nobody has asked for that seat.",
  "remote.notHost": "Only the host of the game can do that.",
  "remote.notLobby": "The game has already started.",
  "remote.notReady": "Everyone must be ready before the game starts.",
  "remote.notStarted": "The game has not started yet.",
  "remote.notYourSeat": "That seat is not yours.",
  "remote.ordersChanged":
    "Your orders for this turn were changed on another device. The orders the game holds are shown.",
  "remote.requestPending": "Someone has already asked for that seat.",
  "remote.seatTaken": "That seat is already taken.",
  "remote.signedOut": "You have been signed out. Please sign in again.",
  "remote.chatLimit": "You have spoken or changed your talk too many times this turn. Try again next turn.",
  "remote.draftLimit": "You have changed your treaties too many times this turn. Try again next turn.",
  "remote.tooManyChanges": "You have changed your orders too many times this turn.",
  "remote.unknownAction":
    "The game server does not know that request. The app may be out of date: close it and open it again to update.",
  "remote.unknownGame": "That game could not be found. It may have been deleted.",
  "remote.unknownSeat": "That seat is not in this game."
} as const);
