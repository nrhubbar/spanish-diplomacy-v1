import { addMessages } from "../index";

/** Online words only the online screens' own chunk needs: the join list, the lobby's time, the way back, what follows Send. Loaded with them, never with the first screen. */
export const onlineMore = addMessages({
  "onlineMore.push.unavailable": "Notifications aren't available in this browser.",
  "onlineMore.continue.signedOut": "You were playing an online game. Sign in to go back to it.",
  "onlineMore.continue.signedIn": "You were playing an online game.",
  "onlineMore.continue.signIn": "Login",
  "onlineMore.continue.back": "Resume",
  "onlineMore.join.askShort": "Ask",
  "onlineMore.join.computerSides": "Played by the computer",
  "onlineMore.join.takenSides": "Taken",
  "onlineMore.join.openShort": "Open",
  "onlineMore.join.youHave": "You have {side}. Play.",
  "onlineMore.join.play": "Play",
  "onlineMore.dur.minutes": "{n} minutes",
  "onlineMore.dur.hour": "1 hour",
  "onlineMore.dur.hours": "{n} hours",
  "onlineMore.dur.days": "{n} days",
  "onlineMore.lobby.timerFirst": "{first} for the first turn, then {timer}",
  "onlineMore.game.waitingOne": "Orders sent. Waiting for 1 other player.",
  "onlineMore.game.waitingMany": "Orders sent. Waiting for {count} other players.",
  "onlineMore.game.playingNow": "Orders sent. The turn is being played.",
  "onlineMore.game.changeOrders": "Change",
  "onlineMore.saved": "Saved."
} as const);
