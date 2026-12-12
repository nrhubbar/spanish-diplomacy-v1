import { addMessages } from "../index";

/**
 * Talk in words: the questions a person may put to a computer player, why a chat command was
 * refused, and the report line for a statement that did not hold. Loaded on its own, with the
 * treaty words, so none of it is in the first load. Plain English: no ids, no rule codes.
 */
export const chat = addMessages({
  "chat.ask.attack": "Will you attack me?",
  "chat.ask.attackSide": "Will you attack {side}?",
  "chat.ask.pact": "Will you sign a pact with me?",
  "chat.ask.fear": "Who do you fear?",
  "chat.ask.want": "What do you want?",
  "chat.ask.keep": "Will you keep your promise to me?",
  "chat.ask.keepSide": "Will you keep your promise to {side}?",
  "chat.ask.why": "Why did you refuse?",
  "chat.ask.friend": "Who is your friend?",
  "chat.ask.take": "What would it take?",
  "chat.ask.join": "Would you join us against {side}?",

  "chat.you": "you",
  "chat.thatGround": "that ground",
  "chat.table": "the table",

  "chat.brokeNoAttack": "{speaker} told {to} it would not attack {side}.",
  "chat.brokeAttack": "{speaker} told {to} it would attack {side}, and did not.",
  "chat.brokeJoin": "{speaker} told {to} it would join the attack on {side}, and did not.",
  "chat.brokeKeep": "{speaker} told {to} it would keep its promise to {side}, and broke it.",

  "chat.refusal.alreadyReported": "You have already reported that message.",
  "chat.refusal.badChannel": "That conversation does not exist.",
  "chat.refusal.badGroup": "A group needs you and at least two other factions, and no more than the limit.",
  "chat.refusal.chatUnavailable": "This game has no chat.",
  "chat.refusal.emptyText": "Write something first.",
  "chat.refusal.groupExists": "There is already a group with exactly those factions.",
  "chat.refusal.messageUnknown": "That message is not there to report.",
  "chat.refusal.notAMember": "You are not in that conversation.",
  "chat.refusal.notAPerson": "Only another person can be muted.",
  "chat.refusal.nobodyToAsk": "Choose a computer player to ask.",
  "chat.refusal.tooLong": "That message is too long.",
  "chat.refusal.tooManyChannels": "You are in as many private conversations as you may be.",
  "chat.refusal.tooManyGroups": "No more groups can be opened now.",
  "chat.refusal.tooManyMessages": "You have sent all the messages you may this turn.",
  "chat.refusal.tooManyMutes": "You have muted as many people as you may.",
  "chat.refusal.tooManyReports": "No more reports can be sent now.",
  "chat.refusal.channelBusy": "This conversation is full for this turn.",
  "chat.refusal.unknownSide": "One of those factions is not in this game."
});
