import { templateOf } from "../../engine/chat/lines";
import type { AskBody, ChatMessage, ChatRefusal, FactionId, ReplyBody, Scenario } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/chat";

/**
 * Talk in words. The engine stores a computer's answer as codes (an intent, a claim, numbers, the
 * number of a stock line); this makes the sentence, from the scenario's voice for that faction, at
 * display time, so a player with another catalog later reads the same facts. It is loaded on its
 * own (`import("./chat")`), so no stock line is in the first load. Free text from a person is
 * returned as it was written: it is shown as text, never as markup.
 */

const slot = /\{(side|Side|other|number|place|Place|turn)\}/gu;

/** A side's name as it reads in a sentence ("the Papal States"), or "you" for the reader. */
function nameOf(scenario: Scenario, viewer: FactionId | undefined, id: FactionId | undefined): string {
  if (id === undefined) return "";
  return id === viewer ? t("chat.you") : sentenceName(scenario, id);
}

/** A side's name inside a sentence: the scenario's own sentence form, else its formal name. */
export function sentenceName(scenario: Scenario, id: FactionId): string {
  return scenario.voices?.names[id] ?? scenario.index.factions.get(id)?.name ?? "";
}

/** What a computer player said, in its voice, as the viewer reads it. `author` is the faction that said it. */
export function replyText(
  scenario: Scenario,
  author: FactionId,
  body: ReplyBody,
  viewer?: FactionId,
  atTheTable = false
): string {
  const rules = scenario.voices;
  if (rules === undefined) return "";
  const template = templateOf(
    rules,
    rules.assign[author] ?? "",
    body.intent,
    body.claim,
    body.band,
    body.variant,
    atTheTable
  );
  const place =
    body.place === undefined
      ? t("chat.thatGround")
      : (scenario.index.territories.get(body.place)?.name ?? t("chat.thatGround"));
  return template.replaceAll(slot, (_, name: string) => {
    switch (name) {
      case "side":
      case "other":
        return nameOf(scenario, viewer, body.side);
      case "Side":
        return nameOf(scenario, viewer, body.side).replace(/^./u, (letter) => letter.toUpperCase());
      case "number":
        return String(body.number ?? "");
      case "place":
        return place;
      case "Place":
        return place.replace(/^./u, (letter) => letter.toUpperCase());
      default:
        return String(body.turn ?? "");
    }
  });
}

/** A question from the fixed list, as the reader sees it in the channel ("Will you attack me?"). */
export function askText(scenario: Scenario, ask: AskBody, asker: FactionId, viewer?: FactionId): string {
  const about = ask.subject !== undefined && ask.subject !== asker ? nameOf(scenario, viewer, ask.subject) : undefined;
  switch (ask.intent) {
    case "attack":
      return about === undefined ? t("chat.ask.attack") : t("chat.ask.attackSide", { side: about });
    case "keep":
      return about === undefined ? t("chat.ask.keep") : t("chat.ask.keepSide", { side: about });
    case "join":
      return t("chat.ask.join", { side: about ?? "" });
    case "pact":
      return t("chat.ask.pact");
    case "fear":
      return t("chat.ask.fear");
    case "want":
      return t("chat.ask.want");
    case "why":
      return t("chat.ask.why");
    case "friend":
      return t("chat.ask.friend");
    case "take":
      return t("chat.ask.take");
  }
}

/** The line a message shows: a person's own words, their question, or a computer's answer. */
export function messageText(scenario: Scenario, message: ChatMessage, viewer?: FactionId, channel?: string): string {
  const { body } = message;
  if (typeof body === "string") return body;
  // A message read in a channel knows whether it was said at the table, where the voice does not speak in confidence.
  return "variant" in body
    ? replyText(
        scenario,
        message.author,
        body,
        viewer,
        (channel ?? ("channel" in message ? message.channel : undefined)) === "table"
      )
    : askText(scenario, body, message.author, viewer);
}

/** Why a talk command was refused, in plain words. */
export function chatRefusalText(refusal: ChatRefusal): string {
  return t(
    `chat.refusal.${refusal.code.replaceAll(/-([a-z])/gu, (_, letter: string) => letter.toUpperCase())}` as "chat.refusal.tooLong"
  );
}
