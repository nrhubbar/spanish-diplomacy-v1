import { describe, expect, it } from "vitest";
import { markWithReasons, scoredNotices } from "../../../main/ai/diplomacy/mark";
import { computerMark, computerNotices, markForComputers } from "../../../main/ai/treatyMark";
import { entropyRolls } from "../../../main/engine/rolls";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import type { DraftBody, FactionId, GameState, Scenario } from "../../../main/engine/types";
import { seededEntropy } from "../../../sim/entropy";
import {
  board,
  body,
  f,
  funds,
  spainScenario,
  transfer,
  withMotives,
  withPact,
  withRules,
  withTrust,
  withoutDiplomacy,
  omitKey
} from "./support";

const spain = spainScenario();
const [republic, north, south] = [f("republic"), f("north"), f("south")];

function drafted(scenario: Scenario, state: GameState, author: FactionId, draft: DraftBody): GameState {
  const made = createDraft(scenario, state, author, draft);
  if (!made.ok) throw new Error(JSON.stringify(made.refusal));
  return made.state;
}

describe("marking by the scorer", () => {
  it("signs a treaty that pays it and refuses one that takes more than it gives", () => {
    const good = drafted(spain, board(spain), north, body([north, south], [transfer(north, south, 3)], 2));
    expect(diplomacyOf(markForComputers(spain, good, [south])).drafts[0]?.marks[south]).toBe("signed");
    const bad = drafted(
      spain,
      board(spain),
      republic,
      body([republic, north], [{ members: [republic, north], type: "non-aggression" }], 6)
    );
    expect(diplomacyOf(markForComputers(spain, bad, [north])).drafts[0]?.marks[north]).toBe("refused");
  });

  it("leaves a person's marks and unmarked human parties alone, and returns the board itself when there is nothing to do", () => {
    const state = board(spain);
    expect(markForComputers(spain, state, [south])).toBe(state);
    const made = drafted(spain, state, north, body([north, south], [transfer(north, south, 3)], 2));
    const marked = markForComputers(spain, made, [south]);
    expect(diplomacyOf(marked).drafts[0]?.marks[north]).toBeUndefined();
    const kept = {
      ...made,
      diplomacy: {
        ...diplomacyOf(made),
        drafts: [{ ...diplomacyOf(made).drafts[0]!, marks: { [south]: "refused" as const } }]
      }
    };
    expect(diplomacyOf(markForComputers(spain, kept, [south])).drafts[0]?.marks[south]).toBe("refused");
  });

  it("decides a close call from the stream it is given, the same way every time, and by the board alone without one", () => {
    // A trade it values at about its margin.
    const close = withRules(
      withMotives(spain, south, (m) => ({ ...m, temperament: { ...m.temperament, margin: 6.2 } })),
      (rules) => rules
    );
    const state = drafted(close, board(close), north, body([north, south], [transfer(north, south, 3)], 2));
    const seen = new Set<string>();
    for (let seed = 1; seed <= 12; seed += 1) {
      const rolls = entropyRolls(seededEntropy(seed)());
      const mark = diplomacyOf(markForComputers(close, state, [south], rolls)).drafts[0]?.marks[south] as string;
      expect(diplomacyOf(markForComputers(close, state, [south], rolls)).drafts[0]?.marks[south]).toBe(mark);
      seen.add(mark);
    }
    const score = markWithReasons(close, state, south, diplomacyOf(state).drafts[0]!).score.score;
    expect(Math.abs(score)).toBeLessThanOrEqual(1);
    expect(seen.size).toBe(2);
    expect(computerMark(close, state, south, diplomacyOf(state).drafts[0]!)).toBe(
      computerMark(close, state, south, diplomacyOf(state).drafts[0]!)
    );
  });

  it("falls back to the plain stand-in where the scenario gives the computer players no treaty data", () => {
    const bare = withoutDiplomacy(spain);
    const plain = { ...bare, diplomacy: spain.diplomacy } as Scenario;
    const ai = omitKey(plain.ai, "diplomacy");
    const old = { ...plain, ai };
    const made = drafted(old, board(old), north, body([north, south], [transfer(north, south, 1)], 2));
    expect(computerMark(old, made, south, diplomacyOf(made).drafts[0]!)).toBe("signed");
    expect(computerNotices(old, made, [south])).toEqual([]);
    expect(computerNotices(bare, made, [south])).toEqual([]);
  });

  it("gives notice on an agreement with a side it distrusts, or that no longer pays it, once", () => {
    const pact = withPact(board(spain), [republic, north]);
    expect(scoredNotices(spain, pact, [north]).length + scoredNotices(spain, pact, [republic]).length).toBeGreaterThan(
      0
    );
    const wary = withTrust(withPact(board(spain), [north, south]), { "north>south": 10 });
    expect(computerNotices(spain, wary, [north])).toEqual([{ by: north, how: "notice", id: "p1" }]);
    const queued = {
      ...wary,
      diplomacy: { ...diplomacyOf(wary), intents: [{ by: north, how: "notice" as const, id: "p1" }] }
    };
    expect(computerNotices(spain, queued, [north])).toEqual([]);
    const marked = markForComputers(spain, wary, [north]);
    expect(diplomacyOf(marked).intents).toEqual([{ by: north, how: "notice", id: "p1" }]);
    // A friend it trusts, at peace: nothing to end.
    expect(computerNotices(spain, withPact(board(spain), [north, south]), [north])).toEqual([]);
    // Binding one-off treaties have nothing to end.
    const gift = {
      ...board(spain),
      diplomacy: {
        drafts: [],
        next: {},
        treaties: [
          {
            author: north,
            clauses: [transfer(north, south, 1)],
            endTurn: 9,
            id: "t",
            parties: [north, south],
            signedTurn: 0
          }
        ]
      }
    };
    expect(computerNotices(spain, gift, [north, south])).toEqual([]);
    expect(funds).toBe("funds");
  });
});
