import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { diplomacyOf } from "../../main/engine/diplomacy/state";
import type { Clause, FactionId, TurnOutcome } from "../../main/engine/types";
import { builtInSources } from "../../main/scenarios/builtInSources";
import { createScenarioRegistry } from "../../main/scenarios/registry";
import { parseCommand, submissionLimits } from "../../main/game/commandSchema";
import { playerView } from "../../main/game/projection";
import { applyCommand, createGame, drawEntropy } from "../../main/game/service";
import type { GameCommand, GameId, GameRecord, PlayerId, Seat } from "../../main/game/types";
import { seededEntropy } from "../../sim/entropy";
import { body, funds, north, republic, south, transfer, world } from "./fixture";

const scenario = world();
const [ana, ben] = ["ana" as PlayerId, "ben" as PlayerId];
const human = (playerId: PlayerId): Seat => ({ kind: "human", playerId });

function game(): GameRecord {
  return createGame(
    scenario,
    {
      gameId: "g" as GameId,
      scenarioVersion: "v",
      seats: { [republic]: human(ana), [north]: human(ben), [south]: { kind: "computer" } },
      timerMinutes: 0
    },
    0,
    seededEntropy(1)()
  );
}

const entropy = () => drawEntropy(seededEntropy(2));
const turnOf = (record: GameRecord): number => record.state.turnNumber;
const draft = (
  record: GameRecord,
  factionId: FactionId,
  draftBody: ReturnType<typeof body>,
  draftId?: string
): GameCommand => ({
  body: draftBody,
  ...(draftId === undefined
    ? {}
    : { draftId, revision: draftsOf(record).find((entry) => entry.id === draftId)?.revision ?? 1 }),
  factionId,
  kind: "draft-treaty",
  turnNumber: turnOf(record)
});
const mark = (
  record: GameRecord,
  factionId: FactionId,
  draftId: string,
  markName: "abandoned" | "refused" | "signed"
): GameCommand => ({
  draftId,
  factionId,
  kind: "mark-treaty",
  mark: markName,
  revision: draftsOf(record).find((entry) => entry.id === draftId)?.revision ?? 1,
  turnNumber: turnOf(record)
});

function run(record: GameRecord, player: PlayerId, command: GameCommand): GameRecord {
  const result = applyCommand(scenario, record, player, command, 0, entropy());
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.refusal)}`);
  return result.record;
}

function codeOf(record: GameRecord, player: PlayerId, command: GameCommand): string {
  const result = applyCommand(scenario, record, player, command, 0, entropy());
  return result.ok
    ? "accepted"
    : result.refusal.code === "bad-treaty"
      ? `bad-treaty:${result.refusal.refusal.code}`
      : result.refusal.code;
}

const draftsOf = (record: GameRecord) => diplomacyOf(record.state).drafts;
const secretNote = { members: [republic, north], secret: true, type: "non-aggression" } as const satisfies Clause;
const openNote = { a: republic, b: north, type: "trade-agreement" } as const satisfies Clause;

describe("treaty commands and who may send them", () => {
  it("lets a seat's player draft, amend, mark and abandon, on the board being planned", () => {
    let record = run(game(), ana, draft(game(), republic, body([republic, north], [transfer(republic, north, 5)])));
    const [first] = draftsOf(record);
    expect(first).toMatchObject({ author: republic, id: "republic-1", marks: {} });
    record = run(
      record,
      ben,
      draft(record, north, body([republic, north], [transfer(republic, north, 3)]), "republic-1")
    );
    record = run(record, ana, mark(record, republic, "republic-1", "signed"));
    expect(draftsOf(record)[0]?.marks).toEqual({ [republic]: "signed" });
    record = run(record, ana, {
      draftId: "republic-1",
      factionId: republic,
      kind: "abandon-treaty",
      turnNumber: turnOf(record)
    });
    expect(draftsOf(record)).toEqual([]);
  });

  it("refuses a forged draft or mark: another side's seat, a party the sender is not, a stranger's draft", () => {
    const record = game();
    const one = body([republic, north], [transfer(republic, north, 5)]);
    expect(codeOf(record, ana, draft(record, north, one))).toBe("not-your-seat");
    expect(codeOf(record, ana, draft(record, republic, body([north, south], [transfer(north, south, 1)])))).toBe(
      "bad-treaty:not-a-party"
    );
    const made = run(record, ana, draft(record, republic, body([republic, south], [transfer(republic, south, 1)])));
    expect(codeOf(made, ben, mark(made, north, "republic-1", "signed"))).toBe("bad-treaty:draft-unknown");
    expect(codeOf(made, ana, mark(made, north, "republic-1", "signed"))).toBe("not-your-seat");
    expect(
      codeOf(made, ben, { draftId: "republic-1", factionId: north, kind: "abandon-treaty", turnNumber: turnOf(made) })
    ).toBe("bad-treaty:draft-unknown");
    expect(codeOf(made, ana, mark(made, republic, "republic-1", "maybe" as never))).toBe("bad-treaty:mark-unknown");
  });

  it("refuses a clause that gives away what the sender does not hold, and one of the wrong size", () => {
    const record = game();
    const code = (clauses: Clause[]) => codeOf(record, ana, draft(record, republic, body([republic, north], clauses)));
    expect(code([transfer(republic, north, 90)])).toBe("bad-treaty:payment-not-affordable");
    const northern = scenario.index.subTerritoriesByTerritory.get("castilla-y-leon" as never)![0]!.id;
    expect(
      code([
        {
          from: republic,
          subTerritoryId: northern,
          territoryId: "castilla-y-leon" as never,
          to: north,
          type: "hand-ground"
        }
      ])
    ).toBe("bad-treaty:ground-not-held");
    expect(code([{ from: republic, itemId: "anti-tank-guns", to: north, type: "give-item" }])).toBe(
      "bad-treaty:item-not-held"
    );
    expect(code([{ from: republic, territoryId: "madrid" as never, to: north, type: "hand-ground" }])).toBe(
      "bad-treaty:unknown-territory"
    );
    expect(code([{ from: republic, territoryIds: ["castilla-y-leon" as never], to: north, type: "passage" }])).toBe(
      "bad-treaty:passage-not-held"
    );
    expect(code(Array.from({ length: 5 }, () => transfer(republic, north, 1)))).toBe("bad-treaty:too-many-clauses");
    expect(code([])).toBe("bad-treaty:draft-without-clauses");
  });

  it("closes treaty commands for a seat whose turn has ended, and for the wrong turn", () => {
    const record = run(game(), ana, draft(game(), republic, body([republic, north], [transfer(republic, north, 5)])));
    const ended = run(record, ana, {
      factionId: republic,
      kind: "end-turn",
      orders: [],
      revision: 1,
      turnNumber: turnOf(record)
    });
    expect(codeOf(ended, ana, mark(ended, republic, "republic-1", "signed"))).toBe("turn-ended");
    expect(codeOf(ended, ana, draft(ended, republic, body([republic, north], [transfer(republic, north, 1)])))).toBe(
      "turn-ended"
    );
    expect(codeOf(record, ana, { ...mark(record, republic, "republic-1", "signed"), turnNumber: 7 })).toBe(
      "wrong-turn"
    );
  });

  it("locks a draft once another person has ended their turn, but not for a computer's seat", () => {
    let record = run(game(), ana, draft(game(), republic, body([republic, north], [transfer(republic, north, 5)])));
    record = run(record, ben, {
      factionId: north,
      kind: "end-turn",
      orders: [],
      revision: 1,
      turnNumber: turnOf(record)
    });
    expect(
      codeOf(
        record,
        ana,
        draft(record, republic, body([republic, north], [transfer(republic, north, 4)]), "republic-1")
      )
    ).toBe("bad-treaty:draft-locked");
    const withComputer = run(
      game(),
      ana,
      draft(game(), republic, body([republic, south], [transfer(republic, south, 5)]))
    );
    expect(
      codeOf(
        withComputer,
        ana,
        draft(withComputer, republic, body([republic, south], [transfer(republic, south, 4)]), "republic-1")
      )
    ).toBe("accepted");
  });

  it("has a computer party mark what it was never asked, signing what costs it nothing and refusing what does", () => {
    let record = game();
    record = run(record, ana, draft(record, republic, body([republic, south], [transfer(republic, south, 1)])));
    record = run(record, ana, draft(record, republic, body([republic, south], [transfer(south, republic, 1)])));
    record = run(record, ana, mark(record, republic, "republic-1", "signed"));
    record = run(record, ana, mark(record, republic, "republic-2", "signed"));
    record = run(record, ana, { factionId: republic, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 });
    const resolved = run(record, ben, { factionId: north, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 });
    expect(turnOf(resolved)).toBe(2);
    expect(diplomacyOf(resolved.state).treaties.map((treaty) => treaty.id)).toEqual(["republic-t1"]);
    const failed = resolved.report?.outcomes.find((outcome) => outcome.kind === "treaty-failed");
    expect(failed).toMatchObject({ marks: { [republic]: "signed", [south]: "refused" } });
  });
});

describe("what a seat sees", () => {
  function negotiated(): GameRecord {
    let record = game();
    record = run(record, ana, draft(record, republic, body([republic, north], [secretNote, openNote], 2)));
    record = run(
      record,
      ana,
      draft(record, republic, body([republic, south], [transfer(republic, south, 2)], 2, { public: true }))
    );
    record = run(record, ana, mark(record, republic, "republic-1", "signed"));
    return run(record, ben, mark(record, north, "republic-1", "refused"));
  }

  const viewOf = (record: GameRecord, player: PlayerId, opened?: FactionId) =>
    playerView(scenario, record, player, opened).state.diplomacy;

  it("shows a draft to its parties only, unless the draft is public", () => {
    const record = negotiated();
    expect(viewOf(record, ana)?.drafts.map((entry) => entry.id)).toEqual(["republic-1", "republic-2"]);
    expect(viewOf(record, ben)?.drafts.map((entry) => entry.id)).toEqual(["republic-1", "republic-2"]);
    const stranger = createGame(
      scenario,
      {
        gameId: "g" as GameId,
        scenarioVersion: "v",
        seats: { [republic]: human(ana), [north]: human(ben), [south]: human("cy" as PlayerId) },
        timerMinutes: 0
      },
      0,
      seededEntropy(1)()
    );
    let made = run(stranger, ana, draft(stranger, republic, body([republic, north], [openNote])));
    made = run(made, ana, draft(made, republic, body([republic, north], [openNote], 2, { public: true })));
    expect(viewOf(made, "cy" as PlayerId)?.drafts.map((entry) => entry.id)).toEqual(["republic-2"]);
    expect(viewOf(made, ben)?.drafts.map((entry) => entry.id)).toEqual(["republic-1", "republic-2"]);
  });

  it("never shows a secret clause to a side that is not a party, even in a public draft", () => {
    const stranger = createGame(
      scenario,
      {
        gameId: "g" as GameId,
        scenarioVersion: "v",
        seats: { [republic]: human(ana), [north]: human(ben), [south]: human("cy" as PlayerId) },
        timerMinutes: 0
      },
      0,
      seededEntropy(1)()
    );
    const made = run(
      stranger,
      ana,
      draft(stranger, republic, body([republic, north], [secretNote, openNote], 2, { public: true }))
    );
    const seen = viewOf(made, "cy" as PlayerId)?.drafts[0];
    expect(seen?.clauses).toEqual([openNote]);
    expect(JSON.stringify(playerView(scenario, made, "cy" as PlayerId))).not.toContain("non-aggression");
    expect(viewOf(made, ana)?.drafts[0]?.clauses).toEqual([secretNote, openNote]);
  });

  it("shows a party its own mark only, never another's, and a non-party none", () => {
    const record = negotiated();
    expect(viewOf(record, ana)?.drafts[0]?.marks).toEqual({ [republic]: "signed" });
    expect(viewOf(record, ben)?.drafts[0]?.marks).toEqual({ [north]: "refused" });
    // The author who has not marked a draft sees no marks at all; the other party's is not shown to anyone.
    expect(viewOf(record, ana)?.drafts[1]?.marks).toEqual({});
    expect(JSON.stringify(playerView(scenario, record, ana))).not.toContain("refused");
  });

  it("shows nothing of diplomacy on a shared screen but public drafts' public clauses, and nothing with no drafts", () => {
    const record = negotiated();
    const shared = playerView(scenario, record, "nobody" as PlayerId).state.diplomacy;
    expect(shared?.drafts.map((entry) => entry.id)).toEqual(["republic-2"]);
    expect(shared?.drafts[0]?.marks).toEqual({});
    expect(playerView(scenario, game(), ana).state.diplomacy).toBeUndefined();
  });

  it("reveals the marks in the results to the parties alone, and the public clauses of a signed treaty to everyone", () => {
    let record = negotiated();
    // Ben changes his mind, so the secret-and-open treaty is signed; the public one with the computer is refused.
    record = run(record, ben, mark(record, north, "republic-1", "signed"));
    record = run(record, ana, { factionId: republic, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 });
    record = run(record, ben, { factionId: north, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 });
    const strangers = createGame(
      scenario,
      {
        gameId: "g" as GameId,
        scenarioVersion: "v",
        seats: { [republic]: human(ana), [north]: human(ben), [south]: human("cy" as PlayerId) },
        timerMinutes: 0
      },
      0,
      seededEntropy(1)()
    );
    let other = run(strangers, ana, draft(strangers, republic, body([republic, north], [secretNote, openNote], 2)));
    other = run(other, ana, mark(other, republic, "republic-1", "signed"));
    other = run(other, ben, mark(other, north, "republic-1", "signed"));
    other = run(other, ana, { factionId: republic, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 });
    other = run(other, ben, { factionId: north, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 });
    other = run(other, "cy" as PlayerId, {
      factionId: south,
      kind: "end-turn",
      orders: [],
      revision: 1,
      turnNumber: 1
    });
    const kindsFor = (rec: GameRecord, player: PlayerId): readonly string[] =>
      (playerView(scenario, rec, player).report?.outcomes ?? [])
        .filter((o: TurnOutcome) => o.kind.startsWith("treaty"))
        .map((o) => o.kind);
    expect(kindsFor(other, ana)).toEqual(["treaty-signed", "treaty-payment"]);
    expect(kindsFor(other, "cy" as PlayerId)).toEqual(["treaty-announced"]);
    const announced = playerView(scenario, other, "cy" as PlayerId).report?.outcomes.find(
      (o) => o.kind === "treaty-announced"
    );
    expect(announced).toMatchObject({ clauses: [openNote] });
    expect(JSON.stringify(playerView(scenario, other, "cy" as PlayerId))).not.toContain("non-aggression");
    // The treaty in force: a party reads every clause, a stranger the public one.
    expect(viewOf(other, ana)?.treaties[0]?.clauses).toEqual([secretNote, openNote]);
    expect(viewOf(other, "cy" as PlayerId)?.treaties[0]?.clauses).toEqual([openNote]);
    // A refused treaty is shown to its parties alone.
    expect(kindsFor(record, ana)).toContain("treaty-failed");
    expect(kindsFor(record, ben)).not.toContain("treaty-failed");
  });

  it("hides a treaty of secret clauses only from everyone who is not a party, and its payments too", () => {
    const strangers = createGame(
      scenario,
      {
        gameId: "g" as GameId,
        scenarioVersion: "v",
        seats: { [republic]: human(ana), [north]: human(ben), [south]: human("cy" as PlayerId) },
        timerMinutes: 0
      },
      0,
      seededEntropy(1)()
    );
    let record = run(
      strangers,
      ana,
      draft(strangers, republic, body([republic, north], [{ ...transfer(republic, north, 4), secret: true }]))
    );
    record = run(record, ana, mark(record, republic, "republic-1", "signed"));
    record = run(record, ben, mark(record, north, "republic-1", "signed"));
    for (const [player, factionId] of [
      [ana, republic],
      [ben, north],
      ["cy" as PlayerId, south]
    ] as const)
      record = run(record, player, { factionId, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 });
    expect(viewOf(record, "cy" as PlayerId)).toBeUndefined();
    expect(JSON.stringify(playerView(scenario, record, "cy" as PlayerId))).not.toMatch(/treaty-/u);
    expect(JSON.stringify(playerView(scenario, record, ben).report?.outcomes)).toMatch(/treaty-payment/u);
    // Nothing a stranger reads names the money: the history of earlier turns carries the same filter.
    expect(
      playerView(scenario, record, "cy" as PlayerId)
        .history.flatMap((turn) => turn.outcomes)
        .some((outcome) => outcome.kind.startsWith("treaty"))
    ).toBe(false);
    expect(funds).toBe("funds");
  });
});

describe("what a player may send", () => {
  const valid = {
    body: {
      clauses: [{ amount: 5, from: "republic", resourceId: "funds", to: "north", type: "transfer" }],
      lifetime: 2,
      parties: ["republic", "north"]
    },
    factionId: "republic",
    kind: "draft-treaty",
    turnNumber: 1
  };
  const clausesOf = (...clauses: unknown[]) => ({ ...valid, body: { ...valid.body, clauses } });
  const transferOf = (change: Record<string, unknown>) => clausesOf({ ...valid.body.clauses[0], ...change });

  it("parses every command, and drops keys it does not know", () => {
    expect(parseCommand(valid).ok).toBe(true);
    expect(parseCommand({ ...valid, extra: 1, body: { ...valid.body, extra: 2 } })).toEqual({
      command: valid,
      ok: true
    });
    expect(
      parseCommand({
        draftId: "republic-1",
        factionId: "republic",
        kind: "mark-treaty",
        mark: "signed",
        revision: 1,
        turnNumber: 1
      }).ok
    ).toBe(true);
    expect(
      parseCommand({ draftId: "republic-1", factionId: "republic", kind: "abandon-treaty", turnNumber: 1 }).ok
    ).toBe(true);
    const everyClause = [
      { amount: 1, from: "a", resourceId: "funds", to: "b", type: "transfer" },
      { from: "a", subTerritoryId: "s", territoryId: "t", to: "b", type: "hand-ground" },
      { from: "a", itemId: "i", to: "b", type: "give-item" },
      { from: "a", secret: true, territoryIds: ["t"], to: "b", type: "passage" },
      { a: "a", b: "b", type: "trade-agreement" },
      { amount: 1, from: "a", resourceId: "funds", to: "b", type: "subsidy" },
      { members: ["a", "b"], type: "non-aggression" },
      { attackers: ["a", "b"], territoryId: "t", turn: 2, type: "joint-attack" },
      {
        action: { kind: "raid", territoryId: "t" },
        actor: "a",
        amount: 1,
        payer: "b",
        resourceId: "funds",
        turn: 2,
        type: "act-for-me"
      },
      { pactId: "p", party: "a", type: "leave-pact" },
      { shown: "a", type: "open-books", viewer: "b" }
    ];
    expect(parseCommand(clausesOf(...everyClause.slice(0, 6))).ok).toBe(true);
    expect(parseCommand(clausesOf(...everyClause.slice(6))).ok).toBe(true);
  });

  it("refuses malformed treaty commands", () => {
    const bad: unknown[] = [
      { ...valid, body: undefined },
      { ...valid, body: { ...valid.body, lifetime: -1 } },
      { ...valid, body: { ...valid.body, lifetime: 1.5 } },
      { ...valid, body: { ...valid.body, parties: ["republic"] } },
      { ...valid, body: { ...valid.body, parties: ["republic", 7] } },
      { ...valid, body: { ...valid.body, public: false } },
      { ...valid, draftId: 3 },
      { ...valid, factionId: "__proto__" },
      clausesOf(),
      clausesOf({ type: "swap" }),
      clausesOf({ type: "toString" }),
      clausesOf("transfer"),
      transferOf({ amount: "5" }),
      transferOf({ amount: -1 }),
      transferOf({ amount: 2_000_000 }),
      transferOf({ from: "constructor" }),
      transferOf({ secret: false }),
      clausesOf({ from: "a", territoryIds: [], to: "b", type: "passage" }),
      clausesOf({ members: ["a"], type: "non-aggression" }),
      clausesOf({
        action: { kind: "dance", territoryId: "t" },
        actor: "a",
        amount: 1,
        payer: "b",
        resourceId: "funds",
        turn: 2,
        type: "act-for-me"
      }),
      { draftId: "republic-1", factionId: "republic", kind: "mark-treaty", mark: "maybe", revision: 1, turnNumber: 1 },
      { factionId: "republic", kind: "mark-treaty", mark: "signed", revision: 1, turnNumber: 1 },
      { draftId: "republic-1", factionId: "republic", kind: "mark-treaty", mark: "signed", turnNumber: 1 },
      { ...valid, revision: "1" },
      { draftId: "x".repeat(121), factionId: "republic", kind: "abandon-treaty", turnNumber: 1 },
      { draftId: "republic-1", factionId: "republic", kind: "abandon-treaty" },
      null,
      "draft"
    ];
    for (const input of bad) expect(parseCommand(input).ok, JSON.stringify(input)).toBe(false);
  });

  it("refuses oversized lists before the engine sees them", () => {
    const gift = valid.body.clauses[0];
    expect(parseCommand(clausesOf(...Array.from({ length: submissionLimits.clauses }, () => gift))).ok).toBe(true);
    expect(parseCommand(clausesOf(...Array.from({ length: submissionLimits.clauses + 1 }, () => gift))).ok).toBe(false);
    const parties = (count: number) => ({
      ...valid,
      body: { ...valid.body, parties: Array.from({ length: count }, (_, index) => `side-${String(index)}`) }
    });
    expect(parseCommand(parties(submissionLimits.parties)).ok).toBe(true);
    expect(parseCommand(parties(submissionLimits.parties + 1)).ok).toBe(false);
    const places = (count: number) =>
      clausesOf({
        from: "a",
        territoryIds: Array.from({ length: count }, (_, index) => `place-${String(index)}`),
        to: "b",
        type: "passage"
      });
    expect(parseCommand(places(submissionLimits.territories)).ok).toBe(true);
    expect(parseCommand(places(submissionLimits.territories + 1)).ok).toBe(false);
  });
});

describe("the scenario block", () => {
  const key = "/src/scenarios/spanish-civil-war-1936/scenario.json";
  const authored = (): Record<string, unknown> => {
    const document = JSON.parse(readFileSync(`.${key}`, "utf8")) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(document).filter(([name]) => name !== "diplomacy"));
  };
  const block = {
    clauses: ["transfer", "passage"],
    giftCap: { turnsOfIncome: 1 },
    limits: {
      maxAmount: 20,
      maxAttachedOrders: 6,
      maxClauses: 6,
      maxPacts: 4,
      maxDraftBytes: 2000,
      maxDraftsNamingSide: 4,
      maxLifetime: 6,
      maxOpenDrafts: 3,
      maxParties: 3,
      maxPassageTerritories: 4,
      maxTreatiesPerSide: 2,
      maxTreatyBytes: 6000
    },
    trade: { link: "border-or-port", maxPerFaction: 2, percent: 15, resourceId: "funds" },
    trust: {
      base: 50,
      broke: { others: 15, victim: 40 },
      carriedOut: 10,
      defenceTurns: 2,
      drift: 1,
      keepEntries: 60,
      kept: { amount: 2, cap: 90 },
      notice: 5,
      noticeTurns: 1,
      rivals: [["north", "south"]],
      start: [
        { from: "north", to: "south", value: 60 },
        { from: "republic", to: "north", value: 35 }
      ],
      ultimatum: 10,
      wary: 20
    }
  };
  const load = (diplomacy: unknown) =>
    createScenarioRegistry({
      ...builtInSources,
      scenarios: {
        ...builtInSources.scenarios,
        [key]: { ...authored(), ...(diplomacy === undefined ? {} : { diplomacy }) }
      }
    });

  it("loads with a diplomacy block, and the same scenario loads without one", () => {
    const registry = load(block);
    expect(registry.problems).toEqual([]);
    expect(registry.require("spanish-civil-war-1936" as never).scenario.diplomacy).toMatchObject({
      clauses: ["transfer", "passage"],
      trade: { percent: 15 },
      trust: {
        rivals: [["north", "south"]],
        start: [
          { from: "north", to: "south", value: 60 },
          { from: "republic", to: "north", value: 35 }
        ]
      }
    });
    const plain = load(undefined);
    expect(plain.problems).toEqual([]);
    expect(plain.require("spanish-civil-war-1936" as never).scenario.diplomacy).toBeUndefined();
  });

  it("refuses a block that names an unknown resource, lists a clause twice or allows more sides than there are", () => {
    expect(load({ ...block, trade: { ...block.trade, resourceId: "gold" } }).problems.join(" ")).toMatch(
      /diplomacy\.trade\.resourceId/u
    );
    expect(load({ ...block, clauses: ["transfer", "transfer"] }).problems.join(" ")).toMatch(/listed twice/u);
    expect(load({ ...block, limits: { ...block.limits, maxParties: 4 } }).problems.join(" ")).toMatch(
      /more than the scenario has factions/u
    );
    expect(load({ ...block, extra: 1 }).problems.length).toBeGreaterThan(0);
    expect(load({ ...block, clauses: ["telepathy"] }).problems.length).toBeGreaterThan(0);
  });
});
