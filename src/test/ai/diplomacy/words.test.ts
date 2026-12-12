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
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/aiDiplomacy";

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
        t("aiDiplomacy.distrustYou")
      );
      expect(reasonLine(context, { amount: -4, code: "promise-trust", side: north })).toBe(
        t("aiDiplomacy.distrustSide", { side: "Northern Insurgent Command" })
      );
      const ahead = { amount: -8, code: "leader-cold" as const, side: f("france") };
      expect(reasonLine({ scenario: europe }, ahead)).toBe(t("aiDiplomacy.leaderCold", { side: "French Empire" }));
      expect(reasonLine({ ...context }, { amount: -2, code: "war", side: republic })).toBe(t("aiDiplomacy.atWarYou"));
      expect(reasonLine({ ...context }, { amount: -100, code: "veto-wary", side: republic })).toBe(
        t("aiDiplomacy.waryYou")
      );
      expect(reasonLine({ ...context }, { amount: 3, code: "want" })).toBe(t("aiDiplomacy.wantGainAnywhere"));
      expect(reasonLine({ ...context }, { amount: -3, code: "want" })).toBe(t("aiDiplomacy.wantCostAnywhere"));
      expect(reasonLine({ ...context }, { amount: -3, code: "want", place: territoryId("madrid") })).toBe(
        t("aiDiplomacy.wantCost", { place: "Madrid" })
      );
      expect(reasonLine({ ...context }, { amount: 3, code: "clause" })).toBe(t("aiDiplomacy.termsGain"));
      expect(reasonLine({ ...context }, { amount: -3, code: "clause" })).toBe(t("aiDiplomacy.termsCost"));
      expect(
        reasonLine({ ...context, clauses: [transfer(north, south, 2)] }, { amount: -3, clause: 0, code: "clause" })
      ).toBe(
        t("aiDiplomacy.clauseCost", { clause: "Northern Insurgent Command gives Southern Insurgent Command 2 Funds." })
      );
    });

    it("heads a refusal with its worst reason, or says you ask for more than you offer", () => {
      expect(
        headlineLine(context, [
          { amount: -5, code: "clause" },
          { amount: -1, code: "margin" }
        ])
      ).toBe(t("aiDiplomacy.askMore"));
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
      ).toBe(t("aiDiplomacy.distrustYou"));
      expect(headlineLine(context, [{ amount: 4, code: "clause" }])).toBe(t("aiDiplomacy.signs"));
      expect(headlineLine(context, [])).toBe(t("aiDiplomacy.signs"));
      expect(reasonText(context, { amount: 1, code: "talk" })).toBe(t("aiDiplomacy.talkWarm"));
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
      expect(suggestionLine({ scenario: europe }, lifetimes[2]!)).toBe(t("aiDiplomacy.termsCost"));
      expect(suggestionLine({ scenario: europe }, lifetimes[0]!)).toBe(t("aiDiplomacy.longer", { turns: 8 }));
      expect(suggestionLine({ scenario: europe }, lifetimes[1]!)).toBe(t("aiDiplomacy.shorter", { turns: 1 }));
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
        t("aiDiplomacy.brokeWord", {
          others: "Northern Insurgent Command",
          place: "Madrid",
          side: "Republican Government"
        })
      );
      expect(recordLine(spain, republic, { ...base, kind: "kept" })).toBe(
        t("aiDiplomacy.keptWord", {
          others: "Northern Insurgent Command",
          place: "Madrid",
          side: "Republican Government"
        })
      );
      const bare = { ...base, place: undefined } as unknown as Omit<ReasonRecord, "kind">;
      expect(recordLine(spain, republic, { ...bare, kind: "kept" })).toBe(
        t("aiDiplomacy.keptWordAnywhere", { others: "Northern Insurgent Command", side: "Republican Government" })
      );
      expect(recordLine(spain, republic, { ...base, gain: 0, kind: "broke" })).toBe(
        t("aiDiplomacy.brokeWordAnywhere", { others: "Northern Insurgent Command", side: "Republican Government" })
      );
      expect(recordLine(spain, republic, { ...bare, kind: "broke" })).toBe(
        t("aiDiplomacy.brokeWordAnywhere", { others: "Northern Insurgent Command", side: "Republican Government" })
      );
      expect(recordLine(spain, republic, { ...base, kind: "noticed" })).toBe(
        t("aiDiplomacy.gaveNotice", { side: "Republican Government" })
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
