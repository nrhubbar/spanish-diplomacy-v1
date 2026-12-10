import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { standInMark, standInNotices, markForComputers } from "../../main/ai/treatyMark";
import { amendDraft, createDraft, markDraft } from "../../main/engine/diplomacy/drafts";
import { diplomacyView } from "../../main/engine/diplomacy/view";
import { viewFor } from "../../main/engine/visibility";
import type { Clause, FactionId, MoveOrder, PactRecord } from "../../main/engine/types";
import { opaque } from "../../main/engine/diplomacy/state";
import { Ledger } from "../../main/engine/diplomacy/trust";
import { applyCommand, createGame, drawEntropy } from "../../main/game/service";
import type { GameCommand, GameId, GameRecord, PlayerId, Seat } from "../../main/game/types";
import { parseCommand } from "../../main/game/commandSchema";
import { seededEntropy } from "../../sim/entropy";
import {
  attacksOn,
  body,
  diplomacyOf,
  drafted,
  funds,
  inForce,
  ledgerOf,
  north,
  outcomeKinds,
  pactOf,
  republic,
  rules,
  signed,
  south,
  start,
  trustNow,
  turn,
  withDiplomacy,
  world
} from "./fixture";

const scenario = world();
const board = start(scenario);
const form = (clause: Clause, parties: readonly FactionId[] = [republic, north], state = board, lifetime = 3) =>
  turn(scenario, signed(scenario, state, parties[0] as FactionId, body(parties, [clause], lifetime)));
const pactsOf = (result: ReturnType<typeof turn>): readonly PactRecord[] => diplomacyOf(result.finalState).pacts ?? [];

describe("forming pacts through a treaty", () => {
  it("a non-aggression clause forms a pact of its type, with its treaty, members and end turn", () => {
    for (const type of ["coalition", "defensive"] as const) {
      const result = form({ members: [republic, north], pact: type, type: "non-aggression" });
      const [made] = pactsOf(result);
      expect(made).toMatchObject({ endTurn: 4, members: [republic, north], signedTurn: 1, type });
      expect(made?.id).toBe(opaque(diplomacyOf(result.finalState).salt, `${made?.treatyId}.0`));
    }
    expect(pactsOf(form({ members: [republic, north], type: "non-aggression" }))[0]?.type).toBe("non-aggression");
  });

  it("a joint attack forms an aggression pact for the attackers, on the named ground and turn", () => {
    const [made] = pactsOf(
      form({ attackers: [republic, north], territoryId: scenario.territories[0]!.id, turn: 2, type: "joint-attack" })
    );
    expect(made).toMatchObject({ target: { territoryId: scenario.territories[0]!.id, turn: 2 }, type: "aggression" });
  });

  it("a secret clause forms a secret pact: its members read it, and no one else finds a trace", () => {
    const result = form({ members: [republic, north], secret: true, type: "non-aggression" });
    const state = result.finalState;
    expect(diplomacyView(state.diplomacy, republic)?.pacts).toHaveLength(1);
    expect(viewFor(scenario, state, south).diplomacy).toBeUndefined();
    expect(JSON.stringify(viewFor(scenario, state, south))).not.toContain("non-aggression");
  });

  it("is public to every side when its clause is public, but the debts of a defensive pact stay with its members", () => {
    const state = inForce(scenario, {
      pacts: [
        pactOf("p1", [republic, north], { owed: [{ by: north, due: 2, for: republic, vs: south }], type: "defensive" })
      ]
    });
    expect(diplomacyView(state.diplomacy, south)?.pacts?.[0]).toMatchObject({ id: "p1", members: [republic, north] });
    expect(diplomacyView(state.diplomacy, south)?.pacts?.[0]?.owed).toBeUndefined();
    expect(diplomacyView(state.diplomacy, north)?.pacts?.[0]?.owed).toHaveLength(1);
  });

  it("tells a new pact in the report, and a faction at its limit cannot form another", () => {
    expect(outcomeKinds(form({ members: [republic, north], type: "non-aggression" }))).toContain("pact-formed");
    const full = inForce(scenario, { pacts: ["a", "b", "c"].map((id) => pactOf(id, [republic, south])) });
    const refusal = createDraft(
      scenario,
      full,
      republic,
      body([republic, north], [{ members: [republic, north], type: "non-aggression" }])
    );
    expect(refusal).toMatchObject({ ok: false, refusal: { code: "too-many-pacts", max: 3 } });
    // Another side's count is never told to the sender: north may be full, and the sender is still not refused.
    const theirs = inForce(scenario, { pacts: ["a", "b", "c"].map((id) => pactOf(id, [north, south])) });
    expect(
      createDraft(
        scenario,
        theirs,
        republic,
        body([republic, north], [{ members: [republic, north], type: "non-aggression" }])
      ).ok
    ).toBe(true);
  });
});

describe("joining a pact", () => {
  const trio = inForce(scenario, { pacts: [pactOf("p1", [republic, north], { type: "coalition" })] });
  const join = (
    state = trio,
    members = [republic, north, south],
    parties = [republic, north, south],
    sender: FactionId = republic
  ) => createDraft(scenario, state, sender, body(parties, [{ members, pactId: "p1", type: "non-aggression" }]));

  it("takes every member and the newcomer as parties, naming the whole membership; the pact keeps its end turn", () => {
    expect(join().ok).toBe(true);
    const result = turn(
      scenario,
      signed(
        scenario,
        trio,
        republic,
        body([republic, north, south], [{ members: [republic, north, south], pactId: "p1", type: "non-aggression" }])
      )
    );
    expect(pactsOf(result)).toMatchObject([
      { endTurn: 9, id: "p1", members: [republic, north, south], type: "coalition" }
    ]);
    expect(result.outcomes.find((outcome) => outcome.kind === "pact-formed")).toMatchObject({
      joined: [south],
      pactId: "p1"
    });
  });

  it("is refused when a member is missing, when nobody joins, for an aggression pact, and for a pact the sender is not in", () => {
    const code = (result: ReturnType<typeof join>): string => (result.ok ? "accepted" : result.refusal.code);
    expect(code(join(trio, [republic, south], [republic, south]))).toBe("pact-not-joinable");
    expect(code(join(trio, [republic, north], [republic, north]))).toBe("pact-not-joinable");
    const aggression = inForce(scenario, { pacts: [pactOf("p1", [republic, north], { type: "aggression" })] });
    expect(code(join(aggression))).toBe("pact-not-joinable");
    // South is not in p1: it is told what it would be told of a pact that does not exist.
    expect(code(join(trio, [republic, north, south], [republic, north, south], south))).toBe("pact-unknown");
    expect(
      code(
        createDraft(
          scenario,
          trio,
          south,
          body([south, republic], [{ pactId: "nothing", party: south, type: "leave-pact" }])
        )
      )
    ).toBe("pact-unknown");
    // A draft is judged on the sender's own pacts alone; another side's is checked when the marks are revealed.
    expect(
      code(
        createDraft(
          scenario,
          trio,
          south,
          body([south, republic], [{ pactId: "p1", party: republic, type: "leave-pact" }])
        )
      )
    ).toBe("accepted");
    expect(
      code(
        createDraft(
          scenario,
          trio,
          south,
          body([south, republic], [{ pactId: "p1", party: south, type: "leave-pact" }])
        )
      )
    ).toBe("pact-unknown");
  });
});

describe("peace: a pact between two sides at war ends the war", () => {
  it("clears the war and says so", () => {
    const warring = withDiplomacy(board, { drafts: [], next: {}, treaties: [], wars: [[north, republic]] });
    const result = form({ members: [republic, north], type: "non-aggression" }, [republic, north], warring);
    expect(diplomacyOf(result.finalState).wars).toBeUndefined();
    expect(outcomeKinds(result)).toContain("war-ended");
  });
});

describe("ending by notice, as a seat gives it", () => {
  const [ana, ben, cy] = ["ana" as PlayerId, "ben" as PlayerId, "cy" as PlayerId];
  const human = (playerId: PlayerId): Seat => ({ kind: "human", playerId });
  const entropy = () => drawEntropy(seededEntropy(2));
  const game = (): GameRecord => {
    const record = createGame(
      scenario,
      {
        gameId: "g" as GameId,
        scenarioVersion: "v",
        seats: { [republic]: human(ana), [north]: human(ben), [south]: human(cy) },
        timerMinutes: 0
      },
      0,
      seededEntropy(1)()
    );
    return {
      ...record,
      state: inForce(scenario, { pacts: [pactOf("p1", [republic, north])], treaties: [] }, record.state)
    };
  };
  const end = (
    record: GameRecord,
    player: PlayerId,
    factionId: FactionId,
    agreementId: string,
    how: "notice" | "now" = "notice",
    undo = false
  ): { readonly code: string; readonly record: GameRecord } => {
    const command: GameCommand = {
      agreementId,
      factionId,
      how,
      kind: "end-agreement",
      turnNumber: 1,
      ...(undo ? { undo: true as const } : {})
    };
    const result = applyCommand(scenario, record, player, command, 0, entropy());
    return result.ok
      ? { code: "accepted", record: result.record }
      : { code: result.refusal.code === "bad-treaty" ? result.refusal.refusal.code : result.refusal.code, record };
  };

  it("queues, replaces and takes back a notice before the turn is committed; it shows to its giver alone", () => {
    const queued = end(game(), ana, republic, "p1");
    expect(queued.code).toBe("accepted");
    expect(diplomacyOf(queued.record.state).intents).toEqual([{ by: republic, how: "notice", id: "p1" }]);
    expect(diplomacyView(queued.record.state.diplomacy, north)?.intents).toBeUndefined();
    expect(diplomacyView(queued.record.state.diplomacy, republic)?.intents).toHaveLength(1);
    const now = end(queued.record, ana, republic, "p1", "now");
    expect(diplomacyOf(now.record.state).intents).toEqual([{ by: republic, how: "now", id: "p1" }]);
    expect(diplomacyOf(end(now.record, ana, republic, "p1", "now", true).record.state).intents).toBeUndefined();
  });

  it("refuses a forged notice, a pact the seat is not in, and a pact that is not there, all the same way", () => {
    expect(end(game(), ben, republic, "p1").code).toBe("not-your-seat");
    expect(end(game(), cy, south, "p1").code).toBe("agreement-unknown");
    expect(end(game(), cy, south, "no-such").code).toBe("agreement-unknown");
    expect(end(game(), ana, republic, "p1", "now", true).code).toBe("accepted");
  });

  it("refuses revoking passage that the sender did not grant", () => {
    const record = game();
    const treaty = {
      author: republic,
      clauses: [{ from: north, territoryIds: [scenario.territories[0]!.id], to: republic, type: "passage" as const }],
      endTurn: 5,
      id: "t7",
      parties: [republic, north],
      signedTurn: 0
    };
    const withTreaty = {
      ...record,
      state: withDiplomacy(record.state, { ...diplomacyOf(record.state), treaties: [treaty] })
    };
    expect(end(withTreaty, ana, republic, "t7", "now").code).toBe("nothing-to-revoke");
    expect(end(withTreaty, ben, north, "t7", "now").code).toBe("accepted");
  });

  it("parses the command strictly", () => {
    const good = { agreementId: "p1", factionId: republic, how: "notice", kind: "end-agreement", turnNumber: 1 };
    expect(parseCommand(good).ok).toBe(true);
    expect(parseCommand({ ...good, how: "later" }).ok).toBe(false);
    expect(parseCommand({ ...good, agreementId: "__proto__" }).ok).toBe(false);
  });
});

describe("the computer player's plain policy", () => {
  const wary = world({ trust: { ...rules.trust, start: [{ from: south, to: north, value: 15 }] } });
  const base = start(wary);

  it("yields to an ultimatum it can pay, refuses one it cannot, and refuses promises to a side it distrusts", () => {
    const demand: Clause = { amount: 1, from: south, resourceId: funds, to: republic, type: "transfer" };
    const sent = drafted(wary, base, republic, body([republic, south], [demand], 2, { ultimatum: { orders: [] } }));
    const [ultimatum] = diplomacyOf(sent.state).drafts;
    expect(standInMark(sent.state, south, ultimatum!)).toBe("signed");
    expect(
      standInMark({ ...sent.state, treasuries: { ...sent.state.treasuries, [south]: { funds: 0 } } }, south, ultimatum!)
    ).toBe("refused");
    const promise = drafted(
      wary,
      base,
      north,
      body([north, south], [{ members: [north, south], type: "non-aggression" }])
    );
    expect(standInMark(promise.state, south, diplomacyOf(promise.state).drafts[0]!, wary.diplomacy!.trust)).toBe(
      "refused"
    );
    const binding = drafted(
      wary,
      base,
      north,
      body([north, south], [{ amount: 1, from: north, resourceId: funds, to: south, type: "transfer" }])
    );
    expect(standInMark(binding.state, south, diplomacyOf(binding.state).drafts[0]!, wary.diplomacy!.trust)).toBe(
      "signed"
    );
  });

  it("gives notice on an agreement with a side it distrusts, once, and not otherwise", () => {
    const state = inForce(wary, { pacts: [pactOf("p1", [north, south]), pactOf("p2", [republic, south])] }, base);
    expect(standInNotices(state, wary.diplomacy!.trust, [south])).toEqual([{ by: south, how: "notice", id: "p1" }]);
    const marked1 = markForComputers(wary, state, [south]);
    expect(diplomacyOf(marked1).intents).toEqual([{ by: south, how: "notice", id: "p1" }]);
    expect(standInNotices(marked1, wary.diplomacy!.trust, [south])).toEqual([]);
    expect(markForComputers(wary, base, [south])).toBe(base);
  });
});

describe("the ledger stays small", () => {
  it("keeps every pair of 22 sides moving for 40 turns inside a fixed byte budget", () => {
    const ids = Array.from({ length: 22 }, (_, index) => `side-${String(index)}` as FactionId);
    const maximum = (
      JSON.parse(readFileSync("src/scenarios/scenario.schema.json", "utf8")) as {
        readonly properties: {
          readonly diplomacy: {
            readonly properties: {
              readonly trust: { readonly properties: { readonly keepEntries: { readonly maximum: number } } };
            };
          };
        };
      }
    ).properties.diplomacy.properties.trust.properties.keepEntries.maximum;
    const ledger = new Ledger({ ...rules.trust, keepEntries: maximum }, undefined);
    for (let turnNumber = 1; turnNumber <= 40; turnNumber += 1) {
      ledger.drift();
      ids.forEach((truster, index) => {
        const other = ids[(index + turnNumber) % ids.length] as FactionId;
        ledger.add(truster, other, -(index % 7) - 1);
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
    const bytes = new TextEncoder().encode(JSON.stringify(ledger.close())).length;
    // The worst case: all 462 pairs touched and the most entries the schema allows. The game body is one item of at most 350,000 bytes.
    expect(bytes).toBeLessThan(28_000);
  });

  it("drops the oldest entries and keeps values only where they differ from their start", () => {
    const ledger = new Ledger({ ...rules.trust, keepEntries: 2 }, undefined);
    for (const turnNumber of [1, 2, 3]) ledger.note({ change: 2, kind: "kept", ref: "p1", turn: turnNumber });
    ledger.add(republic, north, 5);
    ledger.add(north, republic, 0);
    expect(ledger.close()).toEqual({
      entries: [
        { change: 2, kind: "kept", ref: "p1", turn: 2 },
        { change: 2, kind: "kept", ref: "p1", turn: 3 }
      ],
      values: { [`${republic}>${north}`]: 55 }
    });
    expect(new Ledger(rules.trust, undefined).close()).toBeUndefined();
  });

  it("never lets a reward pass its cap, nor trust leave 0 to 100", () => {
    const ledger = new Ledger(rules.trust, undefined);
    ledger.add(republic, north, 100, 90);
    ledger.add(republic, north, 5, 90);
    expect(ledger.get(republic, north)).toBe(90);
    ledger.add(republic, north, -500);
    expect(ledger.get(republic, north)).toBe(0);
    ledger.add(north, republic, 500);
    expect(ledger.get(north, republic)).toBe(100);
    expect(trustNow(board, republic, north)).toBe(50);
    expect(ledgerOf(board)).toBeUndefined();
  });
});

describe("scenarios without a diplomacy block play as before", () => {
  it("leaves no diplomacy on the state, and the same results with or without the engine's treaty steps", () => {
    const plain = { ...scenario, diplomacy: undefined } as unknown as typeof scenario;
    const result = turn(plain, start(plain));
    expect("diplomacy" in result.finalState).toBe(false);
    expect(result.outcomes.some((outcome) => outcome.kind === "promise-broken" || outcome.kind === "pact-formed")).toBe(
      false
    );
  });

  it("starts no ledger on a quiet turn of a scenario that has the block", () => {
    expect(ledgerOf(turn(scenario, board).finalState)).toBeUndefined();
  });
});

describe("privacy of what pacts and the ledger keep", () => {
  const attacked = (extra: Partial<PactRecord>) => {
    const state = inForce(scenario, { pacts: [pactOf("p1", [republic, north], extra)] });
    const [order] = attacksOn(scenario, state, republic, north);
    return turn(scenario, state, [{ factionId: republic, orders: [order as MoveOrder] }]).finalState;
  };

  it("an entry about a secret clause is read only by the sides it names; the numbers are public", () => {
    const state = attacked({ secret: true });
    const entriesFor = (viewer: FactionId | undefined) =>
      diplomacyView(state.diplomacy, viewer)?.trust?.entries.filter((entry) => entry.kind === "broke") ?? [];
    expect(entriesFor(north)).toHaveLength(1);
    expect(entriesFor(republic)).toHaveLength(1);
    expect(entriesFor(south)).toEqual([]);
    expect(entriesFor(undefined)).toEqual([]);
    expect(diplomacyView(state.diplomacy, south)?.trust?.values[`${north}>${republic}`]).toBe(10);
    expect(diplomacyView(state.diplomacy, south)?.pacts).toBeUndefined();
  });

  it("a public breach is entered in the ledger for everyone, with an id that names no author", () => {
    const state = attacked({});
    const entry = diplomacyView(state.diplomacy, south)?.trust?.entries.find((candidate) => candidate.kind === "broke");
    expect(entry).toMatchObject({ breach: "attacked", change: -40, from: republic, ref: "p1", to: north, turn: 1 });
    const pact = diplomacyView(
      inForce(scenario, { pacts: [pactOf("p1", [republic, north], { treatyId: "republic-t3" })] }).diplomacy,
      south
    )?.pacts?.[0];
    expect(pact?.treatyId).toBe("p1");
    expect(
      JSON.stringify(
        diplomacyView(
          inForce(scenario, { pacts: [pactOf("p1", [republic, north], { treatyId: "republic-t3" })] }).diplomacy,
          south
        )
      )
    ).not.toContain("republic-t3");
  });

  it("a secret treaty's pact id is not a function of anything an outsider could read", () => {
    const result = form({ members: [republic, north], secret: true, type: "non-aggression" });
    const [pact] = pactsOf(result);
    expect(pact?.id).toMatch(/^r[0-9a-f]{12}$/u);
    expect(JSON.stringify(viewFor(scenario, result.finalState, south))).not.toContain(pact?.id ?? "?");
  });

  it("a join must be as secret as the pact it joins", () => {
    const secretPact = inForce(scenario, { pacts: [pactOf("p1", [republic, north], { secret: true })] });
    const join = (secret: boolean) =>
      createDraft(
        scenario,
        secretPact,
        republic,
        body(
          [republic, north, south],
          [
            {
              members: [republic, north, south],
              pactId: "p1",
              ...(secret ? { secret: true as const } : {}),
              type: "non-aggression"
            }
          ]
        )
      );
    expect(join(true).ok).toBe(true);
    expect(join(false)).toMatchObject({ ok: false, refusal: { code: "pact-not-joinable" } });
  });

  it("keeps a defensive pact's debts to a fixed number", () => {
    const state = inForce(scenario, { pacts: [pactOf("p1", [republic, south], { type: "defensive" })] });
    const [onRepublic] = attacksOn(scenario, state, north, republic);
    const result = turn(scenario, state, [{ factionId: north, orders: [onRepublic as MoveOrder] }]);
    expect((diplomacyOf(result.finalState).pacts?.[0]?.owed ?? []).length).toBeLessThanOrEqual(16);
  });
});

describe("an ultimatum's answer is bound to the revision its target read", () => {
  it("refuses a mark on a stale revision, and an amendment clears the marks and raises the revision", () => {
    const sent = drafted(
      scenario,
      board,
      republic,
      body(
        [republic, north],
        [{ from: north, territoryIds: [scenario.territories[0]!.id], to: republic, type: "passage" }],
        2,
        { ultimatum: { orders: [] } }
      )
    );
    expect(markDraft(sent.state, north, sent.id, "signed", 1).ok).toBe(true);
    const amended = amendDraft(
      scenario,
      sent.state,
      republic,
      sent.id,
      body(
        [republic, north],
        [{ from: north, territoryIds: [scenario.territories[0]!.id], to: republic, type: "passage" }],
        3,
        { ultimatum: { orders: [] } }
      ),
      new Set(),
      1
    );
    expect(amended.ok).toBe(true);
    if (!amended.ok) return;
    expect(markDraft(amended.state, north, sent.id, "signed", 1)).toMatchObject({
      ok: false,
      refusal: { code: "draft-changed" }
    });
    expect(diplomacyOf(amended.state).drafts[0]).toMatchObject({ marks: { [republic]: "signed" }, revision: 2 });
  });
});
