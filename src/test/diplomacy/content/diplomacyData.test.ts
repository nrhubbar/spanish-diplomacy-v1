// The shipped `diplomacy` blocks of both scenarios: they load through the real loader, their limits sit inside
// the schema's maxima, their trust starts follow the history in project/specs/diplomacy-data.md, the worst-case
// saved size is bounded, and the computer players play turns with diplomacy on.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Ledger, trustOf } from "../../../main/engine/diplomacy/trust";
import type {
  Clause,
  DiplomacyRules,
  DiplomacyState,
  FactionId,
  GameState,
  ResourceId,
  Scenario,
  ScenarioId,
  TerritoryId,
  Treaty,
  TreatyDraft
} from "../../../main/engine/types";
import { withoutCitations } from "../../../main/scenarios/authoring";
import { scenarioSchema } from "../../../main/scenarios/schema/scenarioSchema";
import { playComputerGame } from "../../../sim/engine";
import { shippedRegistry } from "../../support/support";
import { body, diplomacyOf, drafted, outcomeKinds, signed, start, transfer, treasuryOf, turn } from "../fixture";

const ids = { europe: "third-coalition-1805", spain: "spanish-civil-war-1936" } as const;
const scenarioOf = (id: string): Scenario => shippedRegistry().require(id as ScenarioId).scenario;
const rulesOf = (id: string): DiplomacyRules => scenarioOf(id).diplomacy as DiplomacyRules;
const spain = rulesOf(ids.spain);
const europe = rulesOf(ids.europe);
const f = (id: string): FactionId => id as FactionId;

describe("both scenarios carry a diplomacy block", () => {
  it.each(Object.values(ids))(
    "%s loads with it through the loader, and in its shipped form without the notes",
    (id) => {
      expect(scenarioOf(id).diplomacy).toBeDefined();
      const raw = JSON.parse(readFileSync(`src/scenarios/${id}/scenario.json`, "utf8")) as {
        diplomacy: { note?: string };
      };
      expect(raw.diplomacy.note).toBeDefined();
      const shipped = scenarioSchema.parse(withoutCitations(raw));
      expect(shipped.diplomacy?.note).toBeUndefined();
      expect(shipped.diplomacy?.limits).toEqual(rulesOf(id).limits);
    }
  );

  it("allows all eleven clauses, each once, in both", () => {
    expect(spain.clauses).toHaveLength(11);
    expect(new Set(europe.clauses).size).toBe(11);
    expect(spain.clauses).toEqual(europe.clauses);
  });

  it("uses the proposal's gift cap and trade rule: two agreements a side in Spain, three in Europe, where Britain's goal needs three", () => {
    for (const rules of [spain, europe]) {
      expect(rules.giftCap).toEqual({ turnsOfIncome: 1 });
      expect(rules.trade).toMatchObject({ link: "border-or-port", resourceId: "funds" });
    }
    expect(spain.trade.maxPerFaction).toBe(2);
    expect(europe.trade.maxPerFaction).toBe(10);
    expect(spain.trade.percent).toBe(15);
    expect(europe.trade.percent).toBeGreaterThanOrEqual(15);
  });
});

describe("limits", () => {
  const maxima = {
    maxAttachedOrders: 16,
    maxClauses: 8,
    maxDraftBytes: 2000,
    maxDraftsNamingSide: 6,
    maxLifetime: 99,
    maxOpenDrafts: 3,
    maxPacts: 32,
    maxParties: 8,
    maxPassageTerritories: 6,
    maxTreatiesPerSide: 6,
    maxTreatyBytes: 6000
  };

  it.each([
    ["Spain", spain],
    ["Europe", europe]
  ] as const)("%s stays inside the schema's maxima", (_name, rules) => {
    for (const [key, max] of Object.entries(maxima))
      expect(rules.limits[key as keyof typeof rules.limits], key).toBeLessThanOrEqual(max);
    for (const value of Object.values(rules.limits)) expect(value).toBeGreaterThanOrEqual(1);
  });

  it("makes Spain no looser than Europe on any limit, and sizes its parties to three sides", () => {
    for (const key of Object.keys(spain.limits) as (keyof typeof spain.limits)[])
      expect(spain.limits[key], key).toBeLessThanOrEqual(europe.limits[key]);
    expect(spain.limits.maxParties).toBe(3);
    expect(europe.limits.maxParties).toBe(8);
    expect(spain.limits.maxTreatyBytes).toBeLessThan(europe.limits.maxTreatyBytes);
  });

  it("keeps a treaty's lifetime inside the 30-turn game, and amounts within the biggest treasury", () => {
    for (const id of Object.values(ids)) {
      const scenario = scenarioOf(id);
      const biggest = Math.max(
        ...scenario.factions.map((faction) => faction.startingStock?.["funds" as ResourceId] ?? 0)
      );
      expect(rulesOf(id).limits.maxLifetime).toBeLessThanOrEqual(15);
      expect(rulesOf(id).limits.maxAmount).toBeLessThanOrEqual(biggest);
    }
  });
});

describe("trust", () => {
  const pairs = (rules: DiplomacyRules): Map<string, number> =>
    new Map(rules.trust.start.map((entry) => [`${entry.from}>${entry.to}`, entry.value]));

  it.each([
    ["Spain", spain, ids.spain],
    ["Europe", europe, ids.europe]
  ] as const)("%s: starts are symmetric, listed once, in range, and between real sides", (_name, rules, id) => {
    const known = new Set(scenarioOf(id).factions.map((faction) => faction.id as string));
    const seen = pairs(rules);
    expect(seen.size).toBe(rules.trust.start.length);
    for (const entry of rules.trust.start) {
      expect(entry.from).not.toBe(entry.to);
      expect(known.has(entry.from) && known.has(entry.to)).toBe(true);
      expect(entry.value).toBeGreaterThanOrEqual(0);
      expect(entry.value).toBeLessThanOrEqual(rules.trust.kept.cap);
      expect(entry.value).not.toBe(rules.trust.base);
      expect(seen.get(`${entry.to}>${entry.from}`)).toBe(entry.value);
    }
    for (const [a, b] of rules.trust.rivals) {
      expect(known.has(a) && known.has(b)).toBe(true);
      expect(rules.trust.rivals.filter(([x, y]) => (x === a && y === b) || (x === b && y === a))).toHaveLength(1);
    }
  });

  it("starts Spain as the proposal says: the commands at 60, the Republic at 35 with both", () => {
    const state = start(scenarioOf(ids.spain));
    const trust = (a: string, b: string): number => trustOf(spain.trust, diplomacyOf(state), f(a), f(b));
    expect([trust("north", "south"), trust("south", "north")]).toEqual([60, 60]);
    for (const other of ["north", "south"])
      expect([trust("republic", other), trust(other, "republic")]).toEqual([35, 35]);
    expect(spain.trust.rivals).toEqual([
      ["republic", "north"],
      ["republic", "south"]
    ]);
  });

  it("starts Europe by the real alliances of 1805", () => {
    const trust = (a: string, b: string): number => trustOf(europe.trust, {}, f(a), f(b));
    const coalition = ["united-kingdom", "russia", "austria", "sweden", "naples"];
    const french = ["france", "spain", "bavaria", "swabian-electorates", "batavian-republic"];
    for (const [a, b] of coalition
      .flatMap((a, n) => coalition.slice(n + 1).map((b) => [a, b] as const))
      .filter(([a, b]) => trust(a, b) !== 50))
      expect(trust(a, b), `${a} ${b}`).toBeGreaterThan(50);
    for (const a of french.slice(1)) expect(trust("france", a)).toBeGreaterThan(50);
    for (const a of coalition) for (const b of french) expect(trust(a, b), `${a} ${b}`).toBeLessThan(50);
    expect(trust("united-kingdom", "france")).toBeLessThanOrEqual(europe.trust.wary);
    expect(trust("united-kingdom", "portugal")).toBeGreaterThan(70);
    expect(trust("serbia", "ottoman-empire")).toBeLessThanOrEqual(europe.trust.wary);
    const prussia = ["russia", "austria", "united-kingdom", "france"].map((other) => trust("prussia", other));
    for (const value of prussia) expect(Math.abs(value - 50)).toBeLessThanOrEqual(10);
  });

  it("uses the proposal's trust numbers in both", () => {
    for (const { trust } of [spain, europe]) {
      expect(trust).toMatchObject({
        base: 50,
        broke: { others: 15, victim: 40 },
        carriedOut: 10,
        drift: 1,
        kept: { amount: 2, cap: 90 },
        notice: 5,
        noticeTurns: 1,
        defenceTurns: 2,
        wary: 20
      });
      expect(trust.ultimatum).toBeGreaterThan(0);
    }
    expect(spain.trust.keepEntries).toBeLessThanOrEqual(europe.trust.keepEntries);
  });
});

describe("tradeable items", () => {
  it.each(Object.values(ids))(
    "%s has no hand-kept list: tradeable is the Manifest's own flag, on common items only",
    (id) => {
      const raw = JSON.parse(readFileSync(`src/scenarios/${id}/scenario.json`, "utf8")) as {
        diplomacy: Record<string, unknown>;
        manifest: { items: { kind: string; tradeable?: boolean }[] };
      };
      expect(raw.diplomacy).not.toHaveProperty("tradeableItems");
      const tradeable = raw.manifest.items.filter((item) => item.tradeable === true);
      expect(tradeable.length).toBeGreaterThan(0);
      for (const item of tradeable) expect(item.kind).toBe("common");
    }
  );
});

/** The worst case of what diplomacy saves with a game, built to every limit the block sets. */
function worstCase(rules: DiplomacyRules, sides: readonly FactionId[]): number {
  const { limits } = rules;
  const territory = (n: number): TerritoryId => `a-territory-with-a-long-name-${String(n)}` as TerritoryId;
  const clauseAt = (n: number, from: FactionId, to: FactionId): Clause => ({
    from,
    to,
    territoryIds: Array.from({ length: limits.maxPassageTerritories }, (_, k) => territory(n + k)),
    type: "passage"
  });
  const filled = (parties: readonly FactionId[], cap: number): Clause[] => {
    const clauses: Clause[] = [];
    while (
      clauses.length < limits.maxClauses &&
      JSON.stringify({
        clauses: [...clauses, clauseAt(clauses.length, parties[0] as FactionId, parties[1] as FactionId)],
        parties
      }).length <= cap
    )
      clauses.push(clauseAt(clauses.length, parties[0] as FactionId, parties[1] as FactionId));
    return clauses;
  };
  const treaties: Treaty[] = [];
  const reach = Math.min(Math.floor(limits.maxTreatiesPerSide / 2), sides.length - 1);
  sides.forEach((side, n) => {
    for (let step = 1; step <= reach; step += 1) {
      const other = sides[(n + step) % sides.length] as FactionId;
      const parties = [side, other];
      treaties.push({
        author: side,
        clauses: filled(parties, Math.floor(limits.maxTreatyBytes / (2 * reach))),
        endTurn: 99,
        id: `${side}-${String(step)}`,
        parties,
        signedTurn: 30
      });
    }
  });
  const drafts: TreatyDraft[] = sides.flatMap((author) =>
    Array.from({ length: limits.maxOpenDrafts }, (_, k): TreatyDraft => {
      const parties = sides.slice(0, limits.maxParties);
      return {
        author,
        clauses: filled(parties, Math.floor(limits.maxDraftBytes / limits.maxOpenDrafts) - 80),
        id: `${author}-${String(k)}`,
        lifetime: limits.maxLifetime,
        marks: Object.fromEntries(parties.map((party) => [party, "signed" as const])),
        parties,
        revision: 99
      };
    })
  );
  const pacts = sides.flatMap((side, n) =>
    Array.from({ length: Math.floor(limits.maxPacts / 2) }, (_, k) => {
      const other = sides[(n + k + 1) % sides.length] as FactionId;
      return {
        endTurn: 99,
        id: `pact-${side}-${String(k)}`,
        members: [side, other],
        notices: [{ by: side, turn: 30 }],
        owed: [{ by: side, due: 31, for: other, vs: side }],
        signedTurn: 30,
        treatyId: `${side}-${String(k)}`,
        type: "defensive" as const
      };
    })
  );
  const ledger = new Ledger(rules.trust, undefined);
  for (let turnNumber = 1; turnNumber <= 40; turnNumber += 1) {
    sides.forEach((truster, n) => {
      sides.forEach((trusted, m) => {
        if (truster !== trusted) ledger.add(truster, trusted, ((n + m + turnNumber) % 9) - 4);
      });
      const other = sides[(n + turnNumber) % sides.length] as FactionId;
      ledger.note({
        breach: "attacked",
        change: -40,
        from: other,
        kind: "broke",
        ref: `t${String(turnNumber)}.0`,
        to: truster,
        turn: turnNumber
      });
    });
  }
  const wars = sides.flatMap((a, n) => sides.slice(n + 1).map((b) => [a, b] as const));
  const intents = sides.flatMap((by) =>
    Array.from({ length: limits.maxTreatiesPerSide + limits.maxPacts }, (_, k) => ({
      by,
      how: "notice" as const,
      id: `${by}-${String(k)}`
    }))
  );
  const next = Object.fromEntries(sides.map((side) => [side, 999]));
  const state: DiplomacyState = {
    drafts,
    intents,
    next,
    pacts,
    treaties,
    trust: ledger.close() as NonNullable<ReturnType<Ledger["close"]>>,
    wars
  };
  return new TextEncoder().encode(JSON.stringify(state)).length;
}

describe("worst-case size of what diplomacy saves", () => {
  it("stays under 200 kB for 22 sides at Europe's limits", () => {
    const sides = scenarioOf(ids.europe).factions.map((faction) => faction.id);
    expect(sides).toHaveLength(22);
    const bytes = worstCase(europe, sides);
    expect(bytes).toBeGreaterThan(50_000);
    expect(bytes).toBeLessThan(200_000);
  });

  it("stays small for Spain's three sides", () => {
    const bytes = worstCase(
      spain,
      scenarioOf(ids.spain).factions.map((faction) => faction.id)
    );
    expect(bytes).toBeLessThan(25_000);
  });
});

describe("the rules work on the real boards", () => {
  it("lets France give Spain funds up to its gift cap, signs a pact, and refuses more", () => {
    const scenario = scenarioOf(ids.europe);
    const board = start(scenario);
    const france = f("france");
    const spainId = f("spain");
    const pact: Clause = { members: [france, spainId], type: "non-aggression" };
    const gift = transfer(france, spainId, 10);
    const result = turn(
      scenario,
      signed(scenario, board, france, body([france, spainId], [pact, gift], europe.limits.maxLifetime))
    );
    expect(outcomeKinds(result)).toContain("pact-formed");
    expect(treasuryOf(result.finalState, spainId)).toBeGreaterThan(treasuryOf(board, spainId) + 9);
    // Europe starts in four pacts; this treaty adds a fifth.
    expect(diplomacyOf(result.finalState).pacts).toHaveLength((diplomacyOf(board).pacts ?? []).length + 1);
    const tooLong = drafted(scenario, board, france, body([france, spainId], [pact], 1));
    expect(tooLong.id).toBeDefined();
    expect(() =>
      drafted(scenario, board, france, body([france, spainId], [pact], europe.limits.maxLifetime + 1))
    ).toThrow(/lifetime-out-of-range/);
    expect(() => drafted(scenario, board, france, body([france, spainId], [transfer(france, spainId, 46)]))).toThrow(
      /gift-cap/
    );
  });

  it("keeps Spain's three-faction block usable: a three-way pact, and the gift cap on the small command", () => {
    const scenario = scenarioOf(ids.spain);
    const board = start(scenario);
    const [republic, north, south] = [f("republic"), f("north"), f("south")];
    const result = turn(
      scenario,
      signed(
        scenario,
        board,
        north,
        body([north, south], [{ members: [north, south], type: "non-aggression" }], spain.limits.maxLifetime)
      )
    );
    expect(outcomeKinds(result)).toContain("pact-formed");
    expect(() => drafted(scenario, board, south, body([south, republic], [transfer(south, republic, 5)]))).toThrow(
      /gift-cap/
    );
  });
});

describe("computer players play with diplomacy on", () => {
  const play = (id: string, turns: number): GameState[] => {
    const seen: GameState[] = [];
    playComputerGame(scenarioOf(id), 7, turns, (played) => seen.push(played.result.finalState));
    return seen;
  };

  it("plays Spain for six turns", () => {
    expect(play(ids.spain, 6).length).toBeGreaterThan(0);
  });

  it("plays Europe for three turns", () => {
    expect(play(ids.europe, 3).length).toBeGreaterThan(0);
  });
});
