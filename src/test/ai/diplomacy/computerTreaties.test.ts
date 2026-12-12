import { requireUnitDefinition } from "../../../main/engine/units/lookup";
import { beforeAll, describe, expect, it } from "vitest";
import { adviseComputer } from "../../../main/ai/diplomacy/advice";
import { answerUltimatum, credibility, yieldedTo } from "../../../main/ai/diplomacy/answer";
import { draftForComputers } from "../../../main/ai/diplomacy/draft";
import { armiesBeside, armiesThatReach, treatyViewFor } from "../../../main/ai/diplomacy/facts";
import { keepOrBreak } from "../../../main/ai/diplomacy/keep";
import { dutyMargin, scoreTreaty } from "../../../main/ai/diplomacy/score";
import { whatWouldItTake } from "../../../main/ai/diplomacy/suggest";
import { legalMoves } from "../../../main/ai/orders/move";
import { adviseOnDraft } from "../../../main/game/advice";
import { wouldBreach } from "../../../main/engine/diplomacy/breach";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import { incomeFor } from "../../../main/engine/economy/income";
import type {
  Clause,
  DraftBody,
  FactionId,
  GameState,
  MoveOrder,
  Order,
  UnitId,
  UnitState
} from "../../../main/engine/types";
import {
  headlineLine,
  loadAiDiplomacyWords,
  reasonLine,
  suggestionLine
} from "../../../main/presentation/diplomacy/aiReasonWords";
import { createLocalHost } from "../../../main/game/localHost";
import { createGame } from "../../../main/game/service";
import { seededEntropy } from "../../../sim/entropy";
import {
  board,
  body,
  europeScenario,
  f,
  funds,
  spainScenario,
  territoryId,
  transfer,
  viewOf,
  withPact,
  withRules
} from "./support";
import { withoutGoals } from "../../support/support";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/aiDiplomacy";

const spain = spainScenario();
const [republic, north, south] = [f("republic"), f("north"), f("south")];

/** The board with extra armies of `side` standing in `place`, `count` units of `strength` men each. */
function massed(state: GameState, side: FactionId, place: string, count: number, strength = 3000): GameState {
  const model = Object.values(state.units).find((unit) => unit.factionId === side) as UnitState;
  const definition = requireUnitDefinition(spain, state.raised, model.id);
  const units = { ...state.units };
  const raised = { ...state.raised };
  for (let i = 0; i < count; i += 1) {
    const id = `mass-${side}-${place}-${String(i)}` as UnitId;
    raised[id] = { factionId: side, fullStrength: definition.fullStrength, id, type: definition.type };
    units[id] = {
      ...model,
      id,
      strength,
      territoryId: territoryId(place)
    };
  }
  return { ...state, raised, units };
}

const ultimatum = (
  clause: Clause,
  threat: string,
  author: FactionId = north,
  target: FactionId = republic
): DraftBody & { readonly author: FactionId } => ({
  author,
  clauses: [clause],
  lifetime: 2,
  parties: [author, target],
  ultimatum: { orders: [], threat: territoryId(threat) }
});
const withEntries = (
  state: GameState,
  entries: readonly { readonly from: FactionId; readonly kind: "ultimatum" | "war"; readonly turn: number }[]
): GameState => ({
  ...state,
  diplomacy: {
    drafts: [],
    next: {},
    treaties: [],
    trust: {
      entries: entries.map((entry) => ({
        change: entry.kind === "war" ? 0 : -10,
        from: entry.from,
        kind: entry.kind,
        to: republic,
        turn: entry.turn
      })),
      values: {}
    }
  }
});

describe("an ultimatum is answered by what it risks, not by what it asks", () => {
  it("refuses to hand over its capital for a cheap threat on a border province", () => {
    // One 700-man unit beside Cantabria; the demand is Madrid.
    const small = massed({ ...board(spain), turnNumber: 1 }, north, "cantabria", 1, 700);
    const view = viewOf(spain, small, republic);
    const answer = answerUltimatum(
      view,
      republic,
      ultimatum({ from: republic, territoryId: territoryId("madrid"), to: north, type: "hand-ground" }, "cantabria")
    );
    expect(answer.sign).toBe("refuse");
    expect(answer.score.reasons.some((reason) => reason.code === "veto-keep")).toBe(true);
    // Even the strongest army does not buy Madrid: it is a veto, not a price.
    const huge = massed(small, north, "cantabria", 30);
    expect(
      answerUltimatum(
        viewOf(spain, huge, republic),
        republic,
        ultimatum({ from: republic, territoryId: territoryId("madrid"), to: north, type: "hand-ground" }, "cantabria")
      ).sign
    ).toBe("refuse");
  });

  it("scores what is demanded at its full value, whatever is threatened", () => {
    const state = massed({ ...board(spain), turnNumber: 4 }, north, "cantabria", 8);
    const view = viewOf(spain, state, republic);
    const ground = answerUltimatum(
      view,
      republic,
      ultimatum({ from: republic, territoryId: territoryId("cantabria"), to: north, type: "hand-ground" }, "cantabria")
    );
    const money = answerUltimatum(view, republic, ultimatum(transfer(republic, north, 3), "cantabria"));
    const cost = (reasons: readonly { readonly code: string; readonly amount: number }[]): number =>
      reasons
        .filter((reason) => reason.code === "clause" || reason.code === "want")
        .reduce((sum, reason) => sum + reason.amount, 0);
    expect(cost(ground.score.reasons)).toBeLessThan(cost(money.score.reasons));
    expect(money.score.reasons.some((reason) => reason.code === "war-avoided")).toBe(true);
  });

  it("caps the war it fears, and does not treat one more unit as certain", () => {
    const start = { ...board(spain), turnNumber: 4 };
    const believed = (units: number, strength: number) =>
      credibility(
        viewOf(spain, units === 0 ? start : massed(start, south, "cantabria", units, strength), republic),
        south,
        republic,
        territoryId("cantabria")
      );
    const [none, one, some, many] = [believed(0, 0), believed(1, 700), believed(1, 3000), believed(60, 3000)];
    expect(none).toBeLessThan(one);
    expect(one).toBeLessThan(some);
    expect(some).toBeLessThan(many);
    expect(many).toBeLessThanOrEqual(spain.ai.diplomacy!.ultimatum.credibilityCap + 1e-9);
    expect(one).toBeLessThan(0.3);
  });

  it("can still yield a worthless border province to a strong army", () => {
    const state = { ...board(spain), turnNumber: 4 };
    const poor = [...spain.index.territories.keys()].find((id) => {
      const control = state.control[id];
      const entry = spain.index.factions.get(republic)!;
      return (
        control?.kind === "controlled" &&
        control.factionId === republic &&
        !entry.objectiveTerritoryIds.includes(id) &&
        entry.seatTerritoryId !== id &&
        incomeFor(spain, state, republic).subTerritoryIds.length >= 0
      );
    }) as string;
    const strong = massed(state, north, poor, 20);
    const view = viewOf(spain, strong, republic);
    const answer = answerUltimatum(view, republic, ultimatum(transfer(republic, north, 1), poor));
    expect(answer.sign).toBe("sign");
    expect(answer.score.reasons.some((reason) => reason.code === "veto-keep")).toBe(false);
  });

  it("ends the one-Funds extortion in a refusal that says why, and does so for demanders that alternate", () => {
    const state = massed({ ...board(spain), turnNumber: 8 }, north, "cantabria", 20);
    const asks = (count: number): readonly string[] => {
      const entries = Array.from({ length: count }, (_, i) => ({
        from: north,
        kind: "ultimatum" as const,
        turn: 7 - i
      }));
      const answer = answerUltimatum(
        viewOf(spain, withEntries(state, entries), republic),
        republic,
        ultimatum(transfer(republic, north, 1), "cantabria")
      );
      return [
        answer.sign,
        ...answer.score.reasons
          .filter((reason) => reason.code === "repeat-refuse" || reason.code === "repeat-demand")
          .map((reason) => reason.code)
      ];
    };
    const outcomes = [0, 1, 2, 3, 4, 5, 6].map((count) => asks(count)[0]);
    expect(outcomes[0]).toBe("sign");
    expect(outcomes.at(-1)).toBe("refuse");
    expect(outcomes.slice(outcomes.indexOf("refuse"))).not.toContain("sign");
    expect(asks(3)).toContain("repeat-refuse");
    // North and south take turns: neither reaches the line alone, but the tally of what it gave in does.
    const alternating = [
      { from: north, kind: "ultimatum" as const, turn: 7 },
      { from: south, kind: "ultimatum" as const, turn: 6 },
      { from: north, kind: "ultimatum" as const, turn: 5 },
      { from: south, kind: "ultimatum" as const, turn: 4 }
    ];
    const view = viewOf(spain, withEntries(state, alternating), republic);
    expect(yieldedTo(view, north, republic, 10)).toBe(2);
    expect(yieldedTo(view, undefined, republic, 10)).toBe(4);
    expect(answerUltimatum(view, republic, ultimatum(transfer(republic, north, 1), "cantabria")).sign).toBe("refuse");
    expect(answerUltimatum(view, republic, ultimatum(transfer(republic, south, 1), "cantabria", south)).sign).toBe(
      "refuse"
    );
  });

  it("does not count a refusal as a yield when war was already declared", () => {
    const state = {
      ...withEntries({ ...board(spain), turnNumber: 8 }, [
        { from: north, kind: "ultimatum", turn: 7 },
        { from: north, kind: "ultimatum", turn: 6 }
      ])
    };
    expect(yieldedTo(viewOf(spain, state, republic), north, republic, 10)).toBe(2);
    const atWar = { ...state, diplomacy: { ...diplomacyOf(state), wars: [[north, republic]] as never } };
    expect(yieldedTo(viewOf(spain, atWar, republic), north, republic, 10)).toBe(0);
  });

  it("will not let the receiver reach the victory threshold, or cross its seat", () => {
    // The share rule's threshold (Spain's own goal is tested in goals/goalsAi.test.ts).
    const spain = withoutGoals(spainScenario());
    const state = board(spain);
    const need = Math.ceil(
      [...spain.index.territories.values()].filter((entry) => entry.countsForVictory).length *
        spain.victory.territoryShare
    );
    const mine = [...spain.index.territories.keys()].filter(
      (id) =>
        state.control[id]?.kind === "controlled" &&
        (state.control[id] as { factionId: FactionId }).factionId === republic
    );
    const near = giveCount(state, north, need - 1);
    const view = viewOf(spain, near, republic);
    const handing = mine.find(
      (id) =>
        !spain.index.factions.get(republic)!.objectiveTerritoryIds.includes(id) &&
        spain.index.territories.get(territoryId(id))?.countsForVictory === true
    );
    if (handing !== undefined) {
      const result = scoreTreaty(
        view,
        republic,
        body([republic, north], [{ from: republic, territoryId: territoryId(handing), to: north, type: "hand-ground" }])
      );
      expect(result.reasons.some((reason) => reason.code === "veto-victory" || reason.code === "veto-keep")).toBe(true);
    }
    const passage = scoreTreaty(
      viewOf(spain, state, republic),
      republic,
      body([republic, north], [{ from: republic, to: north, type: "passage" }])
    );
    // Access covers every territory it holds: never given to a side it counts an enemy (Spain starts at war).
    expect(passage.reasons.some((reason) => reason.code === "veto-keep")).toBe(true);
  });
});

function giveCount(state: GameState, side: FactionId, count: number): GameState {
  const control = { ...state.control };
  let held = Object.values(control).filter((entry) => entry.kind === "controlled" && entry.factionId === side).length;
  for (const id of Object.keys(control)) {
    if (held >= count) break;
    const entry = control[id as never];
    if (
      entry?.kind === "controlled" &&
      entry.factionId !== side &&
      spain.index.territories.get(id as never)?.countsForVictory === true
    ) {
      control[id as never] = { factionId: side, kind: "controlled" } as never;
      held += 1;
    }
  }
  return { ...state, control };
}

describe("a secret pact is never named", () => {
  const secret = (state: GameState): GameState => {
    const made = withPact(state, [north, south]);
    return {
      ...made,
      diplomacy: {
        ...diplomacyOf(made),
        pacts: diplomacyOf(made).pacts!.map((pact) => ({ ...pact, secret: true as const }))
      }
    };
  };
  const target = [...spain.index.territories.keys()].find(
    (id) =>
      board(spain).control[id]?.kind === "controlled" &&
      (board(spain).control[id] as { factionId: FactionId }).factionId === south
  ) as string;
  const attack: DraftBody = {
    clauses: [{ attackers: [north, republic], territoryId: territoryId(target), turn: 2, type: "joint-attack" }],
    lifetime: 4,
    parties: [north, republic]
  };
  beforeAll(async () => {
    await loadAiDiplomacyWords();
  });

  it("gives a refusal with no side on it, and a plain line, for a secret pact; and names a public one", () => {
    const hidden = scoreTreaty(viewOf(spain, secret(board(spain)), north), north, attack);
    const veto = hidden.reasons.find((reason) => reason.code === "veto-pact");
    expect(veto).toBeDefined();
    expect(veto?.side).toBeUndefined();
    expect(reasonLine({ scenario: spain, you: republic }, veto!)).toBe(t("aiDiplomacy.private"));
    expect(veto?.private).toBe(true);
    const open = scoreTreaty(viewOf(spain, withPact(board(spain), [north, south]), north), north, attack);
    expect(open.reasons.find((reason) => reason.code === "veto-pact")?.side).toBe(south);
  });

  it("shows no trace of it in a reason, a suggestion or a word, from the host's advice or from what it would take", () => {
    const state = secret(board(spain));
    const advice = adviseComputer(spain, state, north, attack, republic);
    const view = treatyViewFor(spain, state, north);
    const everything =
      JSON.stringify([advice.reasons, whatWouldItTake(view, north, attack, { asker: republic })]) +
      advice.reasons.map((reason) => reasonLine({ scenario: spain, you: republic }, reason)).join(" ") +
      headlineLine({ scenario: spain, you: republic }, advice.reasons) +
      whatWouldItTake(view, north, attack, { asker: republic })
        .map((suggestion) => suggestionLine({ scenario: spain, you: republic }, suggestion))
        .join(" ");
    expect(everything).not.toContain(south);
    expect(everything).not.toContain("Southern");
    expect(JSON.stringify(advice)).not.toContain('"p1"');
  });
});

describe("duties it cannot keep", () => {
  it("does not take a joint attack or a defensive pact without armies to carry them out", () => {
    const state = board(spain);
    // South has no army that can march into the republic's ground.
    const view = viewOf(spain, state, south);
    const ground = [...spain.index.territories.keys()].find(
      (id) => armiesThatReach(view, south, territoryId(id)) < dutyMargin
    ) as string;
    const joint = scoreTreaty(
      view,
      south,
      body(
        [south, north],
        [{ attackers: [south, north], territoryId: territoryId(ground), turn: 2, type: "joint-attack" }]
      )
    );
    expect(joint.reasons.some((reason) => reason.code === "veto-duty")).toBe(true);
    const defensive = scoreTreaty(
      view,
      south,
      body([south, north], [{ members: [south, north], pact: "defensive", type: "non-aggression" }])
    );
    expect(defensive.reasons.some((reason) => reason.code === "veto-duty")).toBe(
      armiesBeside(view, south, [south, north]) < dutyMargin
    );
    // With armies beside the other's ground the duty is one it can keep.
    expect(
      scoreTreaty(
        view,
        south,
        body([south, republic], [{ members: [south, republic], pact: "defensive", type: "non-aggression" }])
      ).reasons.some((reason) => reason.code === "veto-duty")
    ).toBe(false);
    expect(dutyMargin).toBe(2);
    expect(reasonLine({ scenario: spain }, { amount: -100, code: "veto-duty" })).toBe(t("aiDiplomacy.duty"));
  });

  /** The Republic holds two pacts that each owe an attack, and has one army that can carry either out. */
  function owing(): { readonly state: GameState; readonly targets: readonly [string, string] } {
    const start: GameState = { ...board(spain), turnNumber: 3 };
    const unit = Object.values(start.units).find(
      (candidate) =>
        candidate.factionId === republic &&
        legalMoves(spain, start, candidate).some(
          (move) =>
            start.control[move.to]?.kind === "controlled" &&
            (start.control[move.to] as { factionId: FactionId }).factionId === north
        )
    ) as UnitState;
    const targets = legalMoves(spain, start, unit)
      .filter(
        (move) =>
          start.control[move.to]?.kind === "controlled" &&
          (start.control[move.to] as { factionId: FactionId }).factionId === north
      )
      .map((move) => move.to as string);
    const only = {
      ...start,
      units: Object.fromEntries(
        Object.entries(start.units).filter(([, other]) => other.factionId !== republic || other.id === unit.id)
      )
    } as GameState;
    return { state: only, targets: [targets[0] as string, targets[1] ?? (targets[0] as string)] };
  }
  const pactFor = (id: string, target: string) => ({
    endTurn: 9,
    id,
    members: [republic, south],
    signedTurn: 1,
    target: { territoryId: territoryId(target), turn: 3 },
    treatyId: `${id}-t`,
    type: "aggression" as const
  });
  const treatyFor = (id: string, target: string) => ({
    author: republic,
    clauses: [
      { attackers: [republic, south], territoryId: territoryId(target), turn: 3, type: "joint-attack" as const }
    ],
    endTurn: 9,
    id: `${id}-t`,
    parties: [republic, south],
    signedTurn: 1
  });

  it("gives one army one duty: the second duty is a break, not a second 'kept'", () => {
    const { state, targets } = owing();
    const two = {
      ...state,
      diplomacy: {
        drafts: [],
        next: {},
        pacts: [pactFor("a", targets[0]), pactFor("b", targets[1])],
        treaties: [treatyFor("a", targets[0]), treatyFor("b", targets[1])]
      }
    };
    const result = keepOrBreak(spain, two, republic, [], () => 0.5);
    const kinds = result.records.map((record) => record.kind);
    expect(kinds.filter((kind) => kind === "kept")).toHaveLength(1);
    expect(kinds.filter((kind) => kind === "broke")).toHaveLength(1);
    expect(result.orders.filter((order) => order.kind === "move")).toHaveLength(1);
  });

  it("does not take the army that is already keeping another promise", () => {
    const start: GameState = { ...board(spain), turnNumber: 3 };
    const only = {
      ...start,
      units: Object.fromEntries(
        Object.entries(start.units).filter(
          ([, unit]) => unit.factionId !== republic || unit.id === ("rep-wad-ras-1" as never)
        )
      )
    } as GameState;
    const [a, b] = ["castilla-y-leon", "aragon"];
    const two = {
      ...only,
      diplomacy: {
        drafts: [],
        next: {},
        pacts: [pactFor("a", a), pactFor("b", b)],
        treaties: [treatyFor("a", a), treatyFor("b", b)]
      }
    };
    const army = two.units["rep-wad-ras-1" as never] as UnitState;
    const keepsA = legalMoves(spain, two, army).find((move) => move.to === territoryId(a)) as MoveOrder;
    expect(wouldBreach(two, spain, republic, [keepsA]).map((breach) => breach.ref)).toEqual(["b"]);
    const result = keepOrBreak(spain, two, republic, [keepsA], () => 0.5);
    // The duty to B is not taken at A's cost: B is recorded as broken, A still stands, and nothing else is missed.
    expect(result.records.find((record) => record.ref === "b")?.kind).toBe("broke");
    expect(result.orders).toEqual([keepsA]);
    expect(wouldBreach(two, spain, republic, result.orders).filter((breach) => breach.ref === "a")).toEqual([]);
  });

  it("does not keep one promise by breaking another", () => {
    const { state, targets } = owing();
    // The ground it is owed to attack is held by a side it shares a pact with.
    const pacted = withPact(
      {
        ...state,
        diplomacy: { drafts: [], next: {}, pacts: [pactFor("a", targets[0])], treaties: [treatyFor("a", targets[0])] }
      },
      [republic, north],
      "non-aggression",
      "peace"
    );
    const result = keepOrBreak(spain, pacted, republic, [], () => 0.5);
    expect(result.orders.filter((order) => order.kind === "move" && order.to === territoryId(targets[0]))).toHaveLength(
      0
    );
    expect(result.records.find((record) => record.ref === "a")?.kind).toBe("broke");
  });
});

describe("ultimatums at one target", () => {
  it("sends none to a side that has one open from anyone", () => {
    const base = { ...board(spain), turnNumber: 6 };
    const grown = {
      ...base,
      units: Object.fromEntries(
        Object.entries(base.units).map(([id, unit]) => [
          id,
          unit.factionId === north ? { ...unit, strength: unit.strength * 4 } : unit
        ])
      )
    } as GameState;
    const place = [...spain.index.territories.keys()].find(
      (id) =>
        grown.control[id]?.kind === "controlled" &&
        (grown.control[id] as { factionId: FactionId }).factionId === republic &&
        Object.values(grown.units).some(
          (unit) => unit.factionId === north && legalMoves(spain, grown, unit).some((move) => move.to === id)
        )
    ) as string;
    const orders: Order[] = Object.values(grown.units)
      .filter((unit) => unit.factionId === north)
      .flatMap((unit) =>
        legalMoves(spain, grown, unit)
          .filter((move) => move.to === place)
          .slice(0, 1)
      );
    const run = (state: GameState) =>
      draftForComputers({
        computers: [north],
        history: {},
        orders: { [north]: orders },
        random: () => () => 0,
        scenario: spain,
        state
      });
    expect(diplomacyOf(run(grown).state).drafts.filter((entry) => entry.ultimatum !== undefined)).toHaveLength(1);
    // The south already has an ultimatum open against the republic.
    const open = createDraft(spain, grown, south, {
      clauses: [transfer(republic, south, 1)],
      lifetime: 2,
      parties: [south, republic],
      ultimatum: { orders: [], threat: territoryId(place) }
    });
    if (!open.ok) throw new Error(JSON.stringify(open.refusal));
    expect(
      diplomacyOf(run(open.state).state).drafts.filter(
        (entry) => entry.ultimatum !== undefined && entry.author === north
      )
    ).toHaveLength(0);
    expect(orders.length).toBeGreaterThan(0);
    expect((orders[0] as MoveOrder).kind).toBe("move");
  });
});

describe("the host's advice", () => {
  const record = createGame(
    spain,
    {
      gameId: "g" as never,
      scenarioVersion: "",
      seats: {
        [republic]: { kind: "human", playerId: "p" as never },
        [north]: { kind: "computer" },
        [south]: { kind: "computer" }
      },
      timerMinutes: 0
    },
    0,
    seededEntropy(1)()
  );
  const secretPact = (state: GameState): GameState => {
    const made = withPact(state, [north, south]);
    return {
      ...made,
      diplomacy: {
        ...diplomacyOf(made),
        pacts: diplomacyOf(made).pacts!.map((pact) => ({ ...pact, secret: true as const }))
      }
    };
  };
  const advised = (rec: typeof record, asker: FactionId, draft: DraftBody) => {
    const reply = adviseOnDraft(spain, rec, asker, draft);
    if (!reply.ok) throw new Error(JSON.stringify(reply.refusal));
    return reply.advice;
  };

  it("answers for each computer party from its own view, as a band and public reasons with no number", () => {
    const draft = body(
      [republic, north, south],
      [{ a: republic, b: north, type: "trade-agreement" }, transfer(south, republic, 1)]
    );
    const advice = advised(record, republic, draft);
    expect(advice.map((entry) => entry.faction)).toEqual([north, south]);
    for (const entry of advice) {
      const inside = adviseComputer(spain, record.state, entry.faction, draft, republic);
      expect(entry.verdict).toBe(inside.verdict);
      expect(JSON.stringify(entry)).not.toMatch(/"score"/u);
      for (const reason of entry.reasons) expect(Math.abs(reason.amount)).toBe(1);
    }
    expect(
      advised(record, republic, body([republic, north], [transfer(republic, north, 1)])).map((entry) => entry.faction)
    ).toEqual([north]);
  });

  it("is the same, byte for byte, with or without a secret pact, its own secret treaty or its planned orders", () => {
    const target = [...spain.index.territories.keys()].find(
      (id) =>
        record.state.control[id]?.kind === "controlled" &&
        (record.state.control[id] as { factionId: FactionId }).factionId === south
    ) as string;
    const ceuta = territoryId("ceuta");
    const drafts: DraftBody[] = [
      body(
        [north, republic],
        [{ attackers: [north, republic], territoryId: territoryId(target), turn: 2, type: "joint-attack" }]
      ),
      body(
        [north, republic],
        [
          {
            action: { kind: "attack", territoryId: ceuta },
            actor: north,
            amount: 2,
            payer: republic,
            resourceId: funds,
            turn: 2,
            type: "act-for-me"
          }
        ]
      ),
      body(
        [north, republic],
        [
          {
            action: { kind: "raid", territoryId: territoryId("melilla") },
            actor: north,
            amount: 2,
            payer: republic,
            resourceId: funds,
            turn: 2,
            type: "act-for-me"
          }
        ]
      ),
      body([north, republic], [transfer(republic, north, 1)])
    ];
    const secretTreaty = (state: GameState): GameState => ({
      ...state,
      diplomacy: {
        ...diplomacyOf(state),
        treaties: [
          ...diplomacyOf(state).treaties,
          {
            author: north,
            clauses: [{ members: [north, south], secret: true as const, type: "non-aggression" as const }],
            endTurn: 9,
            id: "s",
            parties: [north, south],
            signedTurn: 0
          }
        ]
      }
    });
    const withOrders = { ...record, orders: { ...record.orders, [north]: { ended: true, orders: [], revision: 1 } } };
    for (const draft of drafts) {
      const plain = JSON.stringify(advised(record, republic, draft));
      expect(
        JSON.stringify(advised({ ...record, state: secretPact(record.state) }, republic, draft)),
        "a secret pact"
      ).toBe(plain);
      expect(
        JSON.stringify(advised({ ...record, state: secretTreaty(record.state) }, republic, draft)),
        "its own secret treaty"
      ).toBe(plain);
      expect(JSON.stringify(advised(withOrders, republic, draft)), "its planned orders").toBe(plain);
    }
  });

  it("gives one generic reason where only what the computer knows makes it refuse, and shows the same for any third side", () => {
    const target = [...spain.index.territories.keys()].find(
      (id) =>
        record.state.control[id]?.kind === "controlled" &&
        (record.state.control[id] as { factionId: FactionId }).factionId === south
    ) as string;
    const rich = massed(massed(record.state, north, target, 4), republic, target, 4);
    const attack = body(
      [north, republic],
      [{ attackers: [north, republic], territoryId: territoryId(target), turn: 2, type: "joint-attack" }]
    );
    const clear = advised({ ...record, state: rich }, republic, attack)[0]!;
    const secret = advised({ ...record, state: secretPact(rich) }, republic, attack)[0]!;
    if (clear.verdict === "sign") {
      expect(secret.verdict).not.toBe("sign");
      expect(secret.reasons.filter((reason) => reason.code === "private")).toHaveLength(1);
      expect(JSON.stringify(secret)).not.toContain("veto-pact");
    } else expect(secret).toEqual(clear);
    expect(reasonLine({ scenario: spain }, { amount: -1, code: "private" })).toBe(t("aiDiplomacy.private"));
  });

  it("refuses a body that was never a draft of the asker, with a plain code and no advice", () => {
    const ask = (rec: typeof record, asker: FactionId, draft: DraftBody) => adviseOnDraft(spain, rec, asker, draft);
    const fine = body([republic, north], [transfer(republic, north, 1)]);
    expect(ask(record, f("nobody"), fine)).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
    expect(ask(record, north, fine)).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
    expect(ask(record, republic, body([north, south], [transfer(north, south, 1)]))).toEqual({
      ok: false,
      refusal: { code: "not-a-party" }
    });
    expect(
      ask(
        { ...record, orders: { ...record.orders, [republic]: { ended: true, orders: [], revision: 1 } } },
        republic,
        fine
      )
    ).toEqual({ ok: false, refusal: { code: "turn-ended" } });
    const refused = ask(record, republic, {
      ...fine,
      clauses: Array.from({ length: 200 }, () => transfer(republic, north, 1))
    });
    expect(refused.ok).toBe(false);
    // A lifetime that would run the process out of memory is refused before any work, and suggests nothing.
    const huge = ask(record, republic, { ...fine, lifetime: 1e9 });
    expect(huge).toEqual({
      ok: false,
      refusal: { code: "lifetime-out-of-range", max: spain.diplomacy!.limits.maxLifetime }
    });
    expect(whatWouldItTake(treatyViewFor(spain, record.state, north), north, { ...fine, lifetime: 1e9 })).toEqual([]);
    expect(
      whatWouldItTake(treatyViewFor(spain, record.state, north), north, {
        ...fine,
        clauses: Array.from({ length: 200 }, () => transfer(republic, north, 1))
      })
    ).toEqual([]);
  });

  it("is on the local host: only the seat whose turn screen is open may ask", async () => {
    const host = createLocalHost({ entropy: seededEntropy(1), scenario: () => ({ scenario: spain, version: "" }) });
    const draft = body([republic, north], [transfer(republic, north, 1)]);
    expect(await host.advise(republic, draft)).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
    // The one person at the device has their seat open from the start; with a second person, it stays closed until handed over.
    host.adopt(record);
    expect((await host.advise(republic, draft)).ok).toBe(true);
    host.adopt({ ...record, seats: { ...record.seats, [north]: { kind: "human", playerId: "someone" as never } } });
    expect(await host.advise(republic, draft)).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
    host.adopt(record, republic);
    const reply = await host.advise(republic, draft);
    expect(reply.ok && reply.advice.map((entry) => entry.faction)).toEqual([north]);
  });
});

describe("a poor computer does not sign what it cannot pay", () => {
  it("vetoes a demand its own treasury cannot meet, in public words", () => {
    const state = {
      ...massed({ ...board(spain), turnNumber: 4 }, north, "cantabria", 20),
      treasuries: { ...board(spain).treasuries, [republic]: { funds: 3 } }
    };
    const answer = answerUltimatum(
      viewOf(spain, state, republic),
      republic,
      ultimatum(transfer(republic, north, 10), "cantabria")
    );
    expect(answer.sign).toBe("refuse");
    const poor = answer.score.reasons.find((reason) => reason.code === "veto-poor");
    expect(poor?.private).toBeUndefined();
    expect(reasonLine({ scenario: spain }, poor!)).toBe(t("aiDiplomacy.poor"));
    const rich = { ...state, treasuries: { ...state.treasuries, [republic]: { funds: 30 } } };
    expect(
      answerUltimatum(
        viewOf(spain, rich, republic),
        republic,
        ultimatum(transfer(republic, north, 10), "cantabria")
      ).score.reasons.some((reason) => reason.code === "veto-poor")
    ).toBe(false);
  });
});

describe("pinned: what the first round of tests missed", () => {
  it("refuses outright after twice the yes answers to all sides together, even where each side alone is below the line", () => {
    const europe = europeScenario();
    const me = f("austria");
    const flat = withRules(europe, (rules) => ({ ...rules, ultimatum: { ...rules.ultimatum, repeatPenalty: 0 } }));
    const senders = ["france", "russia", "prussia", "united-kingdom", "sweden", "spain"].map(f);
    const state: GameState = {
      ...board(flat),
      turnNumber: 8,
      diplomacy: {
        drafts: [],
        next: {},
        treaties: [],
        trust: {
          entries: senders.map((from, i) => ({ change: -10, from, kind: "ultimatum" as const, to: me, turn: 7 - i })),
          values: {}
        }
      }
    };
    const ask = {
      ...ultimatum(transfer(f("russia"), me, 2), "bohemia", f("prussia"), me),
      parties: [f("prussia"), me]
    };
    const view = treatyViewFor(flat, state, me);
    expect(yieldedTo(view, f("prussia"), me, 10)).toBe(1);
    const answer = answerUltimatum(view, me, ask);
    expect(answer.score.reasons.some((reason) => reason.code === "repeat-refuse")).toBe(true);
    const fewer = {
      ...state,
      diplomacy: {
        ...diplomacyOf(state),
        trust: { entries: diplomacyOf(state).trust!.entries.slice(0, 5), values: {} }
      }
    };
    expect(
      answerUltimatum(treatyViewFor(flat, fewer, me), me, ask).score.reasons.some(
        (reason) => reason.code === "repeat-refuse"
      )
    ).toBe(false);
  });

  it("counts a side's treaties by what the drafter can see, never by the other computer's own view", () => {
    const secret = (id: string) => ({
      author: north,
      clauses: [{ members: [north, south], secret: true as const, type: "non-aggression" as const }],
      endTurn: 9,
      id,
      parties: [north, south],
      signedTurn: 0
    });
    const state: GameState = {
      ...board(spain),
      diplomacy: { drafts: [], next: {}, treaties: [secret("a"), secret("b"), secret("c")] }
    };
    const eager = withRules(spain, (rules) => ({ ...rules, drafting: { ...rules.drafting, minScore: 1 } }));
    const run = draftForComputers({
      computers: [republic],
      history: {},
      orders: {},
      random: () => () => 0.9,
      scenario: eager,
      state
    });
    expect(
      diplomacyOf(run.state).drafts.some((draft) => draft.author === republic && draft.parties.includes(north))
    ).toBe(true);
  });
});
