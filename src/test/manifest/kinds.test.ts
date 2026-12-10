import { describe, expect, it } from "vitest";
import { entropyRolls } from "../../main/engine/rolls";
import { resolveTurn } from "../../main/engine/resolution";
import type { FactionId, GameState, ManifestState } from "../../main/engine/types";
import { itemRollModifiers } from "../../main/engine/manifest/effects";
import { blue, item, kinds, manifest, red, refusalCode, scenario, start, submissions, turn, turns } from "./helpers";

const setEntry = (state: GameState, factionId: FactionId, change: object): GameState => {
  const base = state.manifest as ManifestState;
  return {
    ...state,
    manifest: { ...base, factions: { ...base.factions, [factionId]: { ...base.factions[factionId]!, ...change } } }
  };
};

describe("contested items", () => {
  const both = [manifest(red, "condor"), manifest(blue, "condor")];

  it("a tie goes to a seeded roll shown in the report; the loser is paid back; the same entropy gives the same winner", () => {
    const winners = new Set<string>();
    for (let byte = 0; byte < 12; byte += 1) {
      const results = turns(start(), [both, []], byte);
      const tie = results[1]!.outcomes.find((outcome) => outcome.kind === "manifest-tie");
      expect(tie).toBeDefined();
      if (tie?.kind !== "manifest-tie") continue;
      winners.add(tie.winnerFactionId);
      expect(tie.rolls.map((roll) => roll.factionId).sort()).toEqual(["blue", "red"].sort());
      const loser = tie.winnerFactionId === red ? blue : red;
      expect(
        results[1]!.outcomes.some((outcome) => outcome.kind === "manifest-lost" && outcome.factionId === loser)
      ).toBe(true);
      expect(results[1]!.finalState.manifest?.held[item("condor")]).toBe(tie.winnerFactionId);
      expect(results[1]!.finalState.manifest?.factions[loser]?.done[item("condor")]).toBeUndefined();
      expect(results[1]!.finalState.manifest?.factions[loser]?.slots).toEqual([null, null]);
      expect(turns(start(), [both, []], byte)[1]!.outcomes).toEqual(results[1]!.outcomes);
    }
    expect([...winners].sort()).toEqual(["blue", "red"]);
  });

  it("the first to finish holds it and the other side's progress is refunded; later orders are refused as taken", () => {
    const early = setEntry(
      setEntry(start(), red, { progress: { condor: 1 }, slots: [item("condor"), null] }),
      blue,
      {}
    );
    const lateBlue = setEntry(early, blue, { progress: { condor: 0 }, slots: [item("condor"), null] });
    const result = turn(lateBlue);
    expect(result.finalState.manifest?.held[item("condor")]).toBe(red);
    expect(kinds(result.outcomes)).toContain("manifest-lost");
    expect(refusalCode(result.finalState, manifest(blue, "condor"))).toBe("manifest-taken");
  });
});

describe("repeatable, bypass, closing", () => {
  it("a bypassed item counts as done and gives nothing: the treasury is the same as in a game without Manifesting", () => {
    const first = turn(start());
    expect(first.finalState.manifest?.factions[blue]?.done[item("depot-works")]).toMatchObject({ bypassed: true });
    expect(first.outcomes.some((outcome) => outcome.kind === "manifest-completed" && outcome.bypassed === true)).toBe(
      true
    );
    expect(first.outcomes.some((outcome) => outcome.kind === "manifest-granted")).toBe(false);
    const plain = { ...scenario, manifest: undefined } as unknown as typeof scenario;
    const without = resolveTurn(
      plain,
      { ...start(), manifest: undefined } as unknown as GameState,
      submissions([]),
      entropyRolls(new Uint8Array(32).fill(7))
    );
    expect(first.finalState.treasuries[blue]).toEqual(without.finalState.treasuries[blue]);
  });

  it("a bypassed item stands for nothing: its standing effects are left off", () => {
    const rich = {
      ...scenario,
      manifest: {
        ...scenario.manifest!,
        items: scenario.manifest!.items.map((entry) =>
          entry.id === "depot-works"
            ? { ...entry, effects: [{ kind: "roll-modifier" as const, role: "attack" as const, roll: 3 }] }
            : entry
        )
      }
    };
    const bypassed = setEntry(start(), blue, {
      done: { [item("depot-works")]: { bypassed: true, count: 1, turn: 1 } }
    });
    const finished = setEntry(start(), blue, { done: { [item("depot-works")]: { count: 1, turn: 1 } } });
    expect(itemRollModifiers(rich, bypassed, blue, "attack", undefined, [])).toEqual([]);
    expect(itemRollModifiers(rich, finished, blue, "attack", undefined, [])).toMatchObject([
      { itemId: "depot-works", roll: 3 }
    ]);
  });

  it("finishing an item closes the one it excludes and pays back what was spent on it", () => {
    const running = setEntry(
      setEntry(start(), red, {
        done: { [item("drill")]: { count: 1, turn: 1 } },
        progress: { columns: 1, militias: 1 },
        slots: [item("militias"), null]
      }),
      blue,
      {}
    );
    const result = turn(running);
    expect(result.finalState.manifest?.factions[red]?.done[item("militias")]).toBeDefined();
    expect(result.finalState.manifest?.factions[red]?.progress[item("columns")]).toBeUndefined();
    expect(result.outcomes.find((outcome) => outcome.kind === "manifest-closed")).toMatchObject({
      itemId: "columns",
      by: ["militias"],
      refund: { manpower: 2 }
    });
    expect(refusalCode(result.finalState, manifest(red, "columns"))).toBe("manifest-closed");
  });

  it("common items are each side's own; trading them is the treaty card's", () => {
    const both = turns(start(), [[manifest(red, "radios"), manifest(blue, "radios")]]);
    expect(both[0]!.finalState.manifest?.factions[red]?.done[item("radios")]).toBeDefined();
    expect(both[0]!.finalState.manifest?.factions[blue]?.done[item("radios")]).toBeDefined();
    expect(both[0]!.finalState.manifest?.held).toEqual({});
  });
});

describe("scenarios without a manifest", () => {
  it("a turn of a game with no manifest block has no manifest in its state or report", () => {
    const plain = { ...scenario, manifest: undefined } as unknown as typeof scenario;
    const result = resolveTurn(
      plain,
      { ...start(), manifest: undefined } as unknown as GameState,
      submissions([]),
      entropyRolls(new Uint8Array(32))
    );
    expect(result.finalState.manifest).toBeUndefined();
    expect(kinds(result.outcomes).filter((kind) => kind.startsWith("manifest"))).toEqual([]);
  });

  it("a Manifest order there is not available", () => {
    const plain = { ...scenario, manifest: undefined } as unknown as typeof scenario;
    const result = resolveTurn(
      plain,
      { ...start(), manifest: undefined } as unknown as GameState,
      submissions([manifest(red, "drill")]),
      entropyRolls(new Uint8Array(32))
    );
    expect(result.outcomes.find((outcome) => outcome.kind === "rejected-order")).toMatchObject({
      refusal: { code: "order-unavailable" }
    });
    expect(result.finalState.manifest).toBeUndefined();
  });
});
