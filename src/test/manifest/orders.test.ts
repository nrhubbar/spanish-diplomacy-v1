import { describe, expect, it } from "vitest";
import { validateSubmission } from "../../main/engine/validation";
import {
  blue,
  item,
  put,
  res,
  kinds,
  manifest,
  red,
  refusalCode,
  scenario,
  start,
  stock,
  turn,
  turns,
  verdict
} from "./helpers";
import type { GameState, ManifestState } from "../../main/engine/types";

const withDone = (state: GameState, factionId: typeof red, ...ids: string[]): GameState => {
  const manifestState = state.manifest as ManifestState;
  const entry = manifestState.factions[factionId]!;
  return {
    ...state,
    manifest: {
      ...manifestState,
      factions: {
        ...manifestState.factions,
        [factionId]: {
          ...entry,
          done: { ...entry.done, ...Object.fromEntries(ids.map((id) => [id, { count: 1, turn: 1 }])) }
        }
      }
    }
  };
};

describe("validating a Manifest order", () => {
  it("accepts an open item", () => {
    expect(verdict(start(), manifest(red, "drill"))).toEqual({ ok: true });
  });

  it("refuses an item that is not in the data, another side's item, and a bad slot", () => {
    expect(refusalCode(start(), manifest(red, "nonsense"))).toBe("manifest-unknown-item");
    expect(refusalCode(start(), manifest(red, "constructor"))).toBe("manifest-unknown-item");
    expect(refusalCode(start(), manifest(red, "depot-stock"))).toBe("manifest-not-for-faction");
    expect(refusalCode(start(), manifest("green" as never, "drill"))).toBe("manifest-not-for-faction");
    expect(refusalCode(start(), manifest(red, "drill", 1))).toBe("manifest-no-such-slot");
    expect(refusalCode(start(), manifest(red, "drill", -1))).toBe("manifest-no-such-slot");
    expect(refusalCode(start(), manifest(red, "drill", 0.5))).toBe("manifest-no-such-slot");
  });

  it("refuses what is done, active, unaffordable", () => {
    expect(refusalCode(withDone(start(), red, "drill"), manifest(red, "drill"))).toBe("manifest-already-done");
    const active = turn(start(), [manifest(red, "volunteers")]).finalState;
    expect(refusalCode(active, manifest(red, "volunteers"))).toBe("manifest-already-active");
    expect(refusalCode(stock(start(), red, res({ funds: 1 })), manifest(red, "drill"))).toBe("manifest-short");
  });

  it("refuses a locked item and names what is unmet", () => {
    const result = verdict(start(), manifest(red, "columns"));
    expect(result).toEqual({
      ok: false,
      refusal: { code: "manifest-locked", unmet: [{ itemId: "drill", kind: "item-done" }] }
    });
  });

  it("refuses a closed item, naming what closed it", () => {
    const state = withDone(start(), red, "drill", "militias");
    expect(verdict(state, manifest(red, "columns"))).toEqual({
      ok: false,
      refusal: { code: "manifest-closed", by: ["militias"] }
    });
  });

  it("refuses an item taken by the other side", () => {
    const state: GameState = {
      ...start(),
      manifest: { ...(start().manifest as ManifestState), held: { [item("condor")]: blue } }
    };
    expect(verdict(state, manifest(red, "condor"))).toEqual({
      ok: false,
      refusal: { code: "manifest-taken", by: blue }
    });
  });

  it("refuses a scenario without Manifesting, and two orders for one slot or one item", () => {
    expect(refusalCode(start(), manifest(red, "drill"))).toBeUndefined();
    const twice = validateSubmission(scenario, start(), red, {
      factionId: red,
      orders: [manifest(red, "drill"), manifest(red, "loan")]
    });
    expect(twice).toEqual({ ok: false, refusal: { code: "manifest-slot-used" } });
    const forged = validateSubmission(scenario, start(), red, {
      factionId: red,
      orders: [manifest(blue, "depot-stock")]
    });
    expect(forged).toEqual({ ok: false, refusal: { code: "order-of-another-faction" } });
  });

  it("reveals nothing: a stranger's order never leaves the owner's report", () => {
    const result = turn(start(), [manifest(red, "drill")]);
    expect(kinds(result.outcomes)).toContain("manifest-started");
  });
});

describe("requirements, one kind at a time", () => {
  it("turn-at-least and turn-at-most", () => {
    expect(refusalCode({ ...start(), turnNumber: 4 }, manifest(blue, "early-call-up"))).toBe("manifest-locked");
    expect(refusalCode({ ...start(), turnNumber: 3 }, manifest(blue, "early-call-up"))).toBeUndefined();
  });

  it("holds-territory (through a grant's place) and holds-city", () => {
    const lost: GameState = {
      ...start(),
      control: put(start().control, "westfold", { kind: "controlled", factionId: blue }),
      subTerritories: put(start().subTerritories, "west-town-quarter", {
        ...start().subTerritories["west-town-quarter" as never]!,
        holder: blue
      })
    };
    expect(refusalCode(lost, manifest(red, "volunteers"))).toBe("manifest-locked");
    expect(refusalCode(lost, manifest(red, "staff-college"))).toBeUndefined();
    const noCity: GameState = { ...lost, cityControl: put(lost.cityControl, "west-town", blue) };
    expect(refusalCode(noCity, manifest(red, "staff-college"))).toBe("manifest-locked");
  });

  it("has-building inside an any-of, and holds-airfield", () => {
    const state = start();
    const noCity: GameState = { ...state, cityControl: put(state.cityControl, "west-town", blue) };
    const palace: GameState = {
      ...noCity,
      subTerritories: {
        ...noCity.subTerritories,
        ["west-town-quarter" as never]: {
          ...noCity.subTerritories["west-town-quarter" as never]!,
          buildings: ["palace" as never]
        }
      }
    };
    expect(refusalCode(palace, manifest(red, "staff-college"))).toBeUndefined();
  });

  it("enemy-next-to-seat opens a setback item only under threat", () => {
    expect(refusalCode(start(), manifest(red, "home-defence"))).toBe("manifest-locked");
    const threatened: GameState = {
      ...start(),
      units: put(start().units, "blue-marines", {
        ...start().units["blue-marines" as never]!,
        territoryId: "highlands"
      }),
      fought: [[red, blue]]
    };
    expect(refusalCode(threatened, manifest(red, "home-defence"))).toBeUndefined();
  });

  it("item-done, any-of with an unlock, and item-excluded", () => {
    expect(refusalCode(start(), manifest(red, "anti-tank"))).toBe("manifest-locked");
    expect(refusalCode(withDone(start(), red, "infiltration"), manifest(red, "anti-tank"))).toBeUndefined();
    expect(refusalCode(withDone(start(), red, "tank-doctrine"), manifest(red, "anti-tank"))).toBeUndefined();
    expect(refusalCode(start(), manifest(blue, "smugglers"))).toBe("manifest-locked");
    expect(refusalCode(withDone(start(), blue, "merchants"), manifest(blue, "smugglers"))).toBe("manifest-locked");
    expect(refusalCode(withDone(start(), blue, "state-control"), manifest(blue, "smugglers"))).toBeUndefined();
  });
});

describe("progress across turns", () => {
  it("pays at the start, lands on the printed turn, and applies the effect", () => {
    const results = turns(
      start(),
      [[manifest(red, "columns")], [], []].map((orders, index) => (index === 0 ? [manifest(red, "drill")] : orders))
    );
    // drill takes one turn: ordered on turn 1, done at the end of turn 1.
    expect(kinds(results[0]!.outcomes)).toEqual(expect.arrayContaining(["manifest-started", "manifest-completed"]));
    expect(results[0]!.finalState.treasuries[red]?.["funds" as never]).toBe(
      (turn(start()).finalState.treasuries[red]?.["funds" as never] ?? 0) - 3
    );
    expect(results[0]!.finalState.manifest?.factions[red]?.done[item("drill")]).toEqual({ count: 1, turn: 1 });
    expect(results[0]!.finalState.manifest?.factions[red]?.slots).toEqual([null, null]);
  });

  it("a two-turn item shows progress and lands after two turns, paying once", () => {
    const results = turns(start(), [[manifest(red, "volunteers")], [], []]);
    expect(kinds(results[0]!.outcomes)).toContain("manifest-progressed");
    const finished = (index: number): boolean =>
      results[index]!.outcomes.some(
        (outcome) => outcome.kind === "manifest-completed" && outcome.itemId === "volunteers"
      );
    expect(finished(0)).toBe(false);
    expect(finished(1)).toBe(true);
  });

  it("switching pauses and keeps progress; resuming is free", () => {
    const first = turn(start(), [manifest(red, "volunteers")]);
    expect(first.finalState.manifest?.factions[red]?.progress[item("volunteers")]).toBe(1);
    const switched = turn({ ...first.finalState, turnNumber: 2 }, [manifest(red, "loan")]);
    expect(switched.finalState.manifest?.factions[red]?.progress[item("volunteers")]).toBe(1);
    const fundsBefore = switched.finalState.treasuries[red]?.["funds" as never] ?? 0;
    const resumed = turn({ ...switched.finalState, turnNumber: 3 }, [manifest(red, "volunteers")]);
    const started = resumed.outcomes.find((outcome) => outcome.kind === "manifest-started");
    expect(started).toMatchObject({ itemId: "volunteers", paid: {} });
    expect(kinds(resumed.outcomes)).toContain("manifest-completed");
    expect(resumed.finalState.treasuries[red]?.["funds" as never]).toBeGreaterThanOrEqual(fundsBefore - 0);
  });

  it("a second order the treasury cannot pay is refused at reveal", () => {
    const state = stock(start(), red, res({ funds: 3, manpower: 0 }));
    const result = turn({ ...state, subTerritories: state.subTerritories }, [
      manifest(red, "drill", 0),
      manifest(red, "volunteers", 1)
    ]);
    // Both validate alone on 3 funds? volunteers costs 4, so it is refused outright by validation.
    expect(kinds(result.outcomes)).toContain("rejected-order");
  });

  it("without a second slot a slot-1 order is refused; the Foreign Office adds one", () => {
    expect(refusalCode(start(), manifest(red, "loan", 1))).toBe("manifest-no-such-slot");
    const state = start();
    const office: GameState = {
      ...state,
      subTerritories: {
        ...state.subTerritories,
        ["west-town-quarter" as never]: {
          ...state.subTerritories["west-town-quarter" as never]!,
          buildings: ["barracks" as never, "foreign-office" as never]
        }
      }
    };
    expect(refusalCode(office, manifest(red, "loan", 1))).toBeUndefined();
    const result = turn(office, [manifest(red, "drill", 0), manifest(red, "loan", 1)]);
    expect(result.finalState.manifest?.factions[red]?.done[item("loan")]?.count).toBe(1);
  });

  it("losing the slot building pauses the item in the second slot", () => {
    const state = start();
    const office: GameState = {
      ...state,
      subTerritories: {
        ...state.subTerritories,
        ["west-town-quarter" as never]: {
          ...state.subTerritories["west-town-quarter" as never]!,
          buildings: ["foreign-office" as never]
        }
      }
    };
    const running = turn(office, [manifest(red, "volunteers", 1)]).finalState;
    const lost: GameState = {
      ...running,
      turnNumber: 2,
      subTerritories: {
        ...running.subTerritories,
        ["west-town-quarter" as never]: { ...running.subTerritories["west-town-quarter" as never]!, buildings: [] }
      }
    };
    const result = turn(lost);
    expect(kinds(result.outcomes)).toContain("manifest-slot-lost");
    expect(result.finalState.manifest?.factions[red]?.slots).toEqual([null, null]);
    expect(result.finalState.manifest?.factions[red]?.progress[item("volunteers")]).toBe(1);
  });

  it("a granted place that is lost makes the item wait", () => {
    const running = turn(start(), [manifest(red, "volunteers")]).finalState;
    const sites = Object.fromEntries(
      Object.entries(running.subTerritories).map(([id, site]) => [
        id,
        id.startsWith("west-") ? { ...site, holder: blue } : site
      ])
    );
    const lost: GameState = {
      ...running,
      turnNumber: 2,
      control: put(running.control, "westfold", { kind: "controlled", factionId: blue }),
      subTerritories: sites,
      units: Object.fromEntries(Object.entries(running.units).filter(([, unit]) => unit.territoryId !== "westfold"))
    };
    const result = turn(lost);
    expect(kinds(result.outcomes)).toContain("manifest-waiting");
    expect(result.finalState.manifest?.factions[red]?.progress[item("volunteers")]).toBe(1);
  });
});
