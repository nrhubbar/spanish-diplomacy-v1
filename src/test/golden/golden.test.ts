import { describe, expect, it } from "vitest";
import type { Resources, TurnOutcome } from "../../main/engine/types";
import { refusalText } from "../../main/presentation/words/refusals";
import golden from "./golden.json";
import treatyGolden from "./goldenTreaties.json";
import { loadDiplomacyWords } from "../../main/presentation/diplomacy/treatyWords";
import { goldenSeeds, recordGolden, recordTreatyGolden } from "./goldenGames";
import { playComputerGame } from "../../sim/engine";
import { shippedRegistry, spainId, withoutManifest } from "../support/support";
import { withoutDiplomacy } from "../ai/diplomacy/support";

describe("golden games with treaties", () => {
  // Spain with diplomacy on, computers only: what the treaties do to the games (the file is small on purpose).
  it("plays the same games, with the same treaties, pacts, breaks and report lines", async () => {
    await loadDiplomacyWords();
    expect(recordTreatyGolden()).toEqual(treatyGolden);
  }, 120_000);
});

describe("golden games", () => {
  it("plays the same games, with the same report lines and refusals", () => {
    // The golden games were recorded before treaties: with diplomacy off the computer players draw
    // the same numbers from the same streams, so they play them again move for move. (Spain
    // ships with diplomacy on; its treaties change those games, which the diplomacy tests cover.)
    const now = recordGolden((scenario, result) => refusalText(scenario, result.refusal), withoutDiplomacy);
    expect(now.distinctRefusals).toEqual(golden.distinctRefusals);
    expect(now.games).toEqual(golden.games);
  }, 120_000);

  // The golden games were regenerated when Spain gained its Manifest. Before any side has spent on
  // it the two games are the same, so the first turn shows what the Manifest changed and nothing else.
  it("differs on the first turn from a Spain without Manifest only by the Manifest's own outcomes and what they paid", () => {
    const shipped = withoutDiplomacy(shippedRegistry().require(spainId).scenario);
    const without = withoutManifest(shipped);
    const kindsOf = (outcomes: readonly TurnOutcome[]): readonly TurnOutcome[] =>
      outcomes.filter((outcome) => !outcome.kind.startsWith("manifest-"));
    let spent = 0;
    for (const seed of goldenSeeds) {
      const first = (
        at: typeof shipped
      ): { readonly outcomes: readonly TurnOutcome[]; readonly treasuries: Readonly<Record<string, Resources>> } => {
        let turn: { outcomes: readonly TurnOutcome[]; treasuries: Readonly<Record<string, Resources>> } | undefined;
        playComputerGame(at, seed, 1, ({ result }) => {
          turn = { outcomes: result.outcomes, treasuries: result.finalState.treasuries };
        });
        if (turn === undefined) throw new Error("no turn");
        return turn;
      };
      const [withManifest, bare] = [first(shipped), first(without)];
      expect(kindsOf(withManifest.outcomes)).toEqual(kindsOf(bare.outcomes));
      for (const side of shipped.factions) {
        const paid = withManifest.outcomes.flatMap((outcome) =>
          outcome.kind === "manifest-started" && outcome.factionId === side.id ? [outcome.paid] : []
        );
        for (const resource of shipped.resources) {
          const price = paid.reduce((total, amount) => total + (amount[resource.id] ?? 0), 0);
          spent += price;
          expect(
            (bare.treasuries[side.id]?.[resource.id] ?? 0) - (withManifest.treasuries[side.id]?.[resource.id] ?? 0)
          ).toBeCloseTo(price, 6);
        }
      }
    }
    expect(spent).toBeGreaterThan(0);
  }, 120_000);
});
