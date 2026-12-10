import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { actsFromOrders, judge, wouldBreach } from "../../main/engine/diplomacy/breach";
import { amendDraft, createDraft } from "../../main/engine/diplomacy/drafts";
import { opaque } from "../../main/engine/diplomacy/state";
import { diplomacyView } from "../../main/engine/diplomacy/view";
import { Ledger } from "../../main/engine/diplomacy/trust";
import { outcomesFor, viewFor } from "../../main/engine/visibility";
import type {
  AirMissionOrder,
  Clause,
  DiplomacyState,
  FactionId,
  GameState,
  Intent,
  Order,
  PactRecord,
  Treaty,
  TurnResolutionResult
} from "../../main/engine/types";
import { applyCommand, createGame, drawEntropy, replayTurn } from "../../main/game/service";
import type { GameId, PlayerId, Seat } from "../../main/game/types";
import { seededEntropy } from "../../sim/entropy";
import { territory, unit } from "../support/support";
import {
  airWorld,
  attacksOn,
  body,
  brokenIn,
  diplomacyOf,
  drafted,
  inForce,
  marked,
  movesInto,
  north,
  outcomeKinds,
  pactOf,
  republic,
  rules,
  signed,
  south,
  start,
  submit,
  treatyOf,
  trustNow,
  turn,
  withDiplomacy,
  world
} from "./fixture";

const scenario = world();
const board = start(scenario);
const place = territory("castilla-y-leon");
const march: Order = {
  factionId: republic,
  from: territory("madrid"),
  kind: "move",
  to: place,
  unitId: "rep-wad-ras-1" as never
};
const demand: Clause = { from: north, territoryIds: [place], to: republic, type: "passage" };
const ultimatum = (
  orders: readonly Order[] = [march],
  clauses: readonly Clause[] = [demand],
  parties: readonly FactionId[] = [republic, north]
) => body(parties, clauses, 2, { ultimatum: { orders, threat: place } });
const sent = (orders: readonly Order[] = [march]) => drafted(scenario, board, republic, ultimatum(orders));
const withIntents = (state: GameState, intents: readonly Intent[]): GameState =>
  withDiplomacy(state, { ...diplomacyOf(state), intents });
const staged = (): GameState => ({
  ...board,
  units: {
    ...board.units,
    ["south-granada-6" as never]: {
      ...board.units["south-granada-6" as never],
      territoryId: territory("castilla-la-mancha")
    }
  }
});

describe("1: an ultimatum is no free way out of a pact", () => {
  it("judges the attached attack on the pact as it stood, and charges the breach with the departure", () => {
    const { id, state } = sent([{ ...march, to: place }]);
    const pact = pactOf("p1", [republic, north, south]);
    const result = turn(
      scenario,
      marked({ ...state, diplomacy: { ...diplomacyOf(state), pacts: [pact] } }, id, { [north]: "refused" })
    );
    expect(
      brokenIn(result)
        .map((breach) => breach.kind)
        .sort()
    ).toEqual(["attacked", "left-without-notice"]);
    expect(trustNow(result.finalState, north, republic)).toBeLessThanOrEqual(1);
  });

  it("lets a six-member coalition stand when one member is the target: only the sender leaves", () => {
    const six = ["a", "b", "c", "d"].map((id) => id as FactionId);
    const pact = pactOf("p1", [republic, north, south, ...six]);
    const { id, state } = sent([]);
    const result = turn(
      scenario,
      marked({ ...state, diplomacy: { ...diplomacyOf(state), pacts: [pact] } }, id, { [north]: "refused" })
    );
    expect(diplomacyOf(result.finalState).pacts?.[0]?.members).toEqual([north, south, ...six]);
  });
});

describe("2: no draft names a side that has ended its turn", () => {
  it("refuses a plain draft and an ultimatum", () => {
    const committed = new Set([north]);
    expect(
      createDraft(scenario, board, republic, body([republic, north], [demand]), new Set(), committed)
    ).toMatchObject({ ok: false, refusal: { code: "party-committed" } });
    expect(createDraft(scenario, board, republic, ultimatum(), new Set(), committed)).toMatchObject({
      ok: false,
      refusal: { code: "party-committed" }
    });
    expect(createDraft(scenario, board, republic, ultimatum([]), new Set(), new Set([republic])).ok).toBe(true);
  });
});

describe("3 and 4: what an ultimatum's target can tell", () => {
  const reads = (state: GameState): string => JSON.stringify(viewFor(scenario, state, north));
  const bluff = sent([]);
  const armed = sent();

  it("keeps the revision and every mark when only the hidden orders change", () => {
    const answered = marked(armed.state, armed.id, { [north]: "signed" });
    const changed = amendDraft(scenario, answered, republic, armed.id, ultimatum([]), new Set(), 1);
    expect(changed.ok).toBe(true);
    if (!changed.ok) return;
    expect(diplomacyOf(changed.state).drafts[0]).toMatchObject({
      marks: { [republic]: "signed", [north]: "signed" },
      revision: 1,
      ultimatum: { orders: [] }
    });
    expect(reads(changed.state)).toBe(reads(answered));
    const terms = amendDraft(
      scenario,
      answered,
      republic,
      armed.id,
      body([republic, north], [demand], 3, { ultimatum: { orders: [march], threat: place } }),
      new Set(),
      1
    );
    expect(terms.ok && diplomacyOf(terms.state).drafts[0]?.revision).toBe(2);
  });

  it("shows a target the same view with and without orders, across an amend of the orders", () => {
    expect(reads(armed.state)).toBe(reads(bluff.state));
    const amended = amendDraft(
      scenario,
      armed.state,
      republic,
      armed.id,
      ultimatum([{ ...march, to: territory("castilla-la-mancha") }]),
      new Set(),
      1
    );
    expect(amended.ok && reads(amended.state)).toBe(reads(bluff.state));
  });

  it("gives a target the same report and the same board after signing, with and without orders", () => {
    const [a, b] = [armed, bluff].map(({ id, state }) => turn(scenario, marked(state, id, { [north]: "signed" })));
    const seen = (result: TurnResolutionResult): string =>
      JSON.stringify([
        outcomesFor(scenario, result.finalState, result.outcomes, north),
        viewFor(scenario, result.finalState, north)
      ]);
    expect(seen(a as TurnResolutionResult)).toBe(seen(b as TurnResolutionResult));
    expect(outcomeKinds(a as TurnResolutionResult)).toContain("ultimatum-orders");
  });

  it("tells only the author what became of the orders; the others' line carries no count", () => {
    const result = turn(scenario, marked(armed.state, armed.id, { [north]: "refused" }));
    const kinds = (viewer: FactionId) =>
      outcomesFor(scenario, result.finalState, result.outcomes, viewer).map((outcome) => outcome.kind);
    expect(kinds(republic)).toContain("ultimatum-orders");
    expect(kinds(north)).not.toContain("ultimatum-orders");
    expect(kinds(south)).not.toContain("ultimatum-orders");
    expect(JSON.stringify(result.outcomes.find((outcome) => outcome.kind === "ultimatum-answered"))).not.toContain(
      "orders"
    );
  });
});

describe("5: ids are salted with a secret no view carries", () => {
  it("draws a salt, keeps it private, and makes ids that hashing guesses cannot reach", () => {
    const result = turn(
      scenario,
      signed(
        scenario,
        board,
        republic,
        body([republic, north], [{ members: [republic, north], secret: true, type: "non-aggression" }])
      )
    );
    const dip = diplomacyOf(result.finalState);
    expect(dip.salt).toMatch(/^[0-9a-f]{32}$/u);
    const everything = [undefined, republic, north, south].flatMap((viewer) => [
      JSON.stringify(viewFor(scenario, result.finalState, viewer)),
      JSON.stringify(outcomesFor(scenario, result.finalState, result.outcomes, viewer))
    ]);
    for (const text of everything) expect(text).not.toContain(dip.salt as string);
    const again = (seed: number) =>
      diplomacyOf(
        turn(
          scenario,
          signed(
            scenario,
            board,
            republic,
            body([republic, north], [{ members: [republic, north], secret: true, type: "non-aggression" }])
          ),
          [],
          seed
        ).finalState
      ).salt;
    expect(again(1)).toBe(dip.salt);
    expect(again(7)).not.toBe(dip.salt);
    // The same treaty, two games with different salts: different ids; the same salt: the same id.
    const idWith = (seed: number) =>
      diplomacyOf(
        turn(
          scenario,
          signed(
            scenario,
            board,
            republic,
            body([republic, north], [{ members: [republic, north], type: "non-aggression" }])
          ),
          [],
          seed
        ).finalState
      ).pacts?.[0]?.id;
    expect(idWith(1)).toBe(idWith(1));
    expect(idWith(1)).not.toBe(idWith(7));
    expect(opaque("a", "republic-t1.0")).not.toBe(opaque("b", "republic-t1.0"));
    expect(opaque("a", "republic-t1.0")).toBe(opaque("a", "republic-t1.0"));
    expect(opaque(undefined, "republic-t1.0")).not.toBe(opaque("", "x"));
  });
});

describe("6: a joiner is bound from the next turn, and the warning agrees", () => {
  const order: Order = {
    factionId: north,
    from: place,
    kind: "move",
    to: territory("madrid"),
    unitId: "north-san-marcial-22" as never
  };
  it("is not bound at the reveal that admits it, and is the turn after", () => {
    const planning = inForce(scenario, { pacts: [pactOf("p1", [south, republic])] });
    const joined = signed(
      scenario,
      planning,
      republic,
      body([north, south, republic], [{ members: [north, south, republic], pactId: "p1", type: "non-aggression" }])
    );
    const same = turn(scenario, joined, [submit(north, [order])]);
    expect(wouldBreach(joined, scenario, north, [order])).toEqual([]);
    expect(brokenIn(same).filter((breach) => breach.breaker === north)).toEqual([]);
    expect(diplomacyOf(same.finalState).pacts?.[0]?.members).toContain(north);
    const later = {
      ...same.finalState,
      turnNumber: 2,
      units: board.units,
      control: board.control,
      cityControl: board.cityControl,
      subTerritories: board.subTerritories
    };
    const warned = wouldBreach(later, scenario, north, [order]);
    expect(warned).toMatchObject([{ breaker: north, against: [republic], kind: "attacked" }]);
    expect(brokenIn(turn(scenario, later, [submit(north, [order])]))).toEqual(warned);
  });
});

describe("7: raids in an ultimatum's attached orders are judged", () => {
  it("a refused ultimatum's raid on a pact member is a breach, as the warning for those orders says", () => {
    const scene = airWorld();
    const raid: AirMissionOrder = {
      factionId: republic,
      kind: "air-mission",
      mission: { kind: "raid", subTerritoryId: "burgos" as never },
      unitId: unit("rep-breguet-bombers")
    };
    const planning = inForce(scene, { pacts: [pactOf("p1", [republic, north])] });
    const { id, state } = drafted(
      scene,
      planning,
      republic,
      body([republic, north], [demand], 2, { ultimatum: { orders: [raid] } })
    );
    const result = turn(scene, marked(state, id, { [north]: "refused" }));
    expect(brokenIn(result).map((breach) => breach.kind)).toContain("raided");
    expect(wouldBreach(planning, scene, republic, [raid]).map((breach) => breach.kind)).toEqual(["raided"]);
    expect(brokenIn(turn(scene, marked(state, id, { [north]: "signed" })))).toEqual([]);
  });
});

describe("8: the whole of diplomacy fits the store at the schema's maxima", () => {
  const schema = JSON.parse(readFileSync("src/scenarios/scenario.schema.json", "utf8")) as {
    readonly $defs?: unknown;
    readonly properties: {
      readonly diplomacy: {
        readonly properties: {
          readonly limits: { readonly properties: Record<string, { readonly maximum: number }> };
          readonly trust: { readonly properties: Record<string, { readonly maximum?: number }> };
        };
      };
    };
  };
  const limits = schema.properties.diplomacy.properties.limits.properties;
  const max = (name: string): number => (limits[name] as { maximum: number }).maximum;

  it("builds treaties, pacts with debts, the ledger, wars and intents for 22 sides, and stays under 200 kB", () => {
    const sides = Array.from({ length: 22 }, (_, index) => `side-${String(index)}` as FactionId);
    const clause = (index: number): Clause => ({
      amount: 99,
      from: sides[index % 22] as FactionId,
      resourceId: "funds" as never,
      secret: true,
      to: sides[(index + 1) % 22] as FactionId,
      type: "transfer"
    });
    const parties = (index: number): readonly FactionId[] =>
      Array.from({ length: Math.min(max("maxParties"), 2) }, (_, step) => sides[(index + step) % 22] as FactionId);
    const treatyCount = Math.floor((22 * max("maxTreatiesPerSide")) / 2);
    const treaties: Treaty[] = Array.from({ length: treatyCount }, (_, index) => ({
      author: sides[index % 22] as FactionId,
      clauses: Array.from({ length: max("maxClauses") }, (_, place) => clause(index + place)),
      endTurn: 40,
      held: [0, 1],
      id: `${sides[index % 22]}-t${String(index)}`,
      notice: { by: sides[index % 22] as FactionId, turn: 39 },
      parties: parties(index),
      signedTurn: 30
    }));
    const pactCount = Math.floor((22 * max("maxPacts")) / 2);
    const debts = (index: number) =>
      Array.from({ length: 4 }, (_, step) => ({
        by: sides[(index + step) % 22] as FactionId,
        due: 40,
        for: sides[(index + step + 1) % 22] as FactionId,
        vs: sides[(index + step + 2) % 22] as FactionId
      }));
    const pacts: PactRecord[] = Array.from({ length: pactCount }, (_, index) => ({
      endTurn: 40,
      id: `r${String(index).padStart(12, "0")}`,
      members: parties(index),
      notices: parties(index).map((by) => ({ by, turn: 39 })),
      owed: debts(index),
      secret: true,
      signedTurn: 30,
      treatyId: `${sides[index % 22]}-t${String(index)}`,
      type: "defensive"
    }));
    const ledger = new Ledger(
      {
        ...rules.trust,
        keepEntries: schema.properties.diplomacy.properties.trust.properties["keepEntries"]?.maximum ?? 100
      },
      undefined
    );
    for (const truster of sides) for (const trusted of sides) if (truster !== trusted) ledger.add(truster, trusted, 7);
    for (let index = 0; index < 200; index += 1)
      ledger.note({
        breach: "defence-missed",
        change: -40,
        from: sides[index % 22] as FactionId,
        kind: "broke",
        ref: `r${String(index).padStart(12, "0")}`,
        secret: true,
        to: sides[(index + 1) % 22] as FactionId,
        turn: 40
      });
    const wars = sides.flatMap((a, index) => sides.slice(index + 1).map((b) => [a, b] as const));
    const intents: Intent[] = sides.flatMap((by) =>
      Array.from({ length: max("maxPacts") + max("maxTreatiesPerSide") }, (_, index) => ({
        by,
        how: "now" as const,
        id: `${by}-t${String(index)}-xxxx`
      }))
    );
    // One author's open drafts may take `maxDraftBytes` together, attached orders included: fill each author's share.
    const drafts = sides.flatMap((author, index) => {
      const made: object[] = [];
      let bytes = 0;
      for (let place = 0; place < max("maxOpenDrafts"); place += 1) {
        const draft = {
          author,
          clauses: Array.from({ length: max("maxClauses") }, (_, at) => clause(index + at)),
          id: `${author}-${String(place)}`,
          lifetime: 9,
          marks: { [author]: "signed" as const },
          parties: parties(index),
          revision: 9,
          ultimatum: {
            orders: Array.from({ length: max("maxAttachedOrders") }, (_, at) => ({
              factionId: author,
              from: "madrid",
              kind: "move" as const,
              to: "madrid",
              unitId: `unit-${String(at)}`
            }))
          }
        };
        bytes += JSON.stringify(draft).length;
        if (bytes > max("maxDraftBytes")) break;
        made.push(draft);
      }
      return made;
    });
    const state: DiplomacyState = {
      drafts: drafts as never,
      intents,
      next: Object.fromEntries(sides.map((id) => [id, 99])),
      pacts,
      salt: "0".repeat(32),
      treaties,
      trust: ledger.close() as NonNullable<DiplomacyState["trust"]>,
      wars
    };
    const bytes = new TextEncoder().encode(JSON.stringify(state)).length;
    expect(bytes).toBeLessThan(200_000);
    console.info(`diplomacy state at the schema maxima, 22 sides: ${String(bytes)} bytes`);
  });

  it("holds the numbers the card's data must respect", () => {
    expect(max("maxPacts")).toBeLessThanOrEqual(4);
    expect(max("maxTreatiesPerSide")).toBeLessThanOrEqual(6);
    expect(max("maxAttachedOrders")).toBeLessThanOrEqual(16);
  });
});

describe("9: pact limits count the draft, and trust cannot be farmed", () => {
  const withPacts = (count: number) =>
    inForce(scenario, {
      pacts: Array.from({ length: count }, (_, index) => pactOf(`p${String(index)}`, [republic, south]))
    });
  const nonAggression = (members: readonly FactionId[]): Clause => ({ members, type: "non-aggression" });

  it("refuses a draft whose own pact clauses pass the limit, and one that asks for the same pact twice", () => {
    const two = withPacts(2);
    const one = nonAggression([republic, north]);
    const other = { ...nonAggression([republic, north]), pact: "coalition" } as Clause;
    const code = (clauses: readonly Clause[]) => {
      const result = createDraft(scenario, two, republic, body([republic, north], clauses));
      return result.ok ? "accepted" : result.refusal.code;
    };
    expect(code([one])).toBe("accepted");
    expect(code([one, other])).toBe("duplicate-clause");
    expect(code([one, { members: [north, republic], secret: true, type: "non-aggression" }])).toBe("duplicate-clause");
    expect(code([one, nonAggression([republic, south])])).toBe("too-many-pacts");
    expect(code([one, one])).toBe("duplicate-clause");
    expect(code([{ attackers: [republic, north], territoryId: place, turn: 2, type: "joint-attack" }, one])).toBe(
      "too-many-pacts"
    );
  });

  it("pays the kept reward once a pair a turn, however many promises it keeps", () => {
    const many = inForce(scenario, {
      pacts: [
        pactOf("p1", [republic, north]),
        pactOf("p2", [republic, north], { type: "coalition" }),
        pactOf("p3", [north, republic])
      ]
    });
    const once = inForce(scenario, { pacts: [pactOf("p1", [republic, north])] });
    expect(trustNow(turn(scenario, many).finalState, republic, north)).toBe(
      trustNow(turn(scenario, once).finalState, republic, north)
    );
    expect(trustNow(turn(scenario, many).finalState, republic, north)).toBe(52);
  });

  it("keeps every pair inside 0 to 100 over a long game of kept promises, breaches and drift", () => {
    let state = inForce(scenario, {
      pacts: [pactOf("p1", [republic, north, south]), pactOf("p2", [republic, north], { endTurn: 999 })].map(
        (pact) => ({ ...pact, endTurn: 999 })
      )
    });
    const [attack] = attacksOn(scenario, state, republic, north);
    for (let round = 1; round <= 60; round += 1) {
      const result = turn(scenario, state, round % 7 === 0 ? [submit(republic, [attack as Order])] : []);
      state = { ...result.finalState, turnNumber: round + 1 };
      for (const value of Object.values(diplomacyOf(state).trust?.values ?? {}))
        expect(value >= 0 && value <= 100).toBe(true);
      expect((diplomacyOf(state).trust?.entries ?? []).length).toBeLessThanOrEqual(rules.trust.keepEntries);
    }
    expect(trustNow(state, republic, north)).toBeLessThanOrEqual(90);
  });
});

describe("10: ultimatums are few", () => {
  it("refuses a third, and a second to the same target", () => {
    const first = drafted(scenario, board, republic, ultimatum([], [demand], [republic, north]));
    const code = (state: GameState, parties: readonly FactionId[]) => {
      const result = createDraft(
        scenario,
        state,
        republic,
        ultimatum([], [{ members: parties, type: "non-aggression" }], parties)
      );
      return result.ok ? "accepted" : result.refusal.code;
    };
    expect(code(first.state, [republic, north])).toBe("ultimatum-open");
    expect(code(first.state, [republic, south])).toBe("accepted");
    const tight = world({ limits: { ...rules.limits, maxUltimatums: 1 } });
    const one = drafted(
      tight,
      board,
      republic,
      ultimatum([], [{ members: [republic, north], type: "non-aggression" }], [republic, north])
    );
    const second = createDraft(
      tight,
      one.state,
      republic,
      ultimatum([], [{ members: [republic, south], type: "non-aggression" }], [republic, south])
    );
    expect(second).toMatchObject({ ok: false, refusal: { code: "too-many-ultimatums", max: 1 } });
  });
});

describe("11: secrecy of a notice and of an ultimatum's entry", () => {
  it("shows an outsider no notice by a side that only a secret clause names", () => {
    const treaty = treatyOf(
      "republic-t1",
      [republic, north, south],
      [demand, { shown: south, secret: true, type: "open-books", viewer: republic }],
      { notice: { by: south, turn: 1 } }
    );
    const state = inForce(scenario, { treaties: [treaty] });
    const outsiderBoard = { ...state, diplomacy: diplomacyOf(state) };
    expect(diplomacyView(outsiderBoard.diplomacy, undefined)?.treaties[0]?.notice).toBeUndefined();
    expect(diplomacyView(outsiderBoard.diplomacy, south)?.treaties[0]?.notice).toEqual({ by: south, turn: 1 });
    const named = inForce(scenario, { treaties: [{ ...treaty, notice: { by: north, turn: 1 } }] });
    expect(diplomacyView(named.diplomacy, undefined)?.treaties[0]?.notice).toEqual({ by: north, turn: 1 });
  });

  it("enters an ultimatum of only secret clauses as a secret line", () => {
    const secret: Clause = { ...demand, secret: true };
    const { id, state } = drafted(scenario, board, republic, ultimatum([], [secret]));
    const result = turn(scenario, marked(state, id, { [north]: "refused" }));
    const entries = (viewer: FactionId | undefined) =>
      diplomacyView(result.finalState.diplomacy, viewer)?.trust?.entries.map((entry) => entry.kind) ?? [];
    expect(entries(south)).toEqual(["war"]);
    expect(entries(north)).toEqual(["ultimatum", "war"]);
  });
});

describe("12: a debt does not outlive its member's place in the pact", () => {
  it("drops the debts of a member who leaves, and charges nobody whose notice has run", () => {
    const debt = { by: south, due: 5, for: republic, vs: north };
    const pact = pactOf("p1", [republic, south, north], { owed: [debt], type: "defensive" });
    const left = turn(
      scenario,
      withIntents(inForce(scenario, { pacts: [pact] }), [{ by: south, how: "now", id: "p1" }])
    );
    expect(diplomacyOf(left.finalState).pacts?.[0]?.owed).toBeUndefined();
    const ran = turn(scenario, {
      ...inForce(scenario, { pacts: [{ ...pact, notices: [{ by: south, turn: 1 }] }] }),
      turnNumber: 2
    });
    expect(brokenIn(ran)).toEqual([]);
    expect(diplomacyOf(ran.finalState).pacts?.[0]?.members).toEqual([republic, north]);
    const bound = turn(scenario, inForce(scenario, { pacts: [{ ...pact, owed: [{ ...debt, due: 1 }] }] }));
    expect(brokenIn(bound).map((breach) => breach.kind)).toEqual(["defence-missed"]);
  });
});

describe("13: a replay of a game with computer seats", () => {
  const all = (planning: Uint8Array) => {
    const computer: Seat = { kind: "computer" };
    return createGame(
      scenario,
      {
        gameId: "g" as GameId,
        scenarioVersion: "v",
        seats: { [republic]: computer, [north]: computer, [south]: computer },
        timerMinutes: 0
      },
      0,
      planning
    );
  };
  it("applies the computers' marks and notices again, so the replay matches", () => {
    const wary = world({ trust: { ...rules.trust, start: [{ from: south, to: north, value: 10 }] } });
    const record = all(seededEntropy(1)());
    const before: GameState = inForce(wary, { pacts: [pactOf("p1", [north, south])] }, record.state);
    const game = { ...record, state: before };
    const result = applyCommand(
      wary,
      game,
      "ana" as PlayerId,
      { kind: "advance", turnNumber: before.turnNumber },
      0,
      drawEntropy(seededEntropy(2))
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const turnRecord = result.record.turns[0];
    const submissions = wary.factions.map((faction) => ({
      factionId: faction.id,
      orders: game.orders[faction.id]?.orders ?? []
    }));
    const replayed = replayTurn(wary, before, submissions, turnRecord?.entropy.resolution ?? "", [
      republic,
      north,
      south
    ]);
    expect(replayed.outcomes).toEqual(result.record.report?.outcomes);
    expect(replayed.outcomes.some((outcome) => outcome.kind === "notice-given")).toBe(true);
    expect(replayTurn(wary, before, submissions, turnRecord?.entropy.resolution ?? "").outcomes).not.toEqual(
      replayed.outcomes
    );
  });
});

describe("14: the warning is worked out once for a board", () => {
  it("reuses the sorting of the same orders on the same board", () => {
    const state = inForce(scenario, { pacts: [pactOf("p1", [republic, north])] });
    const orders = attacksOn(scenario, state, republic, north).slice(0, 1);
    expect(actsFromOrders(scenario, state, orders)).toBe(actsFromOrders(scenario, state, orders));
    expect(wouldBreach(state, scenario, republic, orders)).toEqual(wouldBreach(state, scenario, republic, orders));
    expect(actsFromOrders(scenario, { ...state }, orders)).not.toBe(actsFromOrders(scenario, state, orders));
  });
});

describe("15: the warning is the income judge's, with every side ordering at once", () => {
  const goal = territory("madrid");
  const positions: readonly (readonly [string, GameState, readonly Order[]])[] = [
    [
      "a pact and a head-on bounce",
      inForce(scenario, { pacts: [pactOf("p1", [republic, north])] }),
      [
        { factionId: republic, from: territory("madrid"), kind: "move", to: place, unitId: "rep-wad-ras-1" as never },
        {
          factionId: north,
          from: place,
          kind: "move",
          to: territory("madrid"),
          unitId: "north-san-marcial-22" as never
        }
      ]
    ],
    [
      "an aggression pact",
      inForce(
        scenario,
        { pacts: [pactOf("p1", [north, south], { target: { territoryId: goal, turn: 1 }, type: "aggression" })] },
        staged()
      ),
      [
        ...movesInto(scenario, staged(), north, goal).slice(0, 1),
        ...movesInto(scenario, staged(), south, goal).slice(0, 1)
      ]
    ],
    [
      "a joiner at the same reveal",
      signed(
        scenario,
        inForce(scenario, { pacts: [pactOf("p1", [south, republic])] }, staged()),
        south,
        body([south, republic, north], [{ members: [south, republic, north], pactId: "p1", type: "non-aggression" }])
      ),
      [
        // The joiner itself marches on Madrid, a member's ground, at the reveal that admits it: no breach yet.
        { factionId: north, from: place, kind: "move", to: goal, unitId: "north-san-marcial-22" as never }
      ]
    ]
  ];

  it.each(positions)("%s", (_name, state, orders) => {
    const result = turn(
      scenario,
      state,
      [north, republic, south].map((factionId) =>
        submit(
          factionId,
          orders.filter((order) => order.factionId === factionId)
        )
      )
    );
    for (const factionId of [republic, north, south]) {
      const mine = orders.filter((order) => order.factionId === factionId);
      expect(brokenIn(result).filter((breach) => breach.breaker === factionId)).toEqual(
        wouldBreach(state, scenario, factionId, mine)
      );
    }
  });

  it("agrees through a refused ultimatum's raids and attached moves", () => {
    const scene = airWorld();
    const raid: AirMissionOrder = {
      factionId: republic,
      kind: "air-mission",
      mission: { kind: "raid", subTerritoryId: "burgos" as never },
      unitId: unit("rep-breguet-bombers")
    };
    const planning = inForce(scene, { pacts: [pactOf("p1", [republic, north])] });
    const { id, state } = drafted(
      scene,
      planning,
      republic,
      body([republic, north], [demand], 2, { ultimatum: { orders: [raid, march] } })
    );
    const result = turn(scene, marked(state, id, { [north]: "refused" }));
    const reported = brokenIn(result).filter(
      (breach) => breach.breaker === republic && breach.kind !== "left-without-notice"
    );
    expect(wouldBreach(planning, scene, republic, [raid, march])).toEqual(reported);
    expect(judge(scene, planning, { advances: [], raids: [] }).breaches).toEqual([]);
  });
});
