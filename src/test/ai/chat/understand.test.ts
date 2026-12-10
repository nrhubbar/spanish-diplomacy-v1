import { describe, expect, it } from "vitest";
import { toneOf, understandText } from "../../../main/ai/chat/understand";
import type { ChatIntent, VoicesRules } from "../../../main/engine/types";
import { europeScenario, f, spainScenario } from "./support";

const spain = spainScenario();
const europe = europeScenario();
const rules = spain.voices as VoicesRules;
const read = (text: string) => understandText(spain, rules, text, f("north"), f("republic"));

describe("free text is matched only against a small keyword table", () => {
  it.each<[string, ChatIntent]>([
    ["Will you attack me?", "attack"],
    ["are you going to attack us next turn", "attack"],
    ["who do you fear?", "fear"],
    ["Who is your friend these days", "friend"],
    ["Would you join us against the south", "join"],
    ["will you keep your word", "keep"],
    ["Will you sign a pact with me", "pact"],
    ["what would it take to get you onside", "take"],
    ["What do you want?", "want"],
    ["why did you refuse my treaty", "why"]
  ])("reads %s as %s", (text, intent) => {
    expect(read(text)).toMatchObject({ intent });
  });

  it("does not claim to understand more than it does: one weak word, two intents at once, or a stray word is only tone", () => {
    for (const text of ["attack", "I wonder about the weather", "pact treaty fear afraid", "", "what a lovely day"]) {
      expect(read(text).intent, text).toBeUndefined();
    }
    expect(read("attack").confidence).toBeLessThan(rules.keywordConfidence);
  });

  it("takes two weak words as a question, and the side it names (never its own or the speaker's)", () => {
    expect(read("the price, what is the cost").intent).toBe("take");
    const named = understandText(
      europe,
      europe.voices as VoicesRules,
      "will you attack Austria? tell France and Russian Empire",
      f("prussia"),
      f("france")
    );
    expect(named).toMatchObject({ intent: "attack", subject: "austria" });
    expect(read("will you attack north or the Republican Government").subject).toBeUndefined();
    expect(read("will you attack Southern Insurgent Command").subject).toBe("south");
  });

  it("reads tone: friendly, hostile or neither, with a negation turning a kind word", () => {
    const table = rules.understand;
    expect(toneOf(table, "Thank you, my friend, for your kind words")).toBe("friendly");
    expect(toneOf(table, "You coward and liar")).toBe("hostile");
    expect(toneOf(table, "Not a friend")).toBe("hostile");
    expect(toneOf(table, "the grain arrives tuesday")).toBe("neutral");
    expect(toneOf(table, "friend liar")).toBe("neutral");
    expect(read("Thank you, my friend")).toMatchObject({ tone: "friendly" });
  });
});
