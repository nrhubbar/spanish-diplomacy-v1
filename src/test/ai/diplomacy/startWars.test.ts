// Note 7: Spain starts with every pair of sides at war. A computer player still drafts: to a side at
// war it offers peace (a new non-aggression pact naming both), and nothing else.
import { describe, expect, it } from "vitest";
import { draftForComputers, offerable } from "../../../main/ai/diplomacy/draft";
import { atWar } from "../../../main/engine/diplomacy/trust";
import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import { seededRandom } from "../../../main/engine/random";
import type { DraftBody, FactionId, GameState } from "../../../main/engine/types";
import { initialGameState } from "../../../main/engine/resolution";
import { body, f, spainScenario, viewOf } from "./support";

const makesPeace = (body: DraftBody, a: FactionId, b: FactionId): boolean => body.clauses.some((clause) => clause.type === "non-aggression" && clause.pactId === undefined && clause.members.includes(a) && clause.members.includes(b));

describe("drafting when the game starts at war", () => {
  const spain = spainScenario();
  const start = initialGameState(spain);
  const computers = spain.factions.map((faction) => faction.id);
  const draftOn = (state: GameState, seed: number) => draftForComputers({ computers, history: {}, orders: {}, random: (index) => seededRandom(index + seed), scenario: spain, state });

  it("still drafts on turn 1, and each draft between sides at war makes peace between them", () => {
    let drafted = 0;
    for (const seed of [11, 1001, 1234]) {
      const result = draftOn(start, seed);
      for (const command of result.commands) {
        if (command.kind !== "draft-treaty") continue;
        drafted += 1;
        const others = command.body.parties.filter((party) => party !== command.factionId);
        for (const other of others) if (atWar(diplomacyOf(start), command.factionId, other)) expect(makesPeace(command.body, command.factionId, other)).toBe(true);
      }
    }
    expect(drafted).toBeGreaterThan(0);
  });

  it("offers the insurgent commands peace with each other", () => {
    const bodies = [11, 1001, 1234].flatMap((seed) => draftOn(start, seed).commands.flatMap((command) => (command.kind === "draft-treaty" ? [command.body] : [])));
    expect(bodies.some((body) => makesPeace(body, f("north"), f("south")))).toBe(true);
  });

  it("offers a side at war nothing but peace, and a side at peace anything", () => {
    const [north, south] = [f("north"), f("south")];
    const view = viewOf(spain, start, north);
    const calm = viewOf(spain, { ...start, diplomacy: { ...diplomacyOf(start), wars: [] } }, north);
    const deal = body([north, south], [{ a: north, b: south, type: "trade-agreement" }]);
    const peace = body([north, south], [{ members: [north, south], type: "non-aggression" }]);
    const join = body([north, south], [{ members: [north, south], pactId: "some-pact", type: "non-aggression" }]);
    const others = body([north, south], [{ members: [north, f("republic")], type: "non-aggression" }]);
    expect(offerable(view, north, south, deal)).toBe(false);
    expect(offerable(view, north, south, peace)).toBe(true);
    expect(offerable(view, north, south, join)).toBe(false);
    expect(offerable(view, north, south, others)).toBe(false);
    expect(offerable(calm, north, south, deal)).toBe(true);
  });
});
