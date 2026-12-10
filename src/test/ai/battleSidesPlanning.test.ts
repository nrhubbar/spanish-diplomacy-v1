import { describe, expect, it } from "vitest";
import { assess } from "../../main/ai/assessment";
import { planDiplomacy } from "../../main/ai/diplomacy";
import {
  accessAssured,
  accessBodies,
  choosesWar,
  crisisProposal,
  openCrisesFor,
  withdrawFrom
} from "../../main/ai/diplomacy/crisis";
import { draftForComputers } from "../../main/ai/diplomacy/draft";
import { treatyViewFor } from "../../main/ai/diplomacy/facts";
import { estimateTreaty, scoreTreaty, verdictOf } from "../../main/ai/diplomacy/score";
import { forecastSides, joinsAs, jointPartners } from "../../main/ai/sides";
import { estimateAttack } from "../../main/engine/combat";
import type { BattleEstimate } from "../../main/engine/d20/estimate";
import { diplomacyOf } from "../../main/engine/diplomacy/state";
import { checkDraftBody } from "../../main/engine/diplomacy/drafts";
import { pairKey } from "../../main/engine/diplomacy/trust";
import { seededRandom } from "../../main/engine/random";
import { entropyRolls } from "../../main/engine/rolls";
import type {
  Clause,
  Crisis,
  DiplomacyState,
  DraftBody,
  FactionId,
  GameState,
  MoveOrder,
  Scenario,
  TerritoryId,
  UnitState
} from "../../main/engine/types";
import { seededEntropy } from "../../sim/entropy";
import {
  type ArmySpec,
  battlefield,
  faction,
  loadedDice,
  move,
  play,
  spainM2,
  territory,
  unit
} from "../support/support";

/**
 * The computer player under the rule of battles with several sides: it forecasts split and
 * combined battles, judges whether joining an attack combines or splits, settles a crisis (grants
 * or asks for Military Access, withdraws, or chooses war), and treats guests as no threat.
 */

const republic = faction("republic");
const north = faction("north");
const south = faction("south");
const rioja = territory("la-rioja");

const regiment = (id: string, side: string, where: string): ArmySpec => ({
  faction: side,
  id,
  territory: where,
  type: "infantry-regiment"
});
const pair = (a: FactionId, b: FactionId): readonly [FactionId, FactionId] => (a < b ? [a, b] : [b, a]);
const diplomacy = (extra: Partial<DiplomacyState> = {}): DiplomacyState => ({
  drafts: [],
  next: {},
  treaties: [],
  ...extra
});
const treaty = (
  id: string,
  clauses: readonly Clause[],
  parties: readonly FactionId[],
  signedTurn = 0
): DiplomacyState["treaties"][number] => ({
  author: parties[0] as FactionId,
  clauses,
  endTurn: 20,
  id,
  parties,
  signedTurn
});

function rioja3(
  rep: number,
  sou: number,
  state: Partial<GameState> = {}
): { readonly scenario: Scenario; readonly state: GameState } {
  return battlefield(
    spainM2(),
    [
      regiment("n1", "north", "la-rioja"),
      ...Array.from({ length: rep }, (_, index) => regiment(`r${String(index + 1)}`, "republic", "pais-vasco")),
      ...Array.from({ length: sou }, (_, index) => regiment(`s${String(index + 1)}`, "south", "castilla-y-leon"))
    ],
    { state: { diplomacy: diplomacy(), ...state } }
  );
}

const estimate = (scenario: Scenario, state: GameState, side: FactionId, ids: readonly string[]): BattleEstimate => {
  const found = estimateAttack(scenario, state, side, ids.map(unit), rioja);
  if (found.kind !== "battle") throw new Error(`Expected a battle, got ${found.kind}.`);
  return found;
};

describe("forecasting a battle with several sides", () => {
  it("is the side's own estimate when it attacks alone", () => {
    const { scenario, state } = rioja3(2, 0);
    const own = estimate(scenario, state, republic, ["r1", "r2"]);
    expect(forecastSides(scenario, state, republic, own, [])).toEqual({
      attack: own.attack,
      defence: own.defence,
      kind: "alone",
      odds: own
    });
  });

  it("adds a partner's attack in a combined operation, against the whole defence", () => {
    const { scenario, state } = rioja3(2, 0);
    const own = estimate(scenario, state, republic, ["r1", "r2"]);
    const forecast = forecastSides(scenario, state, republic, own, [{ attack: 12, factionId: south }]);
    expect(forecast).toMatchObject({ attack: own.attack + 12, defence: own.defence, kind: "combined" });
    expect(forecast.odds.takeChance).toBeGreaterThanOrEqual(own.takeChance);
  });

  it("faces only its share of the defence when the other side is at war with it, rounded up", () => {
    const { scenario, state } = rioja3(2, 0, { diplomacy: diplomacy({ wars: [pair(republic, south)] }) });
    const own = estimate(scenario, state, republic, ["r1", "r2"]);
    const forecast = forecastSides(scenario, state, republic, own, [{ attack: 12, factionId: south }]);
    expect(forecast).toMatchObject({
      attack: own.attack,
      defence: Math.ceil((own.defence * own.attack) / (own.attack + 12)),
      kind: "split"
    });
    expect(forecast.odds.defence).toBe(forecast.defence);
  });

  it("adds a combined partner's planned Air Support to the one roll, within the cap, and not a split partner's", () => {
    const { scenario, state } = rioja3(2, 0);
    const own = estimate(scenario, state, republic, ["r1", "r2"]);
    const roll = (forecast: ReturnType<typeof forecastSides>): number =>
      forecast.odds.modifiers
        .filter((modifier) => modifier.kind === "air-support")
        .reduce((sum, modifier) => sum + modifier.roll, 0);
    const cap = scenario.air?.supportMax ?? Number.POSITIVE_INFINITY;
    expect(roll(forecastSides(scenario, state, republic, own, [{ attack: 12, factionId: south, support: 1 }]))).toBe(
      Math.min(cap, 1)
    );
    expect(roll(forecastSides(scenario, state, republic, own, [{ attack: 12, factionId: south, support: 99 }]))).toBe(
      Math.min(cap, 99)
    );
    const warred: GameState = { ...state, diplomacy: diplomacy({ wars: [pair(republic, south)] }) };
    expect(roll(forecastSides(scenario, warred, republic, own, [{ attack: 12, factionId: south, support: 1 }]))).toBe(
      0
    );
  });

  it("judges whether joining an attack combines or splits", () => {
    const { scenario, state } = rioja3(0, 0, { diplomacy: diplomacy({ wars: [pair(republic, south)] }) });
    expect(joinsAs(scenario, state, republic, [])).toBe("alone");
    expect(joinsAs(scenario, state, republic, [north])).toBe("combined");
    expect(joinsAs(scenario, state, republic, [north, south])).toBe("split");
  });
});

describe("a joint attack in force", () => {
  const joint = (_signedTurn: number, turn: number): Clause => ({
    attackers: [republic, south],
    territoryId: rioja,
    turn,
    type: "joint-attack"
  });

  it("counts the partner's units beside the place as attack it can count on, this turn only", () => {
    const { scenario, state } = rioja3(2, 2);
    const sworn: GameState = {
      ...state,
      diplomacy: diplomacy({ treaties: [treaty("j1", [joint(0, state.turnNumber)], [republic, south])] })
    };
    const assessment = assess(scenario, sworn, republic);
    const partners = jointPartners(scenario, sworn, assessment, republic, rioja);
    expect(partners.map((partner) => partner.factionId)).toEqual([south]);
    expect(partners[0]?.attack).toBeGreaterThan(0);
    const later: GameState = {
      ...sworn,
      diplomacy: diplomacy({ treaties: [treaty("j1", [joint(0, state.turnNumber + 1)], [republic, south])] })
    };
    expect(jointPartners(scenario, later, assess(scenario, later, republic), republic, rioja)).toEqual([]);
  });

  it("is worth less to a side at war with its partner: they would split, not combine", () => {
    const { scenario, state } = rioja3(2, 2);
    const body: DraftBody = { clauses: [joint(0, state.turnNumber + 1)], lifetime: 2, parties: [republic, south] };
    const peace = scoreTreaty(treatyViewFor(scenario, state, republic), republic, body).score;
    const warred: GameState = { ...state, diplomacy: diplomacy({ wars: [pair(republic, south)] }) };
    const war = scoreTreaty(treatyViewFor(scenario, warred, republic), republic, body).score;
    expect(war).toBeLessThan(peace);
  });
});

describe("guests in the computer's reading of the board", () => {
  it("moves into ground whose holder grants access as a reinforcement, not an attack", () => {
    const { scenario, state } = rioja3(1, 0, {
      diplomacy: diplomacy({
        treaties: [
          treaty("a1", [{ from: north, territoryIds: [rioja], to: republic, type: "passage" }], [north, republic])
        ]
      })
    });
    expect(estimateAttack(scenario, state, republic, [unit("r1")], rioja).kind).toBe("reinforcement");
    const { scenario: plain, state: open } = rioja3(1, 0);
    expect(estimateAttack(plain, open, republic, [unit("r1")], rioja).kind).toBe("battle");
  });

  it("does not count its own guests as a threat to its ground", () => {
    const guests = battlefield(
      spainM2(),
      [regiment("n1", "north", "la-rioja"), regiment("r1", "republic", "la-rioja")],
      {
        state: {
          diplomacy: diplomacy({
            treaties: [
              treaty("a1", [{ from: north, territoryIds: [rioja], to: republic, type: "passage" }], [north, republic])
            ]
          })
        }
      }
    );
    expect(assess(guests.scenario, guests.state, north).threatOrigins(territory("navarra")).has(rioja)).toBe(false);
  });
});

describe("a computer in a crisis", () => {
  const rolls = entropyRolls(seededEntropy(7)());
  /** South holds La Rioja after a combined attack; the Republic stays without access: a crisis due this turn. */
  const begun = (): { readonly crisis: Crisis; readonly scenario: Scenario; readonly state: GameState } => {
    const { scenario, state } = rioja3(2, 3);
    const after = play(
      scenario,
      state,
      [
        ...["r1", "r2"].map((id) => move("republic", id, "pais-vasco", "la-rioja")),
        ...["s1", "s2", "s3"].map((id) => move("south", id, "castilla-y-leon", "la-rioja"))
      ],
      loadedDice([17])
    ).finalState;
    const next: GameState = { ...after, turnNumber: after.turnNumber + 1 };
    const [crisis] = openCrisesFor(next, republic);
    if (crisis === undefined) throw new Error("Expected a crisis.");
    return { crisis, scenario, state: next };
  };

  it("knows the crises it is in, and not one access or war has settled", () => {
    const { crisis, state } = begun();
    expect(crisis).toMatchObject({ holder: south, other: republic, territoryId: rioja });
    expect(openCrisesFor(state, south)).toEqual([crisis]);
    expect(openCrisesFor(state, north)).toEqual([]);
    expect(
      openCrisesFor({ ...state, diplomacy: { ...diplomacyOf(state), wars: [pair(republic, south)] } }, republic)
    ).toEqual([]);
  });

  it("as the holder, grants Military Access; as the other side, asks for it", () => {
    const { crisis, scenario, state } = begun();
    const rules = scenario.ai.diplomacy;
    if (rules === undefined) throw new Error("Expected computer diplomacy.");
    const grant = accessBodies(treatyViewFor(scenario, state, south), rules, south, crisis, 2);
    expect(grant).toEqual([
      {
        clauses: [{ from: south, territoryIds: [rioja], to: republic, type: "passage" }],
        lifetime: 2,
        parties: [south, republic]
      }
    ]);
    const ask = accessBodies(treatyViewFor(scenario, state, republic), rules, republic, crisis, 2);
    expect(ask[0]?.parties).toEqual([republic, south]);
    expect(ask.every((body) => body.clauses[0]?.type === "passage")).toBe(true);
    const sent = crisisProposal(treatyViewFor(scenario, state, republic), rules, republic, crisis, 2, [republic]);
    expect(sent === undefined || sent.clauses[0]?.type === "passage").toBe(true);
  });

  it("drafts the access that settles it before any other treaty, and the other computer does not draft it again", () => {
    const { scenario, state } = begun();
    const drafted = draftForComputers({
      computers: [republic, south],
      history: {},
      orders: {},
      random: (index) => seededRandom(index + 11),
      scenario,
      state
    });
    const accessDrafts = diplomacyOf(drafted.state).drafts.filter((draft) =>
      draft.clauses.some(
        (clause) =>
          clause.type === "passage" &&
          clause.from === south &&
          clause.to === republic &&
          clause.territoryIds.includes(rioja)
      )
    );
    // One computer may judge the access worth sending; never both.
    expect(accessDrafts.length).toBeLessThanOrEqual(1);
    for (const draft of accessDrafts) expect(draft.marks[draft.author]).toBe("signed");
    // The holder alone: what its crisis proposal is, it drafts first.
    const rules = scenario.ai.diplomacy;
    if (rules === undefined) throw new Error("Expected computer diplomacy.");
    const [crisis] = openCrisesFor(state, south);
    const own =
      crisis === undefined
        ? undefined
        : crisisProposal(
            treatyViewFor(scenario, state, south),
            rules,
            south,
            crisis,
            Math.min(rules.drafting.lifetime, scenario.diplomacy?.limits.maxLifetime ?? rules.drafting.lifetime),
            [south]
          );
    const alone = draftForComputers({
      computers: [south],
      history: {},
      orders: {},
      random: (index) => seededRandom(index + 11),
      scenario,
      state
    });
    const first = diplomacyOf(alone.state).drafts.find((draft) => draft.author === south);
    if (own === undefined)
      expect(first?.clauses.some((clause) => clause.type === "passage" && clause.to === republic) ?? false).toBe(false);
    else expect(first?.clauses).toEqual(own.clauses);
  });

  it("at the deadline, without access, withdraws every unit it can to where no one defends", () => {
    const { crisis, scenario, state } = begun();
    const orders = withdrawFrom(scenario, state, republic, crisis, [
      { factionId: republic, from: rioja, kind: "move", to: territory("navarra"), unitId: unit("r1") }
    ]);
    expect(orders.map((order) => (order as MoveOrder).unitId)).toEqual([unit("r1"), unit("r2")]);
    for (const order of orders as readonly MoveOrder[])
      expect(["reinforcement", "unopposed"]).toContain(
        estimateAttack(scenario, state, republic, [order.unitId], order.to).kind
      );
    // Played out, the crisis ends with the withdrawal.
    const result = play(scenario, state, orders as readonly MoveOrder[], loadedDice([]));
    expect(result.outcomes).toContainEqual(expect.objectContaining({ how: "withdrawn", kind: "crisis-ended" }));
  });

  it("chooses war only against a side it is hostile to, where it is at least as strong", () => {
    const { crisis, scenario, state } = begun();
    // The Republic and the South are rivals in the data; the South's three regiments outweigh the Republic's two.
    expect(choosesWar(treatyViewFor(scenario, state, republic), crisis)).toBe(false);
    const strong: GameState = {
      ...state,
      units: { ...state.units, [unit("r1")]: { ...(state.units[unit("r1")] as UnitState), strength: 5000 } }
    };
    expect(choosesWar(treatyViewFor(scenario, strong, republic), crisis)).toBe(true);
    // Not rivals, and trusted: it would rather leave, however strong.
    const rules = scenario.diplomacy as NonNullable<Scenario["diplomacy"]>;
    const friendly: Scenario = { ...scenario, diplomacy: { ...rules, trust: { ...rules.trust, rivals: [] } } };
    const trusted: GameState = {
      ...strong,
      diplomacy: { ...diplomacyOf(strong), trust: { entries: [], values: { [pairKey(republic, south)]: 90 } } }
    };
    expect(choosesWar(treatyViewFor(friendly, trusted, republic), crisis)).toBe(false);
  });

  it("plans the withdrawal in its turn's diplomacy at the deadline, unless access is assured", () => {
    const { crisis, scenario, state } = begun();
    const leavingIn = (planned: ReturnType<typeof planDiplomacy>): readonly string[] =>
      (planned.orders[republic] ?? [])
        .filter((order) => order.kind === "move" && order.from === rioja)
        .map((order) => (order as MoveOrder).unitId);
    // A person holds the place: an open draft is no assurance, so it leaves.
    const asOther = planDiplomacy(scenario, state, [republic], { [republic]: [] }, {}, rolls);
    expect(accessAssured(treatyViewFor(scenario, asOther.state, republic), crisis, [republic])).toBe(false);
    expect(leavingIn(asOther)).toEqual([unit("r1"), unit("r2")]);
    // The holder offered access itself: it stays, to be its guest.
    const signed: DiplomacyState["drafts"][number] = {
      author: south,
      clauses: [{ from: south, territoryIds: [rioja], to: republic, type: "passage" }],
      id: "south-1",
      lifetime: 2,
      marks: { [south]: "signed" },
      parties: [south, republic],
      revision: 1
    };
    const granted: GameState = { ...state, diplomacy: { ...diplomacyOf(state), drafts: [signed] } };
    expect(accessAssured(treatyViewFor(scenario, granted, republic), crisis, [republic])).toBe(true);
    expect(leavingIn(planDiplomacy(scenario, granted, [republic], { [republic]: [] }, {}, rolls))).toEqual([]);
  });

  it("does nothing before the deadline but draft", () => {
    const { scenario, state } = begun();
    const early: GameState = {
      ...state,
      diplomacy: {
        ...diplomacyOf(state),
        crises: (diplomacyOf(state).crises ?? []).map((entry) => ({ ...entry, deadlineTurn: state.turnNumber + 1 }))
      }
    };
    const planned = planDiplomacy(scenario, early, [republic], { [republic]: [] }, {}, rolls);
    expect((planned.orders[republic] ?? []).filter((order) => order.kind === "move")).toEqual([]);
  });
});

describe("a computer in a crisis with a friendly side", () => {
  /** North and South, not at war, take La Rioja from the Republic together; the South holds and the North is in a crisis. */
  const allied = (): {
    readonly crisis: Crisis;
    readonly rules: NonNullable<Scenario["ai"]["diplomacy"]>;
    readonly scenario: Scenario;
    readonly state: GameState;
  } => {
    const { scenario, state: drawn } = battlefield(
      spainM2(),
      [
        regiment("r1", "republic", "la-rioja"),
        regiment("n1", "north", "pais-vasco"),
        regiment("n2", "north", "pais-vasco"),
        ...["s1", "s2", "s3"].map((id) => regiment(id, "south", "castilla-y-leon"))
      ],
      { state: { diplomacy: diplomacy() } }
    );
    // Without partition the districts do not change hands, so they are set to follow the territory's control, as they would with it.
    const districts = new Set((scenario.index.subTerritoriesByTerritory.get(rioja) ?? []).map((sub): string => sub.id));
    const heldBy = (board: GameState, side: FactionId): GameState => ({
      ...board,
      control: { ...board.control, [rioja]: { factionId: side, kind: "controlled" } },
      subTerritories: Object.fromEntries(
        Object.entries(board.subTerritories).map(([id, sub]) => [
          id,
          districts.has(id) ? { ...sub, holder: side } : sub
        ])
      )
    });
    const after = play(
      scenario,
      heldBy(drawn, republic),
      [
        ...["n1", "n2"].map((id) => move("north", id, "pais-vasco", "la-rioja")),
        ...["s1", "s2", "s3"].map((id) => move("south", id, "castilla-y-leon", "la-rioja"))
      ],
      loadedDice([17])
    ).finalState;
    expect(after.control[rioja]).toEqual({ factionId: south, kind: "controlled" });
    const next: GameState = { ...heldBy(after, south), turnNumber: after.turnNumber + 1 };
    const [crisis] = openCrisesFor(next, north);
    const rules = scenario.ai.diplomacy;
    if (crisis === undefined || rules === undefined) throw new Error("Expected a crisis and computer diplomacy.");
    return { crisis, rules, scenario, state: next };
  };
  const lifetime = (scenario: Scenario, rules: NonNullable<Scenario["ai"]["diplomacy"]>): number =>
    Math.min(rules.drafting.lifetime, scenario.diplomacy?.limits.maxLifetime ?? rules.drafting.lifetime);
  const passageOf = (crisis: Crisis): Clause => ({
    from: crisis.holder,
    territoryIds: [crisis.territoryId],
    to: crisis.other,
    type: "passage"
  });

  it("as the holder, drafts the Military Access first among its drafts, signed", () => {
    const { crisis, rules, scenario, state } = allied();
    expect(crisis).toMatchObject({ holder: south, other: north, territoryId: rioja });
    const proposal = crisisProposal(
      treatyViewFor(scenario, state, south),
      rules,
      south,
      crisis,
      lifetime(scenario, rules),
      [south]
    );
    expect(proposal?.clauses).toEqual([passageOf(crisis)]);
    expect(checkDraftBody(scenario, state, south, proposal as DraftBody, new Set())).toBeUndefined();
    const drafted = draftForComputers({
      computers: [south],
      history: {},
      orders: {},
      random: (index) => seededRandom(index + 11),
      scenario,
      state
    });
    const first = diplomacyOf(drafted.state).drafts.find((draft) => draft.author === south);
    expect(first?.clauses).toEqual([passageOf(crisis)]);
    expect(first?.marks[south]).toBe("signed");
  });

  it("as the side that came in, asks the holder for it", () => {
    const { crisis, scenario, state } = allied();
    const drafted = draftForComputers({
      computers: [north],
      history: {},
      orders: {},
      random: (index) => seededRandom(index + 11),
      scenario,
      state
    });
    const first = diplomacyOf(drafted.state).drafts.find((draft) => draft.author === north);
    expect(first?.clauses[0]).toEqual(passageOf(crisis));
    expect(first?.parties).toEqual([north, south]);
  });

  it("stays at the deadline when a computer holder's estimate signs the access asked for, and leaves when a person holds", () => {
    const { crisis, rules, scenario, state } = allied();
    const view = treatyViewFor(scenario, state, north);
    const signing = accessBodies(view, rules, north, crisis, lifetime(scenario, rules)).find(
      (body) => verdictOf(scenario, estimateTreaty(view, south, body).score) === "sign"
    );
    if (signing === undefined) throw new Error("Expected an access the holder would sign.");
    const asked: GameState = {
      ...state,
      diplomacy: {
        ...diplomacyOf(state),
        drafts: [{ ...signing, author: north, id: "north-1", marks: { [north]: "signed" }, revision: 1 }]
      }
    };
    expect(accessAssured(treatyViewFor(scenario, asked, north), crisis, [north, south])).toBe(true);
    expect(accessAssured(treatyViewFor(scenario, asked, north), crisis, [north])).toBe(false);
  });
});

/** The territory ids these tests use, so a renamed map fails loudly. */
export const places: readonly TerritoryId[] = [rioja];
