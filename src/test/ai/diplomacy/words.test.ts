import { beforeAll, describe, expect, it } from "vitest";
import { whatWouldItTake } from "../../../main/ai/diplomacy/suggest";
import { scoreTreaty } from "../../../main/ai/diplomacy/score";
import {
  reasonCodes,
  suggestionCodes,
  type Reason,
  type ReasonRecord,
  type Suggestion
} from "../../../main/engine/types";
import {
  aiDiplomacyWordsLoaded,
  headlineLine,
  loadAiDiplomacyWords,
  reasonLine,
  recordLine,
  suggestionLine
} from "../../../main/presentation/diplomacy/aiReasonWords";
import { outlookText, reasonText } from "../../../main/presentation/diplomacy/aiReasons";
import { board, body, europeScenario, f, funds, spainScenario, territoryId, transfer, viewOf } from "./support";

const spain = spainScenario();
const europe = europeScenario();
const [republic, north, south] = [f("republic"), f("north"), f("south")];
const context = { scenario: spain, you: republic };
const ids = /\b(republic|north|south|castilla-la-mancha|madrid)\b|[a-z]+-[a-z]+/u;

describe("the reasons in words", () => {
  it("say plain things before the words load, and then the words", async () => {
    expect(aiDiplomacyWordsLoaded()).toBe(false);
    expect(reasonLine(context, { amount: -3, code: "margin" })).toBe("Their reasons");
    expect(headlineLine(context, [])).toBe("Their reasons");
    await loadAiDiplomacyWords();
    await loadAiDiplomacyWords();
    expect(aiDiplomacyWordsLoaded()).toBe(true);
  });

  describe("once loaded", () => {
    beforeAll(async () => {
      await loadAiDiplomacyWords();
    });

    it("words every reason code, for either sign, without an id", () => {
      for (const code of reasonCodes) {
        for (const amount of [4, -4]) {
          const reason: Reason = {
            amount,
            clause: 0,
            code,
            kind: "transfer",
            place: territoryId("madrid"),
            side: north
          };
          const text = reasonLine({ ...context, clauses: [transfer(north, south, 2)] }, reason);
          expect(text.length, code).toBeGreaterThan(8);
          expect(text, code).not.toMatch(/[a-z]+-[a-z]+/u);
          expect(text, code).not.toContain("{");
        }
      }
    });

    it("says the examples a person would read", () => {
      expect(reasonLine(context, { amount: -4, code: "promise-trust", side: republic })).toBe(
        "They don't trust you yet."
      );
      expect(reasonLine(context, { amount: -4, code: "promise-trust", side: north })).toBe(
        "They don't trust Northern Insurgent Command yet."
      );
      const ahead = { amount: -8, code: "leader-cold" as const, side: f("france") };
      expect(reasonLine({ scenario: europe }, ahead)).toBe("French Empire is too far ahead for them to deal with.");
      expect(reasonLine({ ...context }, { amount: -2, code: "war", side: republic })).toBe("They are at war with you.");
      expect(reasonLine({ ...context }, { amount: -100, code: "veto-wary", side: republic })).toBe(
        "They will not make promises with you while trust is this low."
      );
      expect(reasonLine({ ...context }, { amount: 3, code: "want" })).toBe(
        "They want to be free to act against ground they covet."
      );
      expect(reasonLine({ ...context }, { amount: -3, code: "want" })).toBe(
        "They have designs on ground held by a side in this treaty."
      );
      expect(reasonLine({ ...context }, { amount: -3, code: "want", place: territoryId("madrid") })).toBe(
        "They do not want to lose Madrid."
      );
      expect(reasonLine({ ...context }, { amount: 3, code: "clause" })).toBe("The terms help them.");
      expect(reasonLine({ ...context }, { amount: -3, code: "clause" })).toBe("The terms cost them.");
      expect(
        reasonLine({ ...context, clauses: [transfer(north, south, 2)] }, { amount: -3, clause: 0, code: "clause" })
      ).toBe("It costs them: Northern Insurgent Command gives Southern Insurgent Command 2 Funds.");
    });

    it("heads a refusal with its worst reason, or says you ask for more than you offer", () => {
      expect(
        headlineLine(context, [
          { amount: -5, code: "clause" },
          { amount: -1, code: "margin" }
        ])
      ).toBe("You ask for more than you offer.");
      const ask = scoreTreaty(
        viewOf(spain, board(spain), north),
        north,
        body([north, south], [transfer(south, north, 1)]),
        {}
      );
      expect(headlineLine(context, ask.reasons).length).toBeGreaterThan(5);
      expect(
        headlineLine(context, [
          { amount: -4, code: "promise-trust", side: republic },
          { amount: -2, code: "clause" }
        ])
      ).toBe("They don't trust you yet.");
      expect(headlineLine(context, [{ amount: 4, code: "clause" }])).toBe("They would sign this.");
      expect(headlineLine(context, [])).toBe("They would sign this.");
      expect(reasonText(context, { amount: 1, code: "talk" })).toBe("Your tone has warmed them.");
    });

    it("words every suggestion, and what a computer did with an agreement", () => {
      const state = board(europe);
      const [austria, bavaria, russia] = [f("austria"), f("bavaria"), f("russia")];
      const drafts = [
        body([austria, bavaria], [{ members: [austria, bavaria], type: "non-aggression" }], 6),
        body([austria, russia], [{ amount: 12, from: austria, resourceId: funds, to: russia, type: "transfer" }], 4),
        body(
          [russia, f("france")],
          [{ members: [russia, f("france")], type: "non-aggression" }, transfer(russia, f("france"), 1)],
          6
        )
      ];
      const suggestions: Suggestion[] = [];
      for (const draft of drafts)
        for (const who of [austria, russia])
          suggestions.push(...whatWouldItTake(viewOf(europe, state, who), who, draft, { most: 12 }));
      const lifetimes: Suggestion[] = [
        { body: drafts[0]!, code: "longer", edit: { kind: "lifetime", lifetime: 8 }, score: 2 },
        { body: { ...drafts[0]!, lifetime: 1 }, code: "shorter", edit: { kind: "lifetime", lifetime: 1 }, score: 2 },
        { body: drafts[2]!, code: "drop-clause", edit: { index: 1, kind: "drop" }, score: 2 }
      ];
      for (const suggestion of [...suggestions, ...lifetimes]) {
        const text = suggestionLine(
          { clauses: suggestion.code === "drop-clause" ? drafts[2]!.clauses : drafts[0]!.clauses, scenario: europe },
          suggestion
        );
        expect(text.length).toBeGreaterThan(8);
        expect(text).not.toMatch(/[a-z]+-[a-z]+-/u);
      }
      expect(new Set(suggestions.map((suggestion) => suggestion.code)).size).toBeGreaterThan(0);
      expect(suggestionLine({ scenario: europe }, lifetimes[2]!)).toBe("The terms cost them.");
      expect(suggestionLine({ scenario: europe }, lifetimes[0]!)).toBe("Make it last 8 turns.");
      expect(suggestionLine({ scenario: europe }, lifetimes[1]!)).toBe("Make it last only 1 turn.");
      expect(suggestionCodes.every((code) => typeof code === "string")).toBe(true);
    });

    it("tells after the fact why a computer kept or broke its word", () => {
      const base: Omit<ReasonRecord, "kind"> = {
        against: [north],
        breach: "attacked",
        cost: 9,
        gain: 14,
        place: territoryId("madrid"),
        ref: "x",
        stay: 0,
        turn: 8
      };
      expect(recordLine(spain, republic, { ...base, kind: "broke" })).toBe(
        "Republican Government broke its word to Northern Insurgent Command: Madrid was worth more to it than their trust."
      );
      expect(recordLine(spain, republic, { ...base, kind: "kept" })).toBe(
        "Republican Government kept its word to Northern Insurgent Command, though Madrid tempted it."
      );
      const bare = { ...base, place: undefined } as unknown as Omit<ReasonRecord, "kind">;
      expect(recordLine(spain, republic, { ...bare, kind: "kept" })).toBe(
        "Republican Government kept its word to Northern Insurgent Command."
      );
      expect(recordLine(spain, republic, { ...base, gain: 0, kind: "broke" })).toBe(
        "Republican Government broke its word to Northern Insurgent Command: it could not keep its promise."
      );
      expect(recordLine(spain, republic, { ...bare, kind: "broke" })).toBe(
        "Republican Government broke its word to Northern Insurgent Command: it could not keep its promise."
      );
      expect(recordLine(spain, republic, { ...base, kind: "noticed" })).toBe(
        "Republican Government gave notice to end an agreement it no longer valued."
      );
      for (const kind of ["kept", "broke", "noticed"] as const)
        expect(recordLine(spain, republic, { ...base, kind })).not.toMatch(ids);
    });

    it("gives each faction's outlook for the screens, in plain English", () => {
      for (const scenario of [spain, europe])
        for (const faction of scenario.factions) expect(outlookText(scenario, faction.id).length).toBeGreaterThan(10);
      expect(outlookText(spain, republic)).toMatch(/insurgent/u);
      expect(outlookText({ ...spain, ai: { ...spain.ai, diplomacy: undefined } } as never, republic)).toBe("");
    });
  });
});
