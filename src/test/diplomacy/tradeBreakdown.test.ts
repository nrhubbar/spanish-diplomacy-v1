import { describe, expect, it } from "vitest";
import { tradeBreakdown, tradePercent } from "../../main/engine/diplomacy/income";
import { tradeLinkOf } from "../../main/engine/diplomacy/tradeLink";
import type { BuildingId, Clause, FactionId, GameState, Scenario } from "../../main/engine/types";
import { north, republic, south, start, withDiplomacy, world } from "./fixture";

const scenario = world();
const board = start(scenario);

function holding(state: GameState, clause: Clause, parties: readonly FactionId[], endTurn = 4): GameState {
  return withDiplomacy(state, {
    drafts: [],
    next: { [republic]: 10 },
    treaties: [
      { author: parties[0] as FactionId, clauses: [clause], endTurn, id: "republic-t9", parties, signedTurn: 1 }
    ]
  });
}

describe("tradeBreakdown", () => {
  it("lists each partner with the percent, basis, gain, turns left and what links them", () => {
    const state = holding(board, { a: republic, b: north, type: "trade-agreement" }, [republic, north]);
    const [entry, ...rest] = tradeBreakdown(scenario, state, republic);
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({
      basisOf: north,
      expiresInTurns: 4,
      partner: north,
      percent: 50,
      treatyId: "republic-t9"
    });
    expect(entry?.gain).toBe(Math.floor((entry?.basis ?? 0) / 2));
    expect(entry?.gain).toBeGreaterThan(0);
    expect(entry?.link).toBeDefined();
    expect(tradeBreakdown(scenario, state, north)[0]?.partner).toBe(republic);
    expect(tradeBreakdown(scenario, state, south)).toEqual([]);
  });

  it("says nothing for an unlinked pair, an ended treaty or a scenario without diplomacy", () => {
    const portless = {
      ...board,
      subTerritories: Object.fromEntries(
        Object.entries(board.subTerritories).map(([key, site]) => [key, { ...site, port: 0 }])
      )
    };
    const apart = holding(portless, { a: north, b: south, type: "trade-agreement" }, [north, south]);
    expect(tradeBreakdown(scenario, apart, north)).toEqual([]);
    const ended = holding(board, { a: republic, b: north, type: "trade-agreement" }, [republic, north], 1);
    expect(tradeBreakdown(scenario, ended, republic)).toEqual([]);
    const plain = { ...scenario, diplomacy: undefined } as unknown as Scenario;
    expect(tradeBreakdown(plain, ended, republic)).toEqual([]);
  });

  it("names a link under the any rule as absent, and a treaty with no end as having none", () => {
    const anyLink = {
      ...scenario,
      diplomacy: { ...scenario.diplomacy, trade: { ...scenario.diplomacy?.trade, link: "any" } }
    } as Scenario;
    expect(tradeLinkOf(anyLink, board, republic, north)).toBeUndefined();
    const state = holding(board, { a: republic, b: north, type: "trade-agreement" }, [republic, north], Infinity);
    const [entry] = tradeBreakdown(anyLink, state, republic);
    expect(entry).toBeDefined();
    expect(entry).not.toHaveProperty("expiresInTurns");
    expect(entry).not.toHaveProperty("link");
  });

  it("reports a port link when only ports join the sides", () => {
    const ports = Object.entries(board.subTerritories).filter(([, site]) => site.port > 0);
    const [mine, theirs] = [ports[0], ports[1]];
    if (mine === undefined || theirs === undefined) throw new Error("the fixture has fewer than two ports");
    const apart = {
      ...board,
      subTerritories: Object.fromEntries(
        Object.entries(board.subTerritories).map(([key, site]) => [
          key,
          { ...site, holder: key === mine[0] ? republic : key === theirs[0] ? north : south }
        ])
      )
    };
    expect(tradeLinkOf(scenario, apart, republic, north)).toEqual({ kind: "port", subTerritoryId: mine[0] });
    const none = {
      ...apart,
      subTerritories: { ...apart.subTerritories, [theirs[0]]: { ...theirs[1], holder: south } }
    };
    expect(tradeLinkOf(scenario, none, republic, north)).toBeNull();
  });
});

describe("trade through a commercial port", () => {
  const ports = Object.entries(board.subTerritories).filter(([, site]) => site.port > 0);
  const [mine, theirs] = [ports[0], ports[1]];
  if (mine === undefined || theirs === undefined) throw new Error("the fixture has fewer than two ports");
  const commercial = "counting-house" as BuildingId;
  const withCommercial = {
    ...scenario,
    diplomacy: {
      ...scenario.diplomacy,
      trade: { ...scenario.diplomacy?.trade, commercial: { buildingId: commercial, percent: 80 } }
    }
  } as Scenario;
  /** The two ports held by the partners; `apart`: every other district is the third side's, so only the sea links them. */
  const sites = (buildings: boolean, apart = true): GameState => ({
    ...board,
    subTerritories: Object.fromEntries(
      Object.entries(board.subTerritories).map(([key, site]) => [
        key,
        key === mine[0]
          ? { ...site, buildings: buildings ? [...site.buildings, commercial] : site.buildings, holder: republic }
          : key === theirs[0]
            ? { ...site, holder: north }
            : apart
              ? { ...site, holder: south }
              : site
      ])
    )
  });

  it("pays the earner the commercial percent of its partner's income, through its commercial port", () => {
    const state = holding(sites(true), { a: republic, b: north, type: "trade-agreement" }, [republic, north]);
    const [entry] = tradeBreakdown(withCommercial, state, republic);
    expect(entry).toMatchObject({ basisOf: north, link: { kind: "port", subTerritoryId: mine[0] }, percent: 80 });
    expect(entry?.gain).toBe(Math.floor(((entry?.basis ?? 0) * 80) / 100));
    expect(tradePercent(withCommercial, state, republic, north)).toBe(80);
    // The partner has no commercial port, so it earns the plain percent.
    expect(tradeBreakdown(withCommercial, state, north)[0]?.percent).toBe(50);
  });

  it("pays the plain percent over a border, even to a side with a commercial port", () => {
    const state = holding(sites(true, false), { a: republic, b: north, type: "trade-agreement" }, [republic, north]);
    const [entry] = tradeBreakdown(withCommercial, state, republic);
    expect(entry).toMatchObject({ link: { kind: "border" }, percent: 50 });
    expect(tradePercent(withCommercial, state, republic, north)).toBe(50);
  });

  it("pays the plain percent without the building, or when the partner holds no port", () => {
    const plain = holding(sites(false), { a: republic, b: north, type: "trade-agreement" }, [republic, north]);
    expect(tradeBreakdown(withCommercial, plain, republic)[0]?.percent).toBe(50);
    const portless = sites(true);
    const northless = {
      ...portless,
      subTerritories: Object.fromEntries(
        Object.entries(portless.subTerritories).map(([key, site]) => [
          key,
          site.holder === north ? { ...site, port: 0 } : site
        ])
      )
    };
    expect(tradePercent(withCommercial, northless, republic, north)).toBe(50);
    expect(tradePercent({ ...scenario, diplomacy: undefined } as unknown as Scenario, plain, republic, north)).toBe(0);
  });
});
