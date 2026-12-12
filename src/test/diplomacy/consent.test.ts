// The consent rule: a side moves against another only once it has a case for war against it.
import { describe, expect, it } from "vitest";
import { generateComputerSubmission } from "../../main/ai/computerPlayer";
import { createIssues } from "../../main/scenarios/loader/issues";
import { checkStart } from "../../main/scenarios/loader/startChecks";
import type { ScenarioDocument } from "../../main/scenarios/schema/scenarioSchema";
import { caseTarget, planCases } from "../../main/ai/diplomacy/cases";
import { seededRandom } from "../../main/engine/random";
import {
  advanceCases,
  aggressionsOf,
  caseGround,
  consentVerdict,
  holdersOf,
  requestCase
} from "../../main/engine/diplomacy/consent";
import { diplomacyView } from "../../main/engine/diplomacy/view";
import { createDraft } from "../../main/engine/diplomacy/drafts";
import { omit } from "../../main/engine/objects";
import { validateOrder } from "../../main/engine/validation";
import { checkTreatyCommand } from "../../main/game/submission";
import { parseCommand } from "../../main/game/commandSchema";
import type {
  AirMissionOrder,
  ConsentRules,
  FactionId,
  GameState,
  MoveOrder,
  Scenario,
  SubTerritoryId
} from "../../main/engine/types";
import {
  airWorld,
  attacksOn,
  body,
  diplomacyOf,
  funds,
  north,
  outcomeKinds,
  pactOf,
  republic,
  rules,
  south,
  start,
  treasuryOf,
  turn,
  withDiplomacy,
  tinyWorld,
  withTreasury,
  world
} from "./fixture";

const consent: ConsentRules = { cost: { [funds]: 2 }, turns: 2 };
const ruled = (extra: Partial<ConsentRules> = {}): Scenario => world({ consent: { ...consent, ...extra } });
const scenario = ruled();
const board = start(scenario);

/** Queues the sender's request, as the command does. */
const ask = (state: GameState, by: FactionId, against: FactionId, drop = false, undo = false): GameState => {
  const result = requestCase(scenario, state, by, against, drop, undo);
  if (!result.ok) throw new Error(result.refusal.code);
  return result.state;
};

/**
 * One turn with no orders, forgetting who fought: Spain's sides start in contested ground and fight
 * on the first turn, which would make every case at once.
 */
function calmTurn(game: Scenario, state: GameState): { result: ReturnType<typeof turn>; state: GameState } {
  const result = turn(game, state);
  return { result, state: omit(result.finalState, "fought") };
}

/** Plays turns with no orders, returning the last state and every outcome kind seen. */
function play(state: GameState, turns: number, game = scenario): { state: GameState; kinds: string[] } {
  let now = state;
  const kinds: string[] = [];
  for (let index = 0; index < turns; index += 1) {
    const { result, state: next } = calmTurn(game, now);
    kinds.push(...outcomeKinds(result));
    now = next;
  }
  return { kinds, state: now };
}

describe("the consent rule", () => {
  it("without it, a side may attack a neighbour it is not at war with", () => {
    const plain = world();
    expect(attacksOn(plain, start(plain), republic, north).length).toBeGreaterThan(0);
  });

  it("refuses a move into ground held by a side without a case, naming that side", () => {
    expect(attacksOn(scenario, board, republic, north)).toEqual([]);
    const [order] = attacksOn(world(), start(world()), republic, north);
    expect(validateOrder(scenario, board, order as MoveOrder)).toEqual({
      ok: false,
      refusal: { against: north, code: "no-case-for-war" }
    });
  });

  it("checks every leg of a move's path, not only its end", () => {
    const [order] = attacksOn(world(), start(world()), republic, north);
    const own = (order as MoveOrder).from;
    const pathed: MoveOrder = { ...(order as MoveOrder), legs: [{ kind: "land", to: order!.to }], to: own };
    expect(consentVerdict(scenario, board, pathed)?.ok).toBe(false);
  });

  it("a case paid for over its turns lets the side attack, and costs its price each turn", () => {
    const funded = withTreasury(board, republic, { [funds]: 20 });
    const first = calmTurn(scenario, ask(funded, republic, north));
    expect(first.result.outcomes).toContainEqual({ against: north, by: republic, kind: "war-case", step: "begun" });
    expect(attacksOn(scenario, first.state, republic, north)).toEqual([]);
    const second = calmTurn(scenario, first.state);
    expect(second.result.outcomes).toContainEqual({ against: north, by: republic, kind: "war-case", step: "made" });
    expect(caseGround(scenario, second.state, republic, north)).toBe("made");
    expect(attacksOn(scenario, second.state, republic, north).length).toBeGreaterThan(0);
    // The case is one-sided: the target still has none.
    expect(attacksOn(scenario, second.state, north, republic)).toEqual([]);
    const without = calmTurn(scenario, calmTurn(scenario, funded).state);
    expect(treasuryOf(without.state, republic) - treasuryOf(second.state, republic)).toBe(4);
    // A made case costs nothing more.
    const third = calmTurn(scenario, second.state);
    expect(treasuryOf(calmTurn(scenario, without.state).state, republic) - treasuryOf(third.state, republic)).toBe(4);
  });

  it("a side's own number of turns replaces the default", () => {
    const quick = ruled({ turnsByFaction: { [republic]: 1 } });
    const funded = withTreasury(start(quick), republic, { [funds]: 20 });
    const queued = requestCase(quick, funded, republic, north, false, false);
    if (!queued.ok) throw new Error("refused");
    expect(caseGround(quick, calmTurn(quick, queued.state).state, republic, north)).toBe("made");
  });

  it("a side that cannot pay makes no progress that turn", () => {
    const broke = withTreasury(board, republic, { [funds]: 0 });
    const { state } = play(ask(broke, republic, north), 1);
    const made = diplomacyOf(state).cases?.find((entry) => entry.by === republic)?.made;
    // Income arrives before the case is paid: only a side left short after it stalls.
    expect(made).toBeLessThanOrEqual(1);
    const none = ruled({ cost: { [funds]: 10_000 } });
    const queued = requestCase(none, start(none), republic, north, false, false);
    if (!queued.ok) throw new Error("refused");
    const after = play(queued.state, 2, none).state;
    expect(diplomacyOf(after).cases).toEqual([{ against: north, by: republic, made: 0 }]);
  });

  it("dropping a case ends it, and a request can be taken back before the turn ends", () => {
    const funded = withTreasury(board, republic, { [funds]: 20 });
    const made = play(ask(funded, republic, north), 2).state;
    const dropped = turn(scenario, ask(made, republic, north, true));
    expect(dropped.outcomes).toContainEqual({ against: north, by: republic, kind: "war-case", step: "dropped" });
    expect(diplomacyOf(dropped.finalState).cases ?? []).toEqual([]);
    const takenBack = ask(ask(funded, republic, north), republic, north, false, true);
    expect(diplomacyOf(takenBack).caseRequests).toBeUndefined();
    expect(diplomacyOf(turn(scenario, takenBack).finalState).cases ?? []).toEqual([]);
  });

  it("a war in force needs no case", () => {
    const atWar = withDiplomacy(board, { ...diplomacyOf(board), wars: [[north, republic]] });
    expect(caseGround(scenario, atWar, republic, north)).toBe("war");
    expect(attacksOn(scenario, atWar, republic, north).length).toBeGreaterThan(0);
  });

  it("a request against a side one is at war with begins nothing", () => {
    const atWar = withDiplomacy(board, { ...diplomacyOf(board), wars: [[north, republic]] });
    const result = turn(scenario, ask(atWar, republic, north));
    expect(outcomeKinds(result)).not.toContain("war-case");
    expect(diplomacyOf(result.finalState).cases).toBeUndefined();
  });

  it("having fought makes the case at once, for both sides", () => {
    const fought: GameState = { ...board, fought: [[republic, north]] };
    expect(caseGround(scenario, fought, north, republic)).toBe("fought");
    expect(attacksOn(scenario, fought, north, republic).length).toBeGreaterThan(0);
  });

  it("an attack on a side gives it, and its coalition and defensive partners, a case against the attacker", () => {
    const pacts = [
      pactOf("d", [north, south], { type: "defensive" }),
      pactOf("c", [republic, "ally" as FactionId], { type: "coalition" })
    ];
    const cased = withDiplomacy(board, {
      ...diplomacyOf(board),
      cases: [{ against: north, by: republic, made: 2 }],
      pacts
    });
    const into = attacksOn(scenario, cased, republic, north)[0]!;
    const aggressions = aggressionsOf(scenario, cased, [into], []);
    expect(aggressions).toEqual([{ against: north, by: republic }]);
    const settled = advanceCases(scenario, cased, diplomacyOf(cased), cased.treasuries, aggressions);
    expect(settled.cases).toEqual(
      expect.arrayContaining([
        { against: republic, by: north, cause: "fought", made: 2 },
        { against: republic, by: south, cause: "ally", made: 2 }
      ])
    );
    expect(settled.changes.made.map((entry) => entry.by)).toEqual([north, south]);
    const after = withDiplomacy(cased, { ...diplomacyOf(cased), cases: settled.cases });
    expect(caseGround(scenario, after, north, republic)).toBe("fought");
    expect(caseGround(scenario, after, south, republic)).toBe("ally");
    // The aggressor's own partner gains nothing against the victim.
    expect(caseGround(scenario, after, "ally" as FactionId, north)).toBe("none");
    // Answering is not an aggression: the victim's move back gives the attacker's side nothing.
    const back = attacksOn(scenario, after, north, republic)[0]!;
    expect(aggressionsOf(scenario, after, [back], [])).toEqual([]);
  });

  it("a partner already at war with the attacker gains no new case; nothing at all changes a quiet turn", () => {
    const cased = withDiplomacy(board, {
      ...diplomacyOf(board),
      cases: [{ against: north, by: republic, made: 2 }],
      pacts: [pactOf("d", [north, south], { type: "defensive" })],
      wars: [[republic, south]]
    });
    const into = attacksOn(scenario, cased, republic, north)[0]!;
    const settled = advanceCases(
      scenario,
      cased,
      diplomacyOf(cased),
      cased.treasuries,
      aggressionsOf(scenario, cased, [into], [])
    );
    expect(settled.changes.made.map((entry) => entry.by)).toEqual([north]);
    // A turn with the rule where no case is asked for, made or paid leaves the diplomacy and the purses as they were.
    expect(advanceCases(scenario, board, diplomacyOf(board), board.treasuries).treasuries).toBe(board.treasuries);
    const tiny = tinyWorld();
    const quietWorld: Scenario = { ...tiny, diplomacy: { ...tiny.diplomacy!, consent } };
    const quiet = turn(quietWorld, start(quietWorld));
    expect(quiet.outcomes.filter((outcome) => outcome.kind === "war-case")).toEqual([]);
    expect(diplomacyOf(quiet.finalState).cases).toBeUndefined();
  });

  it("a raid on a side's ground is an aggression too, and nothing is one without the rule", () => {
    const cased = withDiplomacy(board, { ...diplomacyOf(board), cases: [{ against: north, by: republic, made: 2 }] });
    const northSub = Object.entries(board.subTerritories).find(([, sub]) => sub.holder === north)![0] as SubTerritoryId;
    expect(aggressionsOf(scenario, cased, [], [{ by: republic, subTerritoryId: northSub }])).toEqual([
      { against: north, by: republic }
    ]);
    expect(aggressionsOf(scenario, cased, [], [{ by: republic, subTerritoryId: "nowhere" as SubTerritoryId }])).toEqual(
      []
    );
    expect(aggressionsOf(world(), cased, [], [{ by: republic, subTerritoryId: northSub }])).toEqual([]);
  });

  it("an attack resolved in a turn gives the victim its case at that turn's income step", () => {
    const cased = withDiplomacy(withTreasury(board, republic, { [funds]: 20 }), {
      ...diplomacyOf(board),
      cases: [{ against: north, by: republic, made: 2 }]
    });
    const orders = attacksOn(scenario, cased, republic, north);
    const result = turn(scenario, cased, [{ factionId: republic, orders }]);
    expect(result.outcomes).toContainEqual({ against: republic, by: north, kind: "war-case", step: "made" });
    expect(attacksOn(scenario, result.finalState, north, republic).length).toBeGreaterThan(0);
  });

  it("refuses requests in a game without the rule, or against an unknown side or oneself", () => {
    const plain = world();
    expect(requestCase(plain, start(plain), republic, north, false, false)).toEqual({
      ok: false,
      refusal: { code: "no-consent-rule" }
    });
    expect(requestCase(scenario, board, republic, republic, false, false).ok).toBe(false);
    expect(requestCase(scenario, board, republic, "nobody" as FactionId, false, false).ok).toBe(false);
  });

  it("a request is its sender's until the income step; the cases are public", () => {
    const funded = withTreasury(board, republic, { [funds]: 20 });
    const queued = ask(funded, republic, north);
    expect(diplomacyView(diplomacyOf(queued), republic)?.caseRequests).toHaveLength(1);
    expect(diplomacyView(diplomacyOf(queued), north)?.caseRequests).toBeUndefined();
    const begun = turn(scenario, queued).finalState;
    expect(diplomacyView(diplomacyOf(begun), north)?.cases).toEqual([{ against: north, by: republic, made: 1 }]);
  });

  it("is reached through the war-case command, which the schema reads", () => {
    const command = parseCommand({ against: north, factionId: republic, kind: "war-case", turnNumber: 1 });
    expect(command.ok && command.command.kind).toBe("war-case");
    const verdict = checkTreatyCommand(
      scenario,
      board,
      {
        against: north,
        factionId: republic,
        kind: "war-case",
        turnNumber: 1
      },
      new Set()
    );
    expect(verdict.ok && diplomacyOf(verdict.state).caseRequests).toEqual([{ against: north, by: republic }]);
  });

  it("a promise to attack, and an ultimatum, need the case first", () => {
    const target = attacksOn(world(), start(world()), republic, north)[0]!.to;
    const joint = body(
      [republic, south],
      [{ attackers: [republic, south], territoryId: target, turn: 2, type: "joint-attack" }]
    );
    expect(createDraft(scenario, board, republic, joint)).toMatchObject({
      ok: false,
      refusal: { code: "case-needed" }
    });
    const paid = body(
      [republic, south],
      [
        {
          action: { kind: "attack", territoryId: target },
          actor: republic,
          amount: 1,
          payer: south,
          resourceId: funds,
          turn: 2,
          type: "act-for-me"
        }
      ]
    );
    expect(createDraft(scenario, board, republic, paid)).toMatchObject({ ok: false, refusal: { code: "case-needed" } });
    const stayOut = body(
      [republic, south],
      [
        {
          action: { kind: "stay-out", territoryId: target },
          actor: republic,
          amount: 1,
          payer: south,
          resourceId: funds,
          turn: 2,
          type: "act-for-me"
        }
      ]
    );
    expect(createDraft(scenario, board, republic, stayOut)).toMatchObject({ ok: true });
    const demand = {
      ...body([republic, north], [{ from: north, to: republic, type: "passage" }])
    };
    expect(createDraft(scenario, board, republic, { ...demand, ultimatum: { orders: [] } })).toMatchObject({
      ok: false,
      refusal: { against: north, code: "case-needed" }
    });
    const fought: GameState = { ...board, fought: [[republic, north]] };
    expect(createDraft(scenario, fought, republic, { ...demand, ultimatum: { orders: [] } })).toMatchObject({
      ok: true
    });
  });
});

describe("air missions under the consent rule", () => {
  const air = ((): Scenario => ({ ...airWorld(), diplomacy: { ...rules, consent } }))();
  const airBoard = start(air);
  const plane = Object.values(airBoard.units).find((unit) => unit.factionId === republic)!;
  const northSub = Object.entries(airBoard.subTerritories).find(
    ([, sub]) => sub.holder === north
  )![0] as SubTerritoryId;
  const northPlace = air.index.subTerritories.get(northSub)!.territoryId;

  it("refuses a raid or support over ground held by a side without a case, and lets a patrol fly", () => {
    const order = (mission: AirMissionOrder["mission"]): AirMissionOrder => ({
      factionId: republic,
      kind: "air-mission",
      mission,
      unitId: plane.id
    });
    expect(consentVerdict(air, airBoard, order({ kind: "raid", subTerritoryId: northSub }))?.ok).toBe(false);
    expect(consentVerdict(air, airBoard, order({ kind: "support", territoryId: northPlace }))?.ok).toBe(false);
    expect(consentVerdict(air, airBoard, order({ kind: "patrol", territoryId: northPlace }))).toBeUndefined();
    const fought: GameState = { ...airBoard, fought: [[republic, north]] };
    expect(consentVerdict(air, fought, order({ kind: "raid", subTerritoryId: northSub }))).toBeUndefined();
    expect(
      consentVerdict(air, airBoard, order({ kind: "raid", subTerritoryId: "nowhere" as SubTerritoryId }))
    ).toBeUndefined();
  });

  it("has no view on other orders", () => {
    expect(
      consentVerdict(air, airBoard, { factionId: republic, kind: "disband", unitId: plane.id } as never)
    ).toBeUndefined();
  });
});

describe("the computer's cases", () => {
  it("attacks a side once it has its case, and not before", () => {
    const moves = (state: GameState): readonly MoveOrder[] =>
      generateComputerSubmission(scenario, state, republic, seededRandom(7)).orders.filter(
        (order): order is MoveOrder => order.kind === "move" && holdersOf(scenario, state, order.to).includes(north)
      );
    expect(moves(board)).toEqual([]);
    const cased = withDiplomacy(board, { ...diplomacyOf(board), cases: [{ against: north, by: republic, made: 2 }] });
    expect(moves(cased).length).toBeGreaterThan(0);
  });

  const rivalled = world({ consent, trust: { ...rules.trust, rivals: [[republic, north]] } });
  const rich = (state: GameState): GameState => withTreasury(state, republic, { [funds]: 20 });

  it("begins a case against a bordering rival it can pay for, one at a time", () => {
    const state = rich(start(rivalled));
    expect(caseTarget(rivalled, state, republic)).toBe(north);
    const planned = planCases(rivalled, state, [republic]);
    expect(diplomacyOf(planned).caseRequests).toEqual([{ against: north, by: republic }]);
    // Asked once: no second request, nor while the case is being made.
    expect(caseTarget(rivalled, planned, republic)).toBeUndefined();
    const making = turn(rivalled, planned).finalState;
    expect(caseTarget(rivalled, making, republic)).toBeUndefined();
  });

  it("begins none without a reason, without the money, or without the rule", () => {
    expect(caseTarget(scenario, rich(board), republic)).toBeUndefined();
    // A purse that holds none of the price's resource is short of it too.
    const unpaid = start(rivalled);
    expect(
      caseTarget(rivalled, { ...unpaid, treasuries: { ...unpaid.treasuries, [republic]: {} } }, republic)
    ).toBeUndefined();
    expect(caseTarget(rivalled, withTreasury(start(rivalled), republic, { [funds]: 0 }), republic)).toBeUndefined();
    const plain = world({ trust: { ...rules.trust, rivals: [[republic, north]] } });
    const plainBoard = start(plain);
    expect(planCases(plain, plainBoard, [republic])).toBe(plainBoard);
  });

  it("a computer holding back begins its case only so that it is made when the hold ends", () => {
    const holding = (holdUntil: { turn?: number; attacked?: boolean }): Scenario => ({
      ...rivalled,
      ai: {
        ...rivalled.ai,
        profiles: {
          ...rivalled.ai.profiles,
          [republic]: { ...rivalled.ai.profiles[republic]!, holdUntil, stance: "hold" }
        }
      }
    });
    const state = rich(start(rivalled));
    expect(caseTarget(holding({ turn: 5 }), state, republic)).toBeUndefined();
    expect(caseTarget(holding({ turn: 3 }), state, republic)).toBe(north);
    expect(caseTarget(holding({ attacked: true }), state, republic)).toBeUndefined();
  });

  it("names a side its goal must keep small, or ground its goal names", () => {
    const target = attacksOn(world(), start(world()), republic, north)[0]!.to;
    const goals = (requires: NonNullable<Scenario["victory"]["goals"]>): Scenario => ({
      ...scenario,
      victory: { ...scenario.victory, goals: requires }
    });
    const keepSmall = goals({
      [republic]: { ends: true, requires: [{ count: 0, faction: north, kind: "side-holds-at-most" }] }
    });
    expect(caseTarget(keepSmall, rich(board), republic)).toBe(north);
    const take = goals({
      [republic]: { ends: true, requires: [{ kind: "any-of", of: [{ kind: "holds-territory", territoryId: target }] }] }
    });
    expect(caseTarget(take, rich(board), republic)).toBe(north);
  });
});

describe("the consent block in a scenario's data", () => {
  const document = (consentBlock: unknown): ScenarioDocument =>
    ({
      diplomacy: { consent: consentBlock },
      factions: [{ id: "republic" }, { id: "north" }],
      resources: [{ id: "funds" }]
    }) as unknown as ScenarioDocument;

  it("names only known sides and resources", () => {
    const fine = createIssues();
    checkStart(document({ cost: { funds: 1 }, turns: 2, turnsByFaction: { north: 1 } }), fine);
    expect(fine.list).toEqual([]);
    const plain = createIssues();
    checkStart(document({ cost: { funds: 1 }, turns: 2 }), plain);
    expect(plain.list).toEqual([]);
    const wrong = createIssues();
    checkStart(document({ cost: { gold: 1 }, turns: 2, turnsByFaction: { green: 1 } }), wrong);
    expect(wrong.list.map((issue) => issue.split(":")[0])).toEqual([
      "diplomacy.consent.turnsByFaction",
      "diplomacy.consent.cost"
    ]);
  });
});
