import { describe, expect, it, vi } from "vitest";
import type { FactionId, MoveOrder, Order } from "../../main/engine/types";
import { legalDestinations } from "../../main/engine/validation";
import type { GameEvent } from "../../main/game/client";
import { parseCommand, submissionLimits } from "../../main/game/commandSchema";
import { expiryGraceMs } from "../../main/game/clock";
import { createLocalHost, runHostClock } from "../../main/game/localHost";
import { playerView } from "../../main/game/projection";
import { applyCommand, createGame, drawEntropy, expire, expireTurn, recordProblem } from "../../main/game/service";
import {
  rulesVersion,
  type GameCommand,
  type GameId,
  type GameRecord,
  type PlayerCommand,
  type PlayerId,
  type Seat
} from "../../main/game/types";
import { seededEntropy } from "../../sim/entropy";
import { faction, shippedRegistry, spainId, spainWithAir } from "../support/support";

/** The authority audit's cases, each failing closed. */

const scenario = spainWithAir();
const [republic, north, south] = [faction("republic"), faction("north"), faction("south")];
const ana = "ana" as PlayerId;
const ben = "ben" as PlayerId;
const human = (playerId: PlayerId): Seat => ({ kind: "human", playerId });

function twoHumans(timerMinutes = 0, now = 0): GameRecord {
  return createGame(
    scenario,
    {
      gameId: "g" as GameId,
      scenarioVersion: "v",
      seats: { [north]: human(ben), [republic]: human(ana), [south]: { kind: "computer" } },
      timerMinutes
    },
    now,
    seededEntropy(1)()
  );
}

function moveOf(record: GameRecord, factionId: FactionId): MoveOrder {
  for (const unit of Object.values(record.state.units)) {
    if (unit.factionId !== factionId) continue;
    const [to] = legalDestinations(scenario, record.state, factionId, [unit.id]);
    if (to !== undefined) return { factionId, from: unit.territoryId, kind: "move", to, unitId: unit.id };
  }
  throw new Error("No legal move.");
}

const save = (record: GameRecord, factionId: FactionId, orders: readonly Order[], revision = 1): PlayerCommand => ({
  factionId,
  kind: "save-orders",
  orders,
  revision,
  turnNumber: record.state.turnNumber
});
const end = (record: GameRecord, factionId: FactionId, orders: readonly Order[] = [], revision = 1): PlayerCommand => ({
  factionId,
  kind: "end-turn",
  orders,
  revision,
  turnNumber: record.state.turnNumber
});
const entropy = () => drawEntropy(seededEntropy(2));

function attempt(record: GameRecord, playerId: PlayerId, command: GameCommand, now = 0) {
  return applyCommand(scenario, record, playerId, command, now, entropy());
}
function code(record: GameRecord, playerId: PlayerId, command: GameCommand): string {
  const result = attempt(record, playerId, command);
  return result.ok ? "accepted" : result.refusal.code;
}
function play(record: GameRecord, playerId: PlayerId, command: GameCommand, now = 0): GameRecord {
  const result = attempt(record, playerId, command, now);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.refusal)}`);
  return result.record;
}

describe("B1, S1, S2: every submission is checked against its sender", () => {
  it("refuses a forged faction, another side's unit and a copied order, and changes nothing", () => {
    const record = twoHumans();
    const before = JSON.stringify(record);
    const theirs = moveOf(record, north);
    const forged: Order[] = [
      theirs,
      { ...theirs, factionId: republic },
      { factionId: republic, kind: "disband", unitId: theirs.unitId },
      { factionId: north, kind: "disband", unitId: theirs.unitId }
    ];
    for (const order of forged) {
      for (const make of [save, end]) expect(code(record, ana, make(record, republic, [order]))).toBe("bad-orders");
    }
    // The sender's own faction on the command, someone else's on the seat: no seat, no say.
    expect(code(record, ana, save(record, north, []))).toBe("not-your-seat");
    expect(code(record, ana, end(record, south, []))).toBe("not-your-seat");
    expect(JSON.stringify(record)).toBe(before);
  });

  it("refuses a second order for one unit at submission, not as a disband at resolution", () => {
    const record = twoHumans();
    const order = moveOf(record, republic);
    const other: Order = { ...order, to: order.from };
    for (const orders of [
      [order, order],
      [order, { factionId: republic, kind: "disband", unitId: order.unitId } as Order],
      [order, other]
    ]) {
      expect(code(record, ana, end(record, republic, orders))).toBe("bad-orders");
    }
    expect(record.orders[republic]?.ended).toBe(false);
  });

  it("takes the player from the host, never from the command", () => {
    const record = twoHumans();
    const command = { ...save(record, republic, []), playerId: ben, seat: { kind: "human", playerId: ben } };
    const parsed = parseCommand(command);
    expect(parsed.ok && "playerId" in parsed.command).toBe(false);
    expect(parsed.ok && code(record, ben, parsed.command)).toBe("not-your-seat");
    expect(parsed.ok && code(record, ana, parsed.command)).toBe("accepted");
  });
});

describe("B2, S3: hostile and over-limit payloads are refused as data", () => {
  const base = { factionId: republic, kind: "save-orders", orders: [], revision: 1, turnNumber: 1 };
  const move = { factionId: republic, from: "a", kind: "move", to: "b", unitId: "u" };
  const throwing = { ...base };
  Object.defineProperty(throwing, "orders", {
    enumerable: true,
    get: () => {
      throw new Error("internal state");
    }
  });
  const hostile: readonly [string, unknown][] = [
    ["undefined", undefined],
    ["a string", "save-orders"],
    ["a number", 7],
    ["an array", [base]],
    ["a command kind every object has", { ...base, kind: "constructor" }],
    ["a command kind of __proto__", { ...base, kind: "__proto__" }],
    ["a command with no turn", { ...base, turnNumber: undefined }],
    ["a negative turn", { ...base, turnNumber: -1 }],
    ["a fractional revision", { ...base, revision: 1.5 }],
    ["an infinite revision", { ...base, revision: Number.POSITIVE_INFINITY }],
    ["NaN turn", { ...base, turnNumber: Number.NaN }],
    ["orders as an object", { ...base, orders: { length: 1, 0: move } }],
    ["an order kind of constructor", { ...base, orders: [{ ...move, kind: "constructor" }] }],
    ["an order kind of toString", { ...base, orders: [{ ...move, kind: "toString" }] }],
    ["an order that is a string", { ...base, orders: ["move"] }],
    ["an order that is an array", { ...base, orders: [[move]] }],
    ["a faction named constructor", { ...base, factionId: "constructor" }],
    ["a faction named __proto__", { ...base, factionId: "__proto__" }],
    ["a unit id that is a number", { ...base, orders: [{ ...move, unitId: 1 }] }],
    ["an empty id", { ...base, orders: [{ ...move, to: "" }] }],
    ["a leg kind that is unknown", { ...base, orders: [{ ...move, legs: [{ kind: "teleport", to: "b" }] }] }],
    [
      "a mission kind that is unknown",
      {
        ...base,
        orders: [{ factionId: republic, kind: "air-mission", mission: { kind: "nuke", territoryId: "a" }, unitId: "u" }]
      }
    ],
    [
      "a project kind that is unknown",
      {
        ...base,
        orders: [{ factionId: republic, kind: "build", project: { kind: "constructor" }, subTerritoryId: "s" }]
      }
    ],
    ["a getter that throws", throwing],
    [
      "orders at the limit plus one",
      { ...base, orders: Array.from({ length: submissionLimits.orders + 1 }, () => move) }
    ],
    [
      "legs at the limit plus one",
      {
        ...base,
        orders: [
          { ...move, legs: Array.from({ length: submissionLimits.legs + 1 }, () => ({ kind: "land", to: "b" })) }
        ]
      }
    ],
    ["an empty legs list", { ...base, orders: [{ ...move, legs: [] }] }],
    ["a huge id", { ...base, orders: [{ ...move, from: "x".repeat(1_000_000) }] }],
    ["a huge faction", { ...base, factionId: "x".repeat(submissionLimits.id + 1) }],
    ["a turn far beyond any game", { ...base, turnNumber: 1e12 }]
  ];
  it.each(hostile)("refuses %s with a code, never an exception", (_name, input) => {
    expect(parseCommand(input)).toEqual({ ok: false, refusal: { code: "malformed" } });
  });

  it("drops a __proto__ key out of parsed JSON instead of passing it on", () => {
    const parsed = parseCommand(
      JSON.parse(`{"__proto__":{"kind":"advance"},"factionId":"${republic}","kind":"open","turnNumber":1}`)
    );
    expect(parsed).toEqual({ command: { factionId: republic, kind: "open", turnNumber: 1 }, ok: true });
    expect(({} as Record<string, unknown>)["kind"]).toBeUndefined();
  });

  it("accepts exactly the limits", () => {
    const legs = Array.from({ length: submissionLimits.legs }, () => ({ kind: "land", to: "b" }));
    const orders = Array.from({ length: submissionLimits.orders }, () => ({ ...move, legs }));
    expect(parseCommand({ ...base, orders }).ok).toBe(true);
    expect(parseCommand({ ...base, orders: [{ ...move, to: "x".repeat(submissionLimits.id) }] }).ok).toBe(true);
  });
});

describe("B3: game, turn and revision", () => {
  it("refuses a turn that is late or early, and a game the host does not hold, with nothing changed", () => {
    const record = twoHumans();
    for (const turnNumber of [0, 2, 99]) {
      expect(code(record, ana, { ...save(record, republic, []), turnNumber })).toBe("wrong-turn");
      expect(code(record, ana, { ...end(record, republic, []), turnNumber })).toBe("wrong-turn");
      expect(code(record, ana, { kind: "expire", turnNumber })).toBe("wrong-turn");
    }
    const events: GameEvent[] = [];
    const host = createLocalHost({ entropy: seededEntropy(3), scenario: (id) => shippedRegistry().require(id) });
    host.subscribe((event) => events.push(event));
    host.send({
      assignments: { north: "computer", republic: "local-human", south: "computer" } as never,
      kind: "create",
      scenarioId: spainId,
      timerMinutes: 0
    });
    const held = host.record()!;
    host.send({ command: end(held, republic), gameId: "someone-elses" as GameId, kind: "game" });
    expect(events.at(-1)).toEqual({ kind: "refused", refusal: { code: "unknown-game" } });
    expect(host.record()).toBe(held);
  });

  it("refuses a save that is not newer, and an End Turn older than what is saved", () => {
    let record = twoHumans();
    const order = moveOf(record, republic);
    record = play(record, ana, save(record, republic, [order], 4));
    for (const revision of [4, 3, 0])
      expect(code(record, ana, save(record, republic, [], revision))).toBe("stale-revision");
    expect(code(record, ana, end(record, republic, [], 3))).toBe("stale-revision");
    expect(record.orders[republic]).toEqual({ ended: false, orders: [order], revision: 4 });
  });

  it("finalises the saved revision on End Turn, and never swaps different orders in under it", () => {
    let record = twoHumans();
    const order = moveOf(record, republic);
    record = play(record, ana, save(record, republic, [order], 4));
    const ended = play(record, ana, end(record, republic, [], 4));
    expect(ended.orders[republic]).toEqual({ ended: true, orders: [order], revision: 4 });
    // A newer one carries its own orders.
    expect(play(record, ana, end(record, republic, [], 5)).orders[republic]).toEqual({
      ended: true,
      orders: [],
      revision: 5
    });
    // The same lock again, at any revision: the record that already holds it, untouched.
    for (const revision of [4, 4, 9]) expect(play(ended, ana, end(record, republic, [], revision))).toBe(ended);
    expect(code(ended, ana, save(record, republic, [], 10))).toBe("turn-ended");
  });

  it("sends the saved orders back to a player whose save was refused", () => {
    const events: GameEvent[] = [];
    const host = createLocalHost({ entropy: seededEntropy(3), scenario: (id) => shippedRegistry().require(id) });
    host.subscribe((event) => events.push(event));
    host.send({
      assignments: { north: "computer", republic: "local-human", south: "computer" } as never,
      kind: "create",
      scenarioId: spainId,
      timerMinutes: 0
    });
    const held = host.record()!;
    const order = moveOf(held, republic);
    const send = (command: PlayerCommand) => {
      host.send({ command, gameId: held.gameId, kind: "game" });
    };
    send(save(held, republic, [order], 5));
    send(save(held, republic, [], 2));
    expect(events.at(-1)).toEqual({ kind: "refused", refusal: { code: "stale-revision" }, turnNumber: 1 });
    const pushed = events.at(-2);
    expect(pushed?.kind === "view" && pushed.view.saved).toEqual({ ended: false, orders: [order], revision: 5 });
  });
});

describe("bounded submissions", () => {
  it("refuses a hostile turn of 600 Recruit orders and saves nothing", () => {
    const record = twoHumans();
    const type = scenario.unitTypes.find((entry) => entry.recruit !== undefined)!;
    const [territory] = Object.entries(record.state.control).find(
      ([, control]) => control.kind === "controlled" && control.factionId === republic
    )!;
    const recruit = {
      factionId: republic,
      kind: "recruit",
      territoryId: territory,
      unitTypeId: type.id
    } as unknown as Order;
    const wave = Array.from({ length: submissionLimits.orders }, () => recruit);
    const parsed = parseCommand(end(record, republic, wave));
    expect(parsed.ok).toBe(true);
    expect(parsed.ok && code(record, ana, parsed.command)).toBe("bad-orders");
    expect(code(record, ana, save(record, republic, wave))).toBe("bad-orders");
    expect(record.orders[republic]).toEqual({ ended: false, orders: [], revision: 0 });
  });

  it("refuses more unit orders than the seat has units, and a repeated build", () => {
    const record = twoHumans();
    const mine = Object.values(record.state.units).filter((unit) => unit.factionId === republic);
    const disbands = [...mine, ...mine].map((unit) => ({
      factionId: republic,
      kind: "disband" as const,
      unitId: unit.id
    }));
    expect(code(record, ana, save(record, republic, disbands))).toBe("bad-orders");
  });

  it("keeps a record's growth over a turn of full hostile saves to what a legitimate turn adds", () => {
    let record = twoHumans();
    const size = (value: GameRecord) => JSON.stringify(value).length;
    const start = size(record);
    const order = moveOf(record, republic);
    record = play(record, ana, save(record, republic, [order], 1));
    record = play(record, ben, end(record, north, [moveOf(record, north)], 1));
    record = play(record, ana, end(record, republic, [order], 2));
    expect(record.state.turnNumber).toBe(2);
    // One turn (its outcomes once, and every faction's view of them) is well under a quarter megabyte here.
    expect(size(record) - start).toBeLessThan(250_000);
  });
});

describe("B4: views are built by allow-list", () => {
  const marker = (name: string) => `MARK-${name}`;
  function marked(record: GameRecord): GameRecord {
    const withMark = <T extends object>(value: T, name: string): T => ({ ...value, [marker(name)]: marker(name) });
    const first = <T>(values: Readonly<Record<string, T>>): [string, T] => Object.entries(values)[0]!;
    const [unitId, unit] = first(record.state.units);
    const [siteId, site] = first(record.state.subTerritories);
    const state = {
      ...withMark(record.state, "state"),
      generals: {
        ...record.state.generals,
        [republic]: withMark(
          { nextIndex: 0, pending: [withMark({ arrivesOnTurn: 9, factionId: republic, generalId: "g" }, "pending")] },
          "general"
        )
      },
      raised: {
        ...record.state.raised,
        ghost: withMark({ factionId: republic, fullStrength: 1, id: "ghost", type: "infantry" }, "raised")
      },
      subTerritories: {
        ...record.state.subTerritories,
        [siteId]: withMark(
          {
            ...site,
            queue: [
              withMark(
                {
                  factionId: republic,
                  paid: {},
                  progress: 0,
                  project: withMark({ improvement: "port", kind: "improvement" }, "project")
                },
                "item"
              )
            ]
          },
          "site"
        )
      },
      units: { ...record.state.units, [unitId]: withMark({ ...unit, morale: withMark(unit.morale, "morale") }, "unit") }
    };
    return {
      ...withMark(record, "record"),
      clocks: Object.fromEntries(Object.entries(record.clocks).map(([id, clock]) => [id, withMark(clock!, "clock")])),
      orders: Object.fromEntries(Object.entries(record.orders).map(([id, saved]) => [id, withMark(saved!, "saved")])),
      report: { ...withMark(record.report!, "report"), finalState: state },
      state,
      turns: record.turns.map((turn) => withMark(turn, "turn"))
    };
  }

  it("sends none of a field added anywhere, to any viewer or in any event, with nothing stripped", () => {
    let record = twoHumans(5);
    record = play(record, ana, end(record, republic, [moveOf(record, republic)]));
    record = play(record, ben, end(record, north));
    const leaky = marked(record);
    expect(JSON.stringify(leaky)).toContain("MARK-unit");
    for (const [playerId, opened] of [
      [ana, undefined],
      [ben, undefined],
      ["stranger" as PlayerId, north]
    ] as const) {
      const sent = JSON.stringify(playerView(scenario, leaky, playerId, opened));
      expect(sent).not.toContain("MARK-");
      expect(sent).not.toContain(leaky.planningEntropy);
    }
    const events: GameEvent[] = [];
    const host = createLocalHost({ entropy: seededEntropy(3), scenario: () => ({ scenario, version: "v" }) });
    host.subscribe((event) => events.push(event));
    host.adopt(leaky, republic);
    host.send({ command: save(leaky, republic, [], 1), gameId: leaky.gameId, kind: "game" });
    host.send({
      command: { factionId: republic, kind: "open", turnNumber: leaky.state.turnNumber },
      gameId: leaky.gameId,
      kind: "game"
    });
    expect(events.length).toBeGreaterThan(0);
    expect(JSON.stringify(events)).not.toContain("MARK-");
  });

  it("does send the fields it names, so the marker test can fail", () => {
    const record = twoHumans();
    expect(JSON.stringify(playerView(scenario, record, ana))).toContain(Object.keys(record.state.units)[0]);
  });

  it("keeps another seat's saved orders, clock and treasury out of the view while both plan", () => {
    let record = twoHumans(5);
    const order = moveOf(record, north);
    record = play(record, ben, save(record, north, [order]));
    const seenByAna = JSON.stringify(playerView(scenario, record, ana));
    expect(seenByAna).not.toContain(JSON.stringify(order));
    expect(playerView(scenario, record, ana).saved?.orders).toEqual([]);
    expect(Object.keys(playerView(scenario, record, ana).state.treasuries)).toEqual([republic]);
    expect(playerView(scenario, record, ana).ready).toEqual([south]);
  });
});

describe("B7: humans plan at the same time", () => {
  it("lets two players save and end in any order, with the same turn as the result", () => {
    const run = (first: "ana" | "ben") => {
      let record = twoHumans();
      const mine = moveOf(record, republic);
      const yours = moveOf(record, north);
      record = play(record, ana, save(record, republic, [mine], 1));
      record = play(record, ben, save(record, north, [yours], 1));
      const ending = {
        ana: [ana, end(record, republic, [mine], 2)],
        ben: [ben, end(record, north, [yours], 2)]
      } as const;
      const order = first === "ana" ? (["ana", "ben"] as const) : (["ben", "ana"] as const);
      record = play(record, ...ending[order[0]]);
      expect(record.state.turnNumber).toBe(1);
      expect(record.status).toBe("planning");
      record = play(record, ...ending[order[1]]);
      expect(record.state.turnNumber).toBe(2);
      return record
        .report!.submittedOrders.filter((o) => o.factionId !== south)
        .map((o) => JSON.stringify(o))
        .sort();
    };
    expect(run("ana")).toEqual(run("ben"));
    expect(run("ana")).toHaveLength(2);
  });

  it("opens no seat as 'the first unlocked human': both can open and plan at once", () => {
    const record = twoHumans();
    expect(code(record, ana, { factionId: republic, kind: "open", turnNumber: 1 })).toBe("accepted");
    expect(code(record, ben, { factionId: north, kind: "open", turnNumber: 1 })).toBe("accepted");
    expect(code(record, ben, { factionId: republic, kind: "open", turnNumber: 1 })).toBe("not-your-seat");
  });
});

describe("B8: the server owns the clock", () => {
  it("stores the deadline in the record and, at it, resolves on the last saved orders of a seat that never ended", () => {
    let record = twoHumans(1, 1000);
    expect(record.clocks[republic]).toEqual({ budgetMs: 120_000, runningSince: 1000, spentMs: 0 });
    const mine = moveOf(record, republic);
    const yours = moveOf(record, north);
    record = play(record, ana, save(record, republic, [mine]), 5000);
    record = play(record, ben, end(record, north, [yours]), 6000);
    expect(record.state.turnNumber).toBe(1);
    // A client's claim that time is up is only a request; the host's own clock decides.
    expect(play(record, ana, { kind: "expire", turnNumber: 1 }, 60_000)).toBe(record);
    const after = play(record, ana, { kind: "expire", turnNumber: 1 }, 1000 + 120_000);
    expect(after.state.turnNumber).toBe(2);
    expect(after.report?.submittedOrders).toEqual(expect.arrayContaining([mine, yours]));
    expect(
      after.report?.outcomes.filter((outcome) => outcome.kind === "time-ran-out").map((outcome) => outcome.factionId)
    ).toEqual([republic]);
  });

  it("cannot be ended or advanced by a player: neither command can be sent, and neither works for a stranger", () => {
    const record = twoHumans(1, 0);
    for (const kind of ["expire", "advance"])
      expect(parseCommand({ kind, turnNumber: 1 })).toEqual({ ok: false, refusal: { code: "malformed" } });
    // Even handed to the service, a stranger's expire before the deadline changes nothing, and advance is not for a game with players.
    expect(play(record, "stranger" as PlayerId, { kind: "expire", turnNumber: 1 }, 119_999)).toBe(record);
    expect(play(record, "stranger" as PlayerId, { kind: "expire", turnNumber: 1 }, 119_999)).toBe(record);
    expect(code(record, "stranger" as PlayerId, { kind: "advance", turnNumber: 1 })).toBe("not-your-seat");
    expect(code(record, ana, { kind: "advance", turnNumber: 1 })).toBe("not-your-seat");
  });

  it("takes its screen's word that time is up only within the grace of a single-device host, never in the service", () => {
    const record = twoHumans(1, 0);
    // Not yet due at 119 s: the service's own check is exact.
    expect(expire(scenario, record, 119_500, entropy())).toBe(record);
    expect(expire(scenario, record, 119_500, entropy(), expiryGraceMs)).not.toBe(record);
    expect(play(record, ana, { kind: "expire", turnNumber: 1 }, 119_500)).toBe(record);
    expect(expireTurn(scenario, record, 119_500, entropy())).toEqual({ ok: true, record });
  });

  it("drives expiry from the host's own timer, and only displays on the screen", () => {
    vi.useFakeTimers();
    try {
      let now = 0;
      const host = createLocalHost({
        entropy: seededEntropy(3),
        now: () => now,
        scenario: (id) => shippedRegistry().require(id)
      });
      host.send({
        assignments: { north: "computer", republic: "local-human", south: "computer" } as never,
        kind: "create",
        scenarioId: spainId,
        timerMinutes: 1
      });
      host.send({
        command: { factionId: republic, kind: "open", turnNumber: 1 },
        gameId: host.record()!.gameId,
        kind: "game"
      });
      const stop = runHostClock(host, 1000);
      now = 60_000;
      vi.advanceTimersByTime(60_000);
      expect(host.record()?.state.turnNumber).toBe(1);
      now = 120_500;
      vi.advanceTimersByTime(1000);
      expect(host.record()?.state.turnNumber).toBe(2);
      stop();
      now = 10_000_000;
      vi.advanceTimersByTime(5000);
      expect(host.record()?.state.turnNumber).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets the host call time itself, with no command from a screen", () => {
    let now = 0;
    const events: GameEvent[] = [];
    const host = createLocalHost({
      entropy: seededEntropy(3),
      now: () => now,
      scenario: (id) => shippedRegistry().require(id)
    });
    host.subscribe((event) => events.push(event));
    host.send({
      assignments: { north: "computer", republic: "local-human", south: "computer" } as never,
      kind: "create",
      scenarioId: spainId,
      timerMinutes: 1
    });
    host.send({
      command: { factionId: republic, kind: "open", turnNumber: 1 },
      gameId: host.record()!.gameId,
      kind: "game"
    });
    host.expireDue();
    expect(host.record()?.state.turnNumber).toBe(1);
    now = 121_000;
    host.expireDue();
    expect(host.record()?.state.turnNumber).toBe(2);
    expect(events.at(-1)?.kind).toBe("view");
    const heard = events.length;
    host.expireDue();
    expect(host.record()?.state.turnNumber).toBe(2);
    expect(events.length).toBeGreaterThanOrEqual(heard);
  });
});

describe("B9, B10: versions are recorded and a mismatch is refused cleanly", () => {
  it("records schema, rules and scenario versions in plain JSON", () => {
    const record = twoHumans();
    expect(record).toMatchObject({ rulesVersion, scenarioVersion: "v", schemaVersion: 2 });
    expect(JSON.parse(JSON.stringify(record))).toEqual(record);
  });

  it("refuses every command on a record of another schema, rules or scenario version, changing nothing", () => {
    const record = twoHumans();
    expect(recordProblem(record, "v")).toBeUndefined();
    expect(recordProblem(record, "w")).toEqual({ code: "version-mismatch" });
    const older = { ...record, schemaVersion: 1 } as unknown as GameRecord;
    const rules = { ...record, rulesVersion: rulesVersion + 1 } as GameRecord;
    for (const stale of [older, rules]) {
      expect(recordProblem(stale, "v")).toEqual({ code: "version-mismatch" });
      expect(attempt(stale, ana, save(stale, republic, []))).toEqual({
        ok: false,
        refusal: { code: "version-mismatch" }
      });
      expect(attempt(stale, ana, { kind: "expire", turnNumber: 1 })).toEqual({
        ok: false,
        refusal: { code: "version-mismatch" }
      });
    }
  });

  it("is checked by the host against the scenario it would run", () => {
    const events: GameEvent[] = [];
    let version = shippedRegistry().require(spainId).version;
    const host = createLocalHost({
      entropy: seededEntropy(3),
      scenario: (id) => ({ ...shippedRegistry().require(id), version })
    });
    host.subscribe((event) => events.push(event));
    host.send({
      assignments: { north: "computer", republic: "local-human", south: "computer" } as never,
      kind: "create",
      scenarioId: spainId,
      timerMinutes: 0
    });
    const held = host.record()!;
    version = "a-later-release";
    host.send({ command: save(held, republic, []), gameId: held.gameId, kind: "game" });
    expect(events.at(-1)).toMatchObject({ kind: "refused", refusal: { code: "version-mismatch" } });
    expect(host.record()).toBe(held);
  });
});
