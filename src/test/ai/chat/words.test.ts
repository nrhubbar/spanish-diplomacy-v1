import { beforeAll, describe, expect, it } from "vitest";
import { acknowledge } from "../../../main/ai/chat/answer";
import { treatyViewFor } from "../../../main/ai/diplomacy/facts";
import {
  chatRefusalCodes,
  type ChatMessage,
  type ReplyBody,
  type StatementBrokenOutcome
} from "../../../main/engine/types";
import { askText, chatRefusalText, messageText, replyText } from "../../../main/presentation/diplomacy/chat";
import { loadDiplomacyWords } from "../../../main/presentation/diplomacy/treatyWords";
import { describeSystemOutcome } from "../../../main/presentation/report/system/describe";
import { board, draws, f, spainScenario } from "./support";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/chat";
import "../../../main/i18n/en/orders";
import "../../../main/i18n/en/card";

const spain = spainScenario();
const [republic, north, south] = [f("republic"), f("north"), f("south")];
const body: ReplyBody = {
  band: "wary",
  claim: "no-trust",
  intent: "attack",
  number: 35,
  side: republic,
  to: "1",
  variant: 0
};

beforeAll(async () => {
  await loadDiplomacyWords();
});

describe("a computer's answer in words, made at display time", () => {
  it("is the voice's line for the claim, with the names and numbers put in, and 'you' for the reader", () => {
    const line = replyText(spain, north, body, republic);
    expect(line).toContain("against you");
    expect(line).toContain("35");
    expect(replyText(spain, north, body, south)).toContain("the Republic");
    expect(replyText(spain, north, body)).toContain("the Republic");
    expect(replyText(spain, north, body, republic)).not.toMatch(/[{}]/u);
  });

  it("speaks in the faction's own voice: the same facts are worded differently by a different voice", () => {
    const north_ = replyText(spain, north, { ...body, claim: "yes", number: 9, variant: 3 }, republic);
    const south_ = replyText(spain, south, { ...body, claim: "yes", number: 9, variant: 3 }, republic);
    expect(north_).not.toBe(south_);
  });

  it("names a place, or says 'That ground' where a line needs one and there is none", () => {
    const keep: ReplyBody = {
      band: "neutral",
      claim: "no",
      intent: "keep",
      number: 12,
      place: "madrid" as never,
      side: republic,
      to: "1",
      variant: 0
    };
    expect(replyText(spain, north, keep, republic)).toContain("Madrid");
    expect(replyText(spain, north, { ...keep, place: undefined } as never, republic)).toContain(
      "No. That ground is worth" // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    );
  });

  it("falls back to the common fallback for a hedge or a refusal, and to the common lines for a side with no voice, and to nothing for a scenario with none", () => {
    expect(replyText(spain, north, { ...body, claim: "hedge", intent: "fear" }, republic)).toMatch(/\S/u);
    // A faction with no voice is worded by the common lines alone, without a lead or a tail.
    expect(replyText(spain, "ghost" as never, body, republic)).toBe(
      "I do not plan to attack you. Our trust stands at 35." // wording-ok: reply lines written in the scenario data
    );
    expect(replyText({ ...spain, voices: undefined } as never, north, body, republic)).toBe("");
  });

  it("acknowledges a warm or harsh word with a short stock line carrying the speaker's name", () => {
    const view = treatyViewFor(spain, board(spain), north);
    for (const tone of ["friendly", "hostile"] as const) {
      const given = acknowledge(view, spain.voices as never, north, republic, "4", tone, draws(0.5));
      expect(given).toMatchObject({ claim: tone, intent: "talk", side: republic, to: "4" });
      expect(replyText(spain, north, given, republic).split(" ").length).toBeLessThanOrEqual(26);
    }
  });
});

describe("a message as it is read", () => {
  const message = (author: string, bodyOf: ChatMessage["body"], kind: ChatMessage["kind"]): ChatMessage => ({
    author: f(author),
    body: bodyOf,
    id: "1",
    kind,
    turn: 1
  });

  it("shows a person's words as written, a question as the fixed list words it, and an answer in its voice", () => {
    expect(messageText(spain, message("republic", "Hello <i>there</i>", "say"), republic)).toBe("Hello <i>there</i>");
    expect(messageText(spain, message("republic", { intent: "attack" }, "ask"), republic)).toBe(t("chat.ask.attack"));
    expect(messageText(spain, message("republic", { intent: "attack", subject: south }, "ask"), republic)).toBe(
      t("chat.ask.attackSide", { side: "the Southern Command" })
    );
    expect(messageText(spain, message("north", body, "reply"), republic)).toContain("35");
  });

  it("speaks at the table without a lead said in confidence", () => {
    const warm = { ...body, band: "warm" as const, claim: "yes" as const, intent: "pact" as const };
    const all = Array.from({ length: 80 }, (_, variant) =>
      replyText(spain, north, { ...warm, variant }, republic, true)
    );
    expect(all.some((text) => /in confidence/iu.test(text))).toBe(false);
    const private_ = Array.from({ length: 80 }, (_, variant) =>
      replyText(spain, north, { ...warm, variant }, republic, false)
    );
    expect(private_.some((text) => /in confidence/iu.test(text))).toBe(true);
    const message: ChatMessage = { author: north, body: { ...warm, variant: 1 }, id: "1", kind: "reply", turn: 1 };
    expect(messageText(spain, message, republic, "table")).toBe(
      replyText(spain, north, { ...warm, variant: 1 }, republic, true)
    );
  });

  it("words every question of the list", () => {
    const wording = (["attack", "pact", "fear", "want", "keep", "why", "friend", "take", "join"] as const).map(
      (intent) => askText(spain, { intent, subject: south }, republic, republic)
    );
    expect(wording).toEqual([
      t("chat.ask.attackSide", { side: "the Southern Command" }),
      t("chat.ask.pact"),
      t("chat.ask.fear"),
      t("chat.ask.want"),
      t("chat.ask.keepSide", { side: "the Southern Command" }),
      t("chat.ask.why"),
      t("chat.ask.friend"),
      t("chat.ask.take"),
      t("chat.ask.join", { side: "the Southern Command" })
    ]);
    expect(askText(spain, { intent: "keep" }, republic, republic)).toBe(t("chat.ask.keep"));
  });

  it("words every refusal in plain English with no code in it", () => {
    for (const code of chatRefusalCodes) {
      const text = chatRefusalText({ code });
      expect(text, code).toMatch(/^[A-Z]/u);
      expect(text, code).not.toContain(code.includes("-") ? code : "\u0000");
      expect(text).not.toMatch(/chat\.refusal/u);
    }
  });
});

describe("a statement that did not hold, in the report", () => {
  const base: StatementBrokenOutcome = {
    audience: [republic, north],
    channel: "pair",
    claim: "no-trust",
    intent: "attack",
    kind: "statement-broken",
    side: south,
    speaker: north,
    stated: 1,
    to: republic
  };
  const line = (outcome: StatementBrokenOutcome, viewer?: typeof republic): string =>
    describeSystemOutcome(outcome, { scenario: spain, ...(viewer === undefined ? {} : { viewer }) });

  it("says what the computer told the reader, with the line it said", () => {
    expect(line(base, republic)).toBe(
      t("chat.brokeNoAttack", { side: "the Southern Command", speaker: "The Northern Command", to: "you" })
    );
    expect(line({ ...base, side: republic }, republic)).toBe(
      t("chat.brokeNoAttack", { side: "you", speaker: "The Northern Command", to: "you" })
    );
    expect(line(base)).toBe(
      t("chat.brokeNoAttack", { side: "the Southern Command", speaker: "The Northern Command", to: "the Republic" })
    );
  });

  it("words a promised attack, a promised join and a promise kept in the same plain way, and a table statement as said to the table", () => {
    expect(line({ ...base, claim: "yes" }, republic)).toBe(
      t("chat.brokeAttack", { side: "the Southern Command", speaker: "The Northern Command", to: "you" })
    );
    expect(line({ ...base, claim: "yes", intent: "join" }, republic)).toBe(
      t("chat.brokeJoin", { side: "the Southern Command", speaker: "The Northern Command", to: "you" })
    );
    expect(line({ ...base, claim: "yes", intent: "keep" }, republic)).toBe(
      t("chat.brokeKeep", { side: "the Southern Command", speaker: "The Northern Command", to: "you" })
    );
    expect(line({ ...base, channel: "table" }, republic)).toBe(
      t("chat.brokeNoAttack", { side: "the Southern Command", speaker: "The Northern Command", to: "the table" })
    );
    const bare: StatementBrokenOutcome = { ...base };
    delete (bare as { side?: unknown }).side;
    expect(line(bare, republic)).toContain("told you");
  });
});
