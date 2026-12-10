import { describe, expect, it } from "vitest";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import { chatIntents, type AskBody, type GameState, type Scenario } from "../../../main/engine/types";
import { replyText } from "../../../main/presentation/diplomacy/chat";
import { answered, attackOn, board, draws, europeScenario, f, spainScenario, withPact, withTrust } from "./support";

/**
 * A scripted conversation per intent for each of the three Spanish voices and the six European ones:
 * the question, the setup of the view, the three numbers the stream gives, the structured answer and
 * the words. The expected rows are in `conversations.rows.json` (a reviewed snapshot; `vitest -u`
 * rewrites it): any change to a plan, a choice or a stock line shows as a diff to read.
 */

interface Speaker {
  readonly asker: string;
  readonly scenario: Scenario;
  readonly self: string;
  readonly subject: string;
  readonly voice: string;
}

const spain = spainScenario();
const europe = europeScenario();
const speakers: readonly Speaker[] = [
  { asker: "austria", scenario: europe, self: "france", subject: "russia", voice: "imperial" },
  { asker: "austria", scenario: europe, self: "united-kingdom", subject: "russia", voice: "mercantile" },
  { asker: "austria", scenario: europe, self: "spain", subject: "russia", voice: "cautious-court" },
  { asker: "austria", scenario: europe, self: "papal-states", subject: "russia", voice: "zealous" },
  { asker: "austria", scenario: europe, self: "bavaria", subject: "russia", voice: "opportunist" },
  { asker: "austria", scenario: europe, self: "serbia", subject: "russia", voice: "rebel" },
  { asker: "north", scenario: spain, self: "republic", subject: "south", voice: "republican" },
  { asker: "republic", scenario: spain, self: "north", subject: "south", voice: "northern-command" },
  { asker: "republic", scenario: spain, self: "south", subject: "north", voice: "southern-command" }
];

/** The same speaker with a pact, warm trust, an open draft asking it for money, an attack planned and a broken promise on record. */
function busy(speaker: Speaker): { readonly own: { orders: never[] }; readonly state: GameState } {
  const { asker, scenario, self, subject } = speaker;
  let state = withTrust(withPact(board(scenario), [f(self), f(asker)]), {
    [`${self}>${asker}`]: 80,
    [`${asker}>${self}`]: 70
  });
  const made = createDraft(scenario, state, f(asker), {
    clauses: [{ amount: 5, from: f(self), resourceId: "funds" as never, to: f(asker), type: "transfer" }],
    lifetime: 3,
    parties: [f(asker), f(self)]
  });
  if (made.ok) state = made.state;
  // Its orders would break the pact it has with the asker, if it has an army beside the asker's ground, else they attack the subject.
  const order = attackOn(scenario, state, f(self), f(asker)) ?? attackOn(scenario, state, f(self), f(subject));
  return { own: { orders: (order === undefined ? [] : [order]) as never[] }, state };
}

const words = (text: string): number => text.split(/\s+/u).filter((word) => word !== "").length;

function row(
  speaker: Speaker,
  setup: "busy" | "calm" | "hostile",
  intent: (typeof chatIntents)[number],
  values: readonly number[]
): string {
  const { asker, scenario, self, subject } = speaker;
  const ask: AskBody = {
    intent,
    ...(["attack", "join"].includes(intent) ? { subject: f(subject) } : intent === "keep" ? { subject: f(asker) } : {})
  };
  const { own, state } =
    setup === "busy"
      ? busy(speaker)
      : {
          own: { orders: [] },
          state: setup === "hostile" ? withTrust(board(scenario), { [`${self}>${asker}`]: 3 }) : board(scenario)
        };
  const given = answered(scenario, f(self), { ask, asker: f(asker), own, random: draws(...values), state });
  const line = replyText(scenario, f(self), given.body, f(asker));
  // Every answer carries a real number or a name, and reads as a sentence.
  expect(line, `${speaker.voice} ${intent}`).toMatch(/\d|[A-Z]\w+/u);
  expect(line).not.toMatch(/[{}]|undefined|NaN/u);
  expect(words(line), line).toBeLessThanOrEqual(26);
  return JSON.stringify({
    ask,
    asker,
    body: given.body,
    draws: values,
    kept: given.statement === undefined ? undefined : { claim: given.statement.claim, truth: given.statement.truth },
    line,
    self,
    setup,
    voice: speaker.voice
  });
}

describe("scripted conversations, one per intent per voice", () => {
  const rows: string[] = [];
  for (const speaker of speakers) {
    for (const intent of chatIntents) rows.push(row(speaker, "calm", intent, [0.99, 0, 0.37]));
    for (const intent of ["attack", "join", "keep", "take", "why"] as const)
      rows.push(row(speaker, "busy", intent, [0.99, 0, 0.61]));
    rows.push(row(speaker, "busy", "keep", [0.99, 0.999, 0.12]));
    rows.push(row(speaker, "calm", "fear", [0.99, 0.999, 0.84]));
    rows.push(row(speaker, "hostile", "friend", [0, 0.5, 0.2]));
  }

  it("answers every intent in every voice with the same structured answer and words as the reviewed table", async () => {
    await expect(rows.join("\n")).toMatchFileSnapshot("./conversations.rows.jsonl");
  });

  it("has nine voices, each speaking every intent in plain English with at most about twenty words", () => {
    const voices = new Set(rows.map((entry) => (JSON.parse(entry) as { voice: string }).voice));
    expect(voices.size).toBe(9);
    for (const entry of rows) {
      const parsed = JSON.parse(entry) as { line: string; body: { intent: string } };
      expect(words(parsed.line)).toBeLessThanOrEqual(26);
    }
    const intents = new Set(rows.map((entry) => (JSON.parse(entry) as { body: { intent: string } }).body.intent));
    expect([...intents].sort()).toEqual([...chatIntents].sort());
  });

  it("states, hedges, lies or refuses as the draws say, and only a deceptive voice lies", () => {
    const parsed = rows.map(
      (entry) =>
        JSON.parse(entry) as {
          body: { claim: string };
          kept?: { truth: boolean };
          self: string;
          voice: string;
          setup: string;
          draws: number[];
        }
    );
    const lied = parsed.filter((entry) => entry.kept?.truth === false);
    expect(lied.length).toBeGreaterThan(0);
    // Deception at or above the scenario's line (0.5): France 0.7, the United Kingdom 0.5, Northern Command 0.5, Southern Command 0.6.
    for (const entry of lied) expect(["france", "united-kingdom", "north", "south"]).toContain(entry.self);
    expect(parsed.some((entry) => entry.body.claim === "hedge")).toBe(true);
    expect(parsed.some((entry) => entry.body.claim === "refuse")).toBe(true);
    for (const entry of parsed.filter((candidate) =>
      ["spain", "papal-states", "bavaria", "serbia", "republic"].includes(candidate.self)
    ))
      expect(entry.kept?.truth ?? true).toBe(true);
  });
});
