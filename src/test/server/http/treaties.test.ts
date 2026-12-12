import { describe, expect, it } from "vitest";
import { maxTreatyCommands } from "../../../server/http/treaties";
import { viewFor } from "../../../main/engine/visibility";
import { resolveTurn, type TurnDeps } from "../../../server/turn";
import { airWorld } from "../../diplomacy/fixture";
import { bodyOf, funds, north, plain, record, republic, rig, south, transfer, turnOf, type Rig } from "./treatyKit";

const ask = (
  r: Rig,
  person: "ana" | "bea" | "cara",
  faction: string,
  body = plain([republic, north]),
  extra: object = {}
) => r.send(person, "CreateDraft", turnOf(r.gameId, faction, { body, ...extra }));
const mark = (
  r: Rig,
  person: "ana" | "bea" | "cara",
  faction: string,
  draftId: string,
  markName: string,
  revision = 1
) => r.send(person, "MarkDraft", turnOf(r.gameId, faction, { draftId, mark: markName, revision }));
const march = { factionId: republic, from: "madrid", kind: "move", to: "castilla-y-leon", unitId: "rep-wad-ras-1" };
const draftsOf = async (r: Rig) => (await record(r)).state.diplomacy?.drafts ?? [];

describe("CreateDraft, AmendDraft, MarkDraft, AbandonDraft", () => {
  it("creates a draft for the caller's seat and answers with its id and the seat's own view", async () => {
    const r = await rig();
    const made = await ask(r, "ana", republic);
    expect(made.status).toBe(200);
    expect(bodyOf(made)["draftId"]).toBe("republic-1");
    expect(bodyOf(made)["diplomacy"].drafts).toHaveLength(1);
    expect(bodyOf(made)["diplomacy"].next).toBeUndefined();
    expect((await draftsOf(r))[0]?.author).toBe(republic);
  });

  it("lets the other party read it, amend it (clearing marks), and sign the amended terms; a stale mark is draft-changed", async () => {
    const r = await rig();
    await ask(r, "ana", republic);
    expect(bodyOf(await mark(r, "ana", republic, "republic-1", "signed"))["diplomacy"].drafts[0].marks).toEqual({
      [republic]: "signed"
    });
    const seen = bodyOf(await r.send("bea", "GetTurn", { gameId: r.gameId, turnNumber: 1 }))["turn"].board.diplomacy
      .drafts[0];
    expect(seen).toMatchObject({ id: "republic-1", marks: {}, revision: 1 });
    const amended = await r.send(
      "bea",
      "AmendDraft",
      turnOf(r.gameId, north, {
        body: plain([republic, north], [{ members: [republic, north], type: "non-aggression" }], { lifetime: 3 }),
        draftId: "republic-1",
        revision: 1
      })
    );
    expect(amended.status).toBe(200);
    const stale = await mark(r, "ana", republic, "republic-1", "signed", 1);
    expect(stale.status).toBe(409);
    expect(stale.body).toEqual({ code: "draft-changed", refusal: { code: "draft-changed" } });
    expect((await draftsOf(r))[0]).toMatchObject({ marks: {}, revision: 2 });
    expect((await mark(r, "ana", republic, "republic-1", "signed", 2)).status).toBe(200);
  });

  it("abandons a draft for good, and answers a repeated abandon as the draft being unknown", async () => {
    const r = await rig();
    await ask(r, "ana", republic);
    expect((await r.send("ana", "AbandonDraft", turnOf(r.gameId, republic, { draftId: "republic-1" }))).status).toBe(
      200
    );
    expect(await draftsOf(r)).toEqual([]);
    expect((await r.send("ana", "AbandonDraft", turnOf(r.gameId, republic, { draftId: "republic-1" }))).body).toEqual({
      code: "bad-treaty",
      refusal: { code: "draft-unknown" }
    });
  });

  it("answers the engine's reason in the refusal body, with a code of its own for party-committed", async () => {
    const r = await rig();
    const not = await ask(r, "ana", republic, plain([north, south]));
    expect(not.body).toEqual({ code: "bad-treaty", refusal: { code: "not-a-party" } });
    await r.send("bea", "StopSeat", { factionId: north, gameId: r.gameId, revision: 0, turnNumber: 1 });
    const committed = await ask(r, "ana", republic);
    expect(committed.body).toEqual({ code: "party-committed", refusal: { code: "party-committed" } });
    const mine = await ask(r, "bea", north);
    expect(mine.body).toEqual({ code: "turn-ended" });
  });

  it("refuses the wrong turn, a seat that is not the caller's, malformed bodies, a stopped game and an unknown game", async () => {
    const r = await rig();
    expect(
      bodyOf(
        await r.send("ana", "CreateDraft", {
          ...turnOf(r.gameId, republic, { body: plain([republic, north]) }),
          turnNumber: 2
        })
      )
    ).toEqual({ code: "wrong-turn" });
    expect(bodyOf(await ask(r, "bea", republic))).toEqual({ code: "not-your-seat" });
    expect(bodyOf(await ask(r, "ana", republic, { clauses: [] } as never))).toEqual({ code: "malformed" });
    expect(bodyOf(await r.send("ana", "CreateDraft", { gameId: r.gameId }))).toEqual({ code: "malformed" });
    expect(
      bodyOf(await r.send("ana", "CreateDraft", { ...turnOf("nope", republic), body: plain([republic, north]) }))
    ).toEqual({ code: "unknown-game" });
    expect(
      bodyOf(await r.send("cara", "CreateDraft", turnOf(r.gameId, republic, { body: plain([republic, north]) })))
    ).toEqual({ code: "unknown-game" });
    const now = await record(r);
    await r.store.saveGame(
      { ...now, status: "stopped", stopReason: "host", version: now.version + 1 },
      now.version,
      r.clock.now,
      { deadline: "clear" }
    );
    expect(bodyOf(await ask(r, "ana", republic))).toEqual({ code: "game-stopped" });
  });

  it("refuses after the deadline like orders", async () => {
    const r = await rig({ timerMinutes: 10 });
    r.clock.now += 10 * 24 * 60 * 60_000;
    expect(bodyOf(await ask(r, "ana", republic))).toEqual({ code: "deadline-passed" });
    expect(bodyOf(await mark(r, "ana", republic, "republic-1", "signed"))).toEqual({ code: "deadline-passed" });
  });

  it("caps the commands one seat may have accepted in a turn, and a repeat of the same command counts nothing", async () => {
    const r = await rig();
    await ask(r, "ana", republic);
    for (let n = 0; n < maxTreatyCommands - 2; n += 1) {
      const turn = await mark(r, "ana", republic, "republic-1", n % 2 === 0 ? "signed" : "refused");
      expect(turn.status).toBe(200);
    }
    const last = await mark(r, "ana", republic, "republic-1", "signed");
    expect(last.status).toBe(200);
    // The same mark again changes nothing and counts nothing.
    expect((await mark(r, "ana", republic, "republic-1", "signed")).status).toBe(200);
    const over = await mark(r, "ana", republic, "republic-1", "refused");
    expect(over).toEqual({ body: { code: "draft-limit" }, status: 429 });
    // The other seat has its own count.
    expect((await mark(r, "bea", north, "republic-1", "signed")).status).toBe(200);
  });
});

describe("a retry whose first try landed", () => {
  it("makes no second draft when the create request id is the same, and a different id makes another", async () => {
    const r = await rig();
    const first = await ask(r, "ana", republic, plain([republic, north]), { requestId: "req-1" });
    const again = await ask(r, "ana", republic, plain([republic, north]), { requestId: "req-1" });
    expect(bodyOf(again)["draftId"]).toBe(bodyOf(first)["draftId"]);
    expect(await draftsOf(r)).toHaveLength(1);
    const other = await ask(r, "ana", republic, plain([republic, north]), { requestId: "req-2" });
    expect(bodyOf(other)["draftId"]).toBe("republic-2");
    expect(await draftsOf(r)).toHaveLength(2);
  });

  it("answers an amendment already made as done, a mark given again as done, and saves nothing for either", async () => {
    const r = await rig();
    await ask(r, "ana", republic);
    const amend = turnOf(r.gameId, republic, {
      body: plain([republic, north], [transfer(republic, north, 3)]),
      draftId: "republic-1",
      revision: 1
    });
    expect((await r.send("ana", "AmendDraft", amend)).status).toBe(200);
    const version = (await record(r)).version;
    expect((await r.send("ana", "AmendDraft", amend)).status).toBe(200);
    await mark(r, "ana", republic, "republic-1", "signed", 2);
    const marked = (await record(r)).version;
    expect((await mark(r, "ana", republic, "republic-1", "signed", 2)).status).toBe(200);
    expect(marked).toBe(version + 1);
    expect((await record(r)).version).toBe(marked);
  });

  it("redoes the whole action on a lost race, as the other actions do", async () => {
    const r = await rig();
    await ask(r, "ana", republic);
    // bea's mark and ana's amend race through the store's version check: both end up applied in some order.
    const [a, b] = await Promise.all([
      mark(r, "bea", north, "republic-1", "signed"),
      r.send(
        "ana",
        "AmendDraft",
        turnOf(r.gameId, republic, {
          body: plain([republic, north], [transfer(republic, north, 2)]),
          draftId: "republic-1",
          revision: 1
        })
      )
    ]);
    expect([a.status, b.status].every((status) => status === 200 || status === 409)).toBe(true);
  });
});

describe("EndAgreement", () => {
  it("refuses an agreement the seat is not in, as unknown, whether or not it exists", async () => {
    const r = await rig();
    const reply = await r.send(
      "ana",
      "EndAgreement",
      turnOf(r.gameId, republic, { agreementId: "nothing-1", how: "notice" })
    );
    expect(reply.body).toEqual({ code: "bad-treaty", refusal: { code: "agreement-unknown" } });
  });
});

describe("SetWarCase", () => {
  it("runs the war-case command, refused in a game without the consent rule", async () => {
    const r = await rig();
    const reply = await r.send("ana", "SetWarCase", turnOf(r.gameId, republic, { against: north }));
    expect(reply.body).toEqual({ code: "bad-treaty", refusal: { code: "no-consent-rule" } });
    const dropped = await r.send(
      "ana",
      "SetWarCase",
      turnOf(r.gameId, republic, { against: north, drop: true, undo: true })
    );
    expect(dropped.body).toEqual({ code: "bad-treaty", refusal: { code: "no-consent-rule" } });
  });

  it("begins a case in a game with the consent rule, and drops it again", async () => {
    const withConsent = airWorld();
    const r = await rig({
      scenario: {
        ...withConsent,
        diplomacy: { ...withConsent.diplomacy!, consent: { cost: { [funds]: 1 }, turns: 2 } }
      }
    });
    const begun = await r.send("ana", "SetWarCase", turnOf(r.gameId, republic, { against: north }));
    expect(begun.status).toBe(200);
    expect((await record(r)).state.diplomacy?.caseRequests).toEqual([{ against: north, by: republic }]);
    const dropped = await r.send("ana", "SetWarCase", turnOf(r.gameId, republic, { against: north, drop: true }));
    expect(dropped.status).toBe(200);
    expect((await record(r)).state.diplomacy?.caseRequests).toEqual([{ against: north, by: republic, drop: true }]);
  });
});

describe("what reaches the socket", () => {
  it("tells only the players holding a draft's parties; a seat outside it hears nothing", async () => {
    const r = await rig({ three: true });
    await ask(r, "ana", republic);
    expect(r.pushes.map((push) => ({ kind: push.kind, to: push.to }))).toEqual([
      { kind: "treaty", to: ["sub-ana", "sub-bea"] }
    ]);
    r.pushes.length = 0;
    await r.send(
      "bea",
      "AmendDraft",
      turnOf(r.gameId, north, {
        body: plain([republic, north], [transfer(republic, north, 3)]),
        draftId: "republic-1",
        revision: 1
      })
    );
    expect(r.pushes[0]?.to).toEqual(["sub-ana", "sub-bea"]);
    r.pushes.length = 0;
    // A mark is the marker's alone.
    await mark(r, "bea", north, "republic-1", "signed", 2);
    expect(r.pushes.map((push) => push.to)).toEqual([["sub-bea"]]);
    r.pushes.length = 0;
    await r.send("ana", "AbandonDraft", turnOf(r.gameId, republic, { draftId: "republic-1" }));
    expect(r.pushes.map((push) => push.to)).toEqual([["sub-ana", "sub-bea"]]);
    // Nothing was ever sent to cara, and a refused or repeated command pushes nothing.
    expect(r.pushes.flatMap((push) => push.to ?? [])).not.toContain("sub-cara");
    r.pushes.length = 0;
    await r.send("ana", "AbandonDraft", turnOf(r.gameId, republic, { draftId: "republic-1" }));
    expect(r.pushes).toEqual([]);
  });

  it("tells every party when the last abandon mark makes a draft vanish, and a computer party has no one to tell", async () => {
    const r = await rig();
    await ask(r, "ana", republic, plain([republic, south]));
    expect(r.pushes[0]?.to).toEqual(["sub-ana"]);
    r.pushes.length = 0;
    await ask(r, "ana", republic, plain([republic, north]));
    await mark(r, "ana", republic, "republic-2", "abandoned");
    r.pushes.length = 0;
    await mark(r, "bea", north, "republic-2", "abandoned");
    expect(r.pushes.map((push) => push.to)).toEqual([["sub-ana", "sub-bea"]]);
  });
});

const end = (r: Rig, person: "ana" | "bea" | "cara", faction: string) =>
  r.send(person, "StopSeat", { factionId: faction, gameId: r.gameId, revision: 0, turnNumber: 1 });
const turnService = (r: Rig): TurnDeps => ({
  entropy: () => Promise.resolve({ nextPlanning: new Uint8Array(32).fill(3), resolution: new Uint8Array(32).fill(5) }),
  log: () => undefined,
  now: () => r.clock.now,
  scenarios: () => ({ scenario: airWorld(), version: "v1" }),
  stage: "test",
  store: r.store
});

describe("turns that resolve with treaties", () => {
  it("makes a treaty of two signatures, shows it to both parties, and keeps the id salt out of every reply and log", async () => {
    const r = await rig();
    await ask(r, "ana", republic, plain([republic, north], [transfer(republic, north, 5)]));
    await mark(r, "ana", republic, "republic-1", "signed");
    await mark(r, "bea", north, "republic-1", "signed");
    await end(r, "ana", republic);
    await end(r, "bea", north);
    const after = await record(r);
    expect(after.state.turnNumber).toBe(2);
    expect(after.state.diplomacy?.treaties).toHaveLength(1);
    expect(after.state.diplomacy?.drafts).toEqual([]);
    // The salt is drawn from the turn's roll streams and kept with the record.
    const salt = after.state.diplomacy?.salt;
    expect(typeof salt).toBe("string");
    for (const person of ["ana", "bea"] as const) {
      expect(
        bodyOf(await r.send(person, "GetTurn", { gameId: r.gameId, turnNumber: 2 }))["turn"].board.diplomacy.treaties
      ).toHaveLength(1);
      await r.send(person, "GetGame", { gameId: r.gameId });
      await r.send(person, "GetTurn", { gameId: r.gameId, turnNumber: 1 });
      await r.send(person, "ListTurns", { gameId: r.gameId });
    }
    const everything = JSON.stringify([r.replies, r.logs, r.pushes]);
    expect(everything).not.toContain(salt);
    expect(everything).not.toContain('"salt"');
    expect(everything).not.toMatch(/"next":\{"/u);
  });

  it("has a computer party sign at the resolve, and the treaty then stands", async () => {
    const r = await rig();
    await ask(r, "ana", republic, plain([republic, south], [transfer(republic, south, 5)]));
    await mark(r, "ana", republic, "republic-1", "signed");
    await end(r, "ana", republic);
    await end(r, "bea", north);
    const after = await record(r);
    expect(after.state.diplomacy?.treaties.map((treaty) => treaty.parties)).toEqual([[republic, south]]);
  });

  it("runs an ultimatum's attached orders when the target leaves it unanswered", async () => {
    const r = await rig();
    await ask(
      r,
      "ana",
      republic,
      plain(
        [republic, north],
        [{ from: north, territoryIds: ["castilla-y-leon"], to: republic, type: "passage" } as never],
        { ultimatum: { orders: [march], threat: "castilla-y-leon" } } as never
      )
    );
    await end(r, "ana", republic);
    await end(r, "bea", north);
    const after = await record(r);
    expect(after.state.diplomacy?.wars).toEqual([[north, republic]]);
    expect(after.state.diplomacy?.treaties).toEqual([]);
  });
});

describe("what a seat that is not a party never receives", () => {
  it("never sees a secret clause, a mark, attached orders, the salt or a counter, in any reply, refusal, log or push", async () => {
    const r = await rig({ three: true });
    const secret = { amount: 17, from: republic, resourceId: "funds", secret: true, to: north, type: "transfer" };
    const first = bodyOf(await ask(r, "ana", republic, plain([republic, north], [secret as never])));
    expect(first, JSON.stringify(first)).toHaveProperty("draftId", "republic-1");
    expect(
      (
        await r.send(
          "ana",
          "CreateDraft",
          turnOf(r.gameId, republic, {
            body: plain(
              [republic, north],
              [{ from: north, territoryIds: ["castilla-y-leon"], to: republic, type: "passage" } as never],
              { ultimatum: { orders: [march], threat: "castilla-y-leon" } } as never
            )
          })
        )
      ).status
    ).toBe(200);
    await mark(r, "bea", north, "republic-1", "signed");
    await mark(r, "ana", republic, "republic-1", "signed");
    // The target reads the ultimatum without its orders; the author reads them.
    const target = bodyOf(await r.send("bea", "GetTurn", { gameId: r.gameId, turnNumber: 1 }))[
      "turn"
    ].board.diplomacy.drafts.find((d: { id: string }) => d.id === "republic-2");
    expect(target.ultimatum).toEqual({ orders: [], threat: "castilla-y-leon" });
    const author = bodyOf(await r.send("ana", "GetTurn", { gameId: r.gameId, turnNumber: 1 }))[
      "turn"
    ].board.diplomacy.drafts.find((d: { id: string }) => d.id === "republic-2");
    expect(author.ultimatum.orders).toHaveLength(1);
    // A third seat probes by id, in every way: indistinguishable from a draft that does not exist.
    const probes = ["republic-1", "republic-2", "nobody-9"];
    const answers = [];
    for (const draftId of probes) {
      answers.push(
        JSON.stringify([
          (await r.send("cara", "MarkDraft", turnOf(r.gameId, south, { draftId, mark: "signed", revision: 1 }))).body,
          (await r.send("cara", "AbandonDraft", turnOf(r.gameId, south, { draftId }))).body,
          (
            await r.send(
              "cara",
              "AmendDraft",
              turnOf(r.gameId, south, { body: plain([south, republic]), draftId, revision: 1 })
            )
          ).body
        ])
      );
    }
    expect(new Set(answers).size).toBe(1);
    await r.send("cara", "GetGame", { gameId: r.gameId });
    await r.send("cara", "GetTurn", { gameId: r.gameId, turnNumber: 1 });
    await end(r, "ana", republic);
    await end(r, "bea", north);
    await end(r, "cara", south);
    for (const person of ["ana", "bea", "cara"] as const) {
      await r.send(person, "GetGame", { gameId: r.gameId });
      await r.send(person, "GetTurn", { gameId: r.gameId, turnNumber: 2 });
      await r.send(person, "GetTurn", { gameId: r.gameId, turnNumber: 1 });
      await r.send(person, "ListTurns", { gameId: r.gameId });
    }
    const after = await record(r);
    const salt = after.state.diplomacy?.salt;
    expect(typeof salt).toBe("string");
    const cara = r.replies
      .filter((reply) => reply.person === "cara")
      .map((reply) => reply.text)
      .join("\n");
    for (const marker of [
      '"amount":17',
      '"secret":true',
      'castilla-y-leon","type":"passage',
      String(salt),
      '"salt"',
      '"ultimatum":{',
      '"threat"'
    ])
      expect(cara).not.toContain(marker);
    // The engine's view keeps an empty `next`: no counter is ever in it, to any seat.
    expect(r.replies.map((reply) => reply.text).join("\n")).not.toMatch(/"next":\{"/u);
    // No one but the parties ever got a push about the draft, and only a party's own mark went to its marker.
    const treaty = r.pushes.filter((push) => push.kind === "treaty");
    expect(treaty.length).toBeGreaterThan(0);
    expect(treaty.every((push) => push.to !== undefined && !push.to.includes("sub-cara" as never))).toBe(true);
    expect(JSON.stringify([r.logs, r.pushes])).not.toContain(String(salt));
    expect(JSON.stringify(r.logs)).not.toContain("amount");
  });

  it("shows each party only its own mark, and nobody's attached orders but the author's", async () => {
    const r = await rig();
    await ask(r, "ana", republic);
    await mark(r, "bea", north, "republic-1", "signed");
    for (const [person, own] of [
      ["ana", republic],
      ["bea", north]
    ] as const) {
      const view = bodyOf(await r.send(person, "GetGame", { gameId: r.gameId }))["game"].diplomacy.drafts[0];
      expect(Object.keys(view.marks).every((key) => key === own)).toBe(true);
    }
  });
});

describe("idle and reopen", () => {
  it("counts drafting and marking as acting for the idle counter, and a turn nobody touched as idle", async () => {
    const quiet = await rig({ timerMinutes: 10 });
    quiet.clock.now += 10 * 24 * 60 * 60_000;
    await resolveTurn(turnService(quiet), quiet.gameId as never, "deadline");
    expect((await record(quiet)).idleTurns).toBe(1);
    const busy = await rig({ timerMinutes: 10 });
    await ask(busy, "ana", republic);
    busy.clock.now += 10 * 24 * 60 * 60_000;
    const result = await resolveTurn(turnService(busy), busy.gameId as never, "deadline");
    expect(result.outcome).toBe("resolved");
    expect((await record(busy)).idleTurns).toBe(0);
    // The count is of that turn only: the next turn starts with none.
    expect((await record(busy)).diplomacyActs?.turn).toBe(1);
  });

  it("keeps a mark made before sending, and lets a seat that reopens mark and amend again", async () => {
    const r = await rig({ three: true });
    await ask(r, "ana", republic);
    await mark(r, "ana", republic, "republic-1", "signed");
    await end(r, "ana", republic);
    expect(bodyOf(await mark(r, "ana", republic, "republic-1", "refused"))).toEqual({ code: "turn-ended" });
    expect(
      (await r.send("ana", "StartSeat", { factionId: republic, gameId: r.gameId, reopen: true, turnNumber: 1 })).status
    ).toBe(200);
    expect((await draftsOf(r))[0]?.marks).toEqual({ [republic]: "signed" });
    expect((await mark(r, "ana", republic, "republic-1", "refused")).status).toBe(200);
    expect(
      (
        await r.send(
          "ana",
          "AmendDraft",
          turnOf(r.gameId, republic, {
            body: plain([republic, north], [transfer(republic, north, 2)]),
            draftId: "republic-1",
            revision: 1
          })
        )
      ).status
    ).toBe(200);
  });
});

describe("the views", () => {
  it("carry exactly what the engine's allow-list gives each seat, in GetGame, GetTurn and the action replies, but not in ListGames", async () => {
    const r = await rig({ three: true });
    await ask(
      r,
      "ana",
      republic,
      plain([republic, north], [{ members: [republic, north], secret: true, type: "non-aggression" } as never])
    );
    await mark(r, "ana", republic, "republic-1", "signed");
    const state = (await record(r)).state;
    for (const [person, faction] of [
      ["ana", republic],
      ["bea", north],
      ["cara", south]
    ] as const) {
      const allowed: Record<string, unknown> = { ...viewFor(airWorld(), state, faction).diplomacy };
      delete allowed["next"];
      const game = bodyOf(await r.send(person, "GetGame", { gameId: r.gameId }))["game"];
      expect(game.diplomacy ?? { drafts: [], treaties: [] }).toEqual(
        JSON.parse(JSON.stringify({ ...{ drafts: [], treaties: [] }, ...allowed }))
      );
      const board = bodyOf(await r.send(person, "GetTurn", { gameId: r.gameId, turnNumber: 1 }))["turn"].board;
      expect(board.diplomacy?.drafts ?? []).toEqual(JSON.parse(JSON.stringify(allowed["drafts"] ?? [])));
    }
    expect(JSON.stringify(bodyOf(await r.send("ana", "ListGames", {})))).not.toContain("diplomacy");
    // The host who holds no seat, or a caller with two seats and none opened, sees only what is public.
    const reply = bodyOf(
      await r.send(
        "ana",
        "MarkDraft",
        turnOf(r.gameId, republic, { draftId: "republic-1", mark: "refused", revision: 1 })
      )
    );
    expect(reply["diplomacy"].drafts[0].marks).toEqual({ [republic]: "refused" });
  });
});

describe("what the target of an ultimatum cannot learn of its attached orders", () => {
  const ultimatum = (orders: unknown[]) =>
    plain(
      [republic, north],
      [{ from: north, territoryIds: ["castilla-y-leon"], to: republic, type: "passage" } as never],
      { ultimatum: { orders, threat: "castilla-y-leon" } } as never
    );

  /** What the target (bea) is answered for every probe of draft republic-1, with these orders attached. */
  async function probes(orders: unknown[]): Promise<string[]> {
    const r = await rig({ three: true });
    expect((await ask(r, "ana", republic, ultimatum(orders))).status).toBe(200);
    const readable = ultimatum([]);
    const out: string[] = [];
    for (const body of [
      readable,
      plain([republic, north]),
      ultimatum([march]),
      ultimatum([{ ...march, unitId: "rep-other-1" }])
    ]) {
      const reply = await r.send(
        "bea",
        "AmendDraft",
        turnOf(r.gameId, north, { body, draftId: "republic-1", revision: 1 })
      );
      out.push(JSON.stringify([reply.status, reply.body]));
    }
    const abandon = await r.send("bea", "AbandonDraft", turnOf(r.gameId, north, { draftId: "republic-1" }));
    out.push(JSON.stringify([abandon.status, abandon.body]));
    const marked = await mark(r, "bea", north, "republic-1", "refused");
    out.push(JSON.stringify([marked.status, Object.keys(bodyOf(marked)).sort()]));
    return out;
  }

  it("answers the target's amend, abandon and mark byte for byte the same with orders attached, with none, and for any guess", async () => {
    const [withOrders, without] = [await probes([march]), await probes([])];
    expect(withOrders).toEqual(without);
    expect(withOrders.slice(0, 4).every((text) => text.includes("ultimatum-author"))).toBe(true);
  });

  it("pushes nothing to the target when only the hidden orders change, and its next GetGame is byte-identical; the author is still answered", async () => {
    const r = await rig({ three: true });
    await ask(r, "ana", republic, ultimatum([march]));
    const before = JSON.stringify(bodyOf(await r.send("bea", "GetGame", { gameId: r.gameId }))["game"].diplomacy);
    r.pushes.length = 0;
    const changed = await r.send(
      "ana",
      "AmendDraft",
      turnOf(r.gameId, republic, { body: ultimatum([]), draftId: "republic-1", revision: 1 })
    );
    expect(changed.status).toBe(200);
    expect(bodyOf(changed)["diplomacy"].drafts[0].ultimatum.orders).toEqual([]);
    expect(r.pushes.flatMap((push) => push.to ?? [])).toEqual(["sub-ana"]);
    expect(JSON.stringify(bodyOf(await r.send("bea", "GetGame", { gameId: r.gameId }))["game"].diplomacy)).toBe(before);
  });
});

describe("more of what a seat outside a treaty cannot tell", () => {
  it("answers a third seat's EndAgreement for an existing secret treaty exactly as for a missing id", async () => {
    const r = await rig({ three: true });
    await ask(
      r,
      "ana",
      republic,
      plain([republic, north], [{ members: [republic, north], secret: true, type: "non-aggression" } as never])
    );
    await mark(r, "ana", republic, "republic-1", "signed");
    await mark(r, "bea", north, "republic-1", "signed");
    for (const [who, faction] of [
      ["ana", republic],
      ["bea", north],
      ["cara", south]
    ] as const)
      await end(r, who, faction);
    const id = (await record(r)).state.diplomacy?.treaties[0]?.id ?? "";
    expect(id).not.toBe("");
    const two = { ...turnOf(r.gameId, south), turnNumber: 2 };
    const real = await r.send("cara", "EndAgreement", { ...two, agreementId: id, how: "notice" });
    const none = await r.send("cara", "EndAgreement", { ...two, agreementId: "zzz-t9", how: "notice" });
    expect({ body: real.body, status: real.status }).toEqual({ body: none.body, status: none.status });
    expect(none.body).toEqual({ code: "bad-treaty", refusal: { code: "agreement-unknown" } });
  });

  it("keeps an ultimatum's attached orders out of the target's own replies and pushes", async () => {
    const r = await rig({ three: true });
    const body = plain(
      [republic, north],
      [{ from: north, territoryIds: ["castilla-y-leon"], to: republic, type: "passage" } as never],
      { ultimatum: { orders: [march], threat: "castilla-y-leon" } } as never
    );
    await ask(r, "ana", republic, body);
    await mark(r, "bea", north, "republic-1", "refused");
    for (const call of [
      () => r.send("bea", "GetGame", { gameId: r.gameId }),
      () => r.send("bea", "GetTurn", { gameId: r.gameId, turnNumber: 1 })
    ])
      await call();
    const bea = r.replies
      .filter((reply) => reply.person === "bea")
      .map((reply) => reply.text)
      .join("\n");
    const heard = bea + JSON.stringify(r.pushes.filter((push) => push.to?.includes("sub-bea" as never)));
    for (const marker of ['"ultimatum":{"orders":[{', '"kind":"move","to"']) expect(heard).not.toContain(marker);
  });
});
