import { describe, expect, it } from "vitest";
import {
  answerSeatRequest,
  endSeatTurn,
  hasEnded,
  leaveSeat,
  openLobby,
  pastDeadline,
  pauseGame,
  requestSeat,
  sayInLobby,
  setReady,
  startGame,
  takeSeat,
  type Actor,
  type OnlineResult
} from "../../main/game/online";
import { chatOf } from "../../main/engine/chat/state";
import type { GameId, GameRecord, PlayerId } from "../../main/game/types";
import { faction, spainWithAir } from "../support/support";

const scenario = spainWithAir();
const [republic, north, nowhere] = [faction("republic"), faction("north"), faction("atlantis")];
const ana = "ana" as PlayerId;
const ben = "ben" as PlayerId;
const host: Actor = { host: true, playerId: ana };
const guest: Actor = { host: false, playerId: ben };
const bytes = new Uint8Array(32).fill(7);

function lobby(timerMinutes = 10): GameRecord {
  const record = openLobby(
    scenario,
    { gameId: "g" as GameId, hostId: ana, hostSeat: republic, scenarioVersion: "v", timerMinutes },
    0,
    bytes
  );
  if (record === undefined) throw new Error("no lobby");
  return record;
}

const recordOf = (result: OnlineResult): GameRecord => {
  if (!result.ok) throw new Error(result.refusal.code);
  return result.record;
};
const codeOf = (result: OnlineResult): string | undefined => (result.ok ? undefined : result.refusal.code);

/** A game in play with ana as the republic and ben as the north. */
function playing(timerMinutes = 10): GameRecord {
  const seated = recordOf(
    setReady(scenario, recordOf(takeSeat(scenario, lobby(timerMinutes), guest, north)), guest, true)
  );
  return recordOf(startGame(scenario, seated, host, { now: 1000, planning: bytes, scenarioVersion: "v" }));
}

describe("the lobby", () => {
  it("seats the host in the seat named, or the first, and refuses a seat the scenario lacks", () => {
    expect(lobby().seats[republic]).toEqual({ kind: "human", playerId: ana });
    expect(lobby().phase).toBe("lobby");
    const first = openLobby(
      scenario,
      { gameId: "g" as GameId, hostId: ana, scenarioVersion: "v", timerMinutes: 0 },
      0,
      bytes
    );
    expect(first?.seats[faction(scenario.factions[0]?.id ?? "")]).toEqual({ kind: "human", playerId: ana });
    expect(
      openLobby(
        scenario,
        { gameId: "g" as GameId, hostId: ana, hostSeat: nowhere, scenarioVersion: "v", timerMinutes: 0 },
        0,
        bytes
      )
    ).toBeUndefined();
  });

  it("takes and gives back seats, and says who may", () => {
    const record = lobby();
    const taken = recordOf(takeSeat(scenario, record, guest, north));
    expect(taken.version).toBe(record.version + 1);
    expect(recordOf(takeSeat(scenario, taken, guest, north))).toBe(taken);
    expect(codeOf(takeSeat(scenario, taken, host, north))).toBe("seat-taken");
    expect(codeOf(takeSeat(scenario, record, guest, nowhere))).toBe("unknown-seat");
    expect(codeOf(leaveSeat(scenario, taken, { host: false, playerId: "cy" as PlayerId }, north))).toBe(
      "not-your-seat"
    );
    expect(recordOf(leaveSeat(scenario, taken, host, north)).seats[north]).toEqual({ kind: "computer" });
    expect(recordOf(leaveSeat(scenario, record, guest, north))).toBe(record);
    expect(codeOf(takeSeat(scenario, playing(), guest, north))).toBe("not-lobby");
    expect(codeOf(leaveSeat(scenario, { ...record, status: "ended" }, host, north))).toBe("game-ended");
  });
});

describe("starting, pausing and resuming", () => {
  it("starts a lobby once, for the host only, with every clock running", () => {
    const start = { now: 5000, planning: bytes, scenarioVersion: "v" };
    expect(codeOf(startGame(scenario, lobby(), guest, start))).toBe("not-host");
    const started = recordOf(startGame(scenario, lobby(), host, start));
    expect(started.phase).toBeUndefined();
    expect(started.clocks[republic]?.runningSince).toBe(5000);
    expect(recordOf(startGame(scenario, started, host, start))).toBe(started);
    expect(codeOf(startGame(scenario, { ...started, status: "ended" }, host, start))).toBe("game-ended");
  });

  it("pauses only a game one person plays, and resumes it unless it cannot be played", () => {
    expect(codeOf(pauseGame(playing(), host, 2000))).toBe("cannot-pause");
    const alone = recordOf(startGame(scenario, lobby(), host, { now: 1000, planning: bytes, scenarioVersion: "v" }));
    expect(codeOf(pauseGame(alone, guest, 2000))).toBe("not-host");
    const paused = recordOf(pauseGame(alone, host, 2000));
    expect(paused.status).toBe("stopped");
    expect(paused.clocks[republic]).toEqual({ budgetMs: expect.any(Number) as number, spentMs: 1000 });
    expect(recordOf(pauseGame(paused, host, 3000))).toBe(paused);
    expect(codeOf(pauseGame(lobby(), host, 0))).toBe("not-started");
    const start = { now: 9000, planning: bytes, scenarioVersion: "v" };
    expect(recordOf(startGame(scenario, paused, host, start)).status).toBe("planning");
    expect(codeOf(startGame(scenario, { ...paused, stopReason: "needs-version" }, host, start))).toBe(
      "version-mismatch"
    );
    expect(codeOf(startGame(scenario, { ...paused, stopReason: "too-large" }, host, start))).toBe("game-stopped");
  });
});

describe("seat requests", () => {
  const alone = (): GameRecord =>
    recordOf(startGame(scenario, lobby(), host, { now: 1000, planning: bytes, scenarioVersion: "v" }));
  const moment = { due: { at: 60_000, turnNumber: 1 }, now: 10_000 };

  it("asks for a computer seat once, and not in a lobby or for a seat taken", () => {
    const record = alone();
    const asked = recordOf(requestSeat(scenario, record, guest, north));
    expect(asked.seatRequests).toEqual([{ factionId: north, playerId: ben }]);
    expect(recordOf(requestSeat(scenario, asked, guest, north))).toBe(asked);
    expect(codeOf(requestSeat(scenario, asked, { host: false, playerId: "cy" as PlayerId }, north))).toBe(
      "request-pending"
    );
    expect(codeOf(requestSeat(scenario, record, guest, republic))).toBe("seat-taken");
    expect(codeOf(requestSeat(scenario, record, guest, nowhere))).toBe("unknown-seat");
    expect(codeOf(requestSeat(scenario, lobby(), guest, north))).toBe("in-lobby");
    expect(codeOf(requestSeat(scenario, { ...record, status: "ended" }, guest, north))).toBe("game-ended");
  });

  it("hands the seat over with the time left to the deadline, or drops the request", () => {
    const asked = recordOf(requestSeat(scenario, alone(), guest, north));
    const yes = { approve: true, factionId: north };
    expect(codeOf(answerSeatRequest(scenario, asked, guest, yes, moment))).toBe("not-host");
    expect(codeOf(answerSeatRequest(scenario, alone(), host, yes, moment))).toBe("no-request");
    expect(codeOf(answerSeatRequest(scenario, asked, host, { approve: true, factionId: nowhere }, moment))).toBe(
      "unknown-seat"
    );
    const dropped = recordOf(answerSeatRequest(scenario, asked, host, { approve: false, factionId: north }, moment));
    expect(dropped.seatRequests).toEqual([]);
    expect(dropped.seats[north]).toEqual({ kind: "computer" });
    const handed = recordOf(answerSeatRequest(scenario, asked, host, yes, moment));
    expect(handed.seats[north]).toEqual({ kind: "human", playerId: ben });
    expect(handed.clocks[north]).toEqual({ budgetMs: 50_000, runningSince: 10_000, spentMs: 0 });
    expect(handed.orders[north]?.ended).toBe(false);
    const noDue = recordOf(answerSeatRequest(scenario, asked, host, yes, { due: undefined, now: 10_000 }));
    expect(noDue.clocks[north]?.runningSince).toBe(10_000);
    const late = { due: { at: 5000, turnNumber: 1 }, now: 10_000 };
    expect(codeOf(answerSeatRequest(scenario, asked, host, yes, late))).toBe("deadline-passed");
    expect(codeOf(answerSeatRequest(scenario, { ...asked, status: "ended" }, host, yes, moment))).toBe("game-ended");
  });

  it("leaves the clocks alone in an untimed game, and stops a paused one's clock from running", () => {
    const untimed = recordOf(startGame(scenario, lobby(0), host, { now: 1000, planning: bytes, scenarioVersion: "v" }));
    const asked = recordOf(requestSeat(scenario, untimed, guest, north));
    const yes = { approve: true, factionId: north };
    expect(recordOf(answerSeatRequest(scenario, asked, host, yes, moment)).clocks).toBe(asked.clocks);
    const paused = recordOf(requestSeat(scenario, recordOf(pauseGame(alone(), host, 2000)), guest, north));
    expect(
      recordOf(answerSeatRequest(scenario, paused, host, yes, moment)).clocks[north]?.runningSince
    ).toBeUndefined();
  });

  it("refuses a seat once every seat has ended the turn", () => {
    const asked = recordOf(requestSeat(scenario, alone(), guest, north));
    const ended = recordOf(endSeatTurn(asked, host, { factionId: republic, revision: 0, turnNumber: 1 }));
    const yes = { approve: true, factionId: north };
    expect(codeOf(answerSeatRequest(scenario, ended, host, yes, moment))).toBe("turn-ended");
  });
});

describe("an online End Turn", () => {
  it("marks the seat ended once, for its holder, on the turn and revision it names", () => {
    const record = playing();
    const end = { factionId: republic, revision: 0, turnNumber: 1 };
    const ended = recordOf(endSeatTurn(record, host, end));
    expect(hasEnded(ended, end)).toBe(true);
    expect(hasEnded(record, end)).toBe(false);
    expect(recordOf(endSeatTurn(ended, host, { ...end, revision: 9 }))).toBe(ended);
    expect(codeOf(endSeatTurn(record, guest, end))).toBe("not-your-seat");
    expect(codeOf(endSeatTurn(record, host, { ...end, turnNumber: 2 }))).toBe("wrong-turn");
    expect(codeOf(endSeatTurn(record, host, { ...end, revision: 3 }))).toBe("wrong-revision");
    expect(codeOf(endSeatTurn({ ...record, status: "stopped" }, host, end))).toBe("game-stopped");
  });

  it("counts a deadline only for a timed game on its own turn", () => {
    const record = playing();
    expect(pastDeadline(record, { at: 5, turnNumber: 1 }, 10)).toBe(true);
    expect(pastDeadline(record, { at: 50, turnNumber: 1 }, 10)).toBe(false);
    expect(pastDeadline(record, { at: 5, turnNumber: 2 }, 10)).toBe(false);
    expect(pastDeadline(record, undefined, 10)).toBe(false);
    expect(pastDeadline(playing(0), { at: 5, turnNumber: 1 }, 10)).toBe(false);
  });
});

describe("Ready and the table talk of a lobby", () => {
  const start = { now: 1000, planning: bytes, scenarioVersion: "v" };
  const joined = (): GameRecord => recordOf(takeSeat(scenario, lobby(), guest, north));
  const readyGuest = (): GameRecord => recordOf(setReady(scenario, joined(), guest, true));

  it("marks every side its person holds, and a repeat changes nothing", () => {
    const both = recordOf(takeSeat(scenario, joined(), guest, faction("south")));
    const ready = recordOf(setReady(scenario, both, guest, true));
    expect(ready.ready).toEqual(
      [north, faction("south")].sort(
        (a, b) => scenario.factions.findIndex((f) => f.id === a) - scenario.factions.findIndex((f) => f.id === b)
      )
    );
    expect(recordOf(setReady(scenario, ready, guest, true))).toBe(ready);
    const undone = recordOf(setReady(scenario, ready, guest, false));
    expect(undone.ready).toBeUndefined();
    expect(recordOf(setReady(scenario, undone, guest, false))).toBe(undone);
  });

  it("is refused to a person with no side, and outside a lobby", () => {
    expect(codeOf(setReady(scenario, lobby(), guest, true))).toBe("not-your-seat");
    expect(codeOf(setReady(scenario, playing(), guest, true))).toBe("not-lobby");
    expect(codeOf(setReady(scenario, { ...joined(), status: "ended" }, guest, true))).toBe("game-ended");
  });

  it("is cleared by taking another side, and move frees the old one in the same step", () => {
    const south = faction("south");
    const shared = recordOf(takeSeat(scenario, readyGuest(), guest, south));
    expect(shared.ready).toBeUndefined();
    expect(shared.seats[north]).toEqual({ kind: "human", playerId: ben });
    const moved = recordOf(takeSeat(scenario, readyGuest(), guest, south, { move: true }));
    expect(moved.seats[north]).toEqual({ kind: "computer" });
    expect(moved.seats[south]).toEqual({ kind: "human", playerId: ben });
    expect(moved.ready).toBeUndefined();
    // Moving to the side already held, with nothing else held, is a repeat.
    const settled = joined();
    expect(recordOf(takeSeat(scenario, settled, guest, north, { move: true }))).toBe(settled);
    // Moving onto a held side frees the others.
    const both = recordOf(takeSeat(scenario, shared, guest, south, { move: true }));
    expect(both.seats[north]).toEqual({ kind: "computer" });
  });

  it("keeps one person's Ready when another person takes or leaves a side", () => {
    const south = faction("south");
    const cy = { host: false, playerId: "cy" as PlayerId };
    const both = recordOf(takeSeat(scenario, readyGuest(), cy, south));
    expect(both.ready).toEqual([north]);
    expect(recordOf(leaveSeat(scenario, both, cy, south)).ready).toEqual([north]);
  });

  it("refuses a line the chat rules refuse, such as one that is too long", () => {
    const result = sayInLobby(scenario, joined(), guest, { factionId: north, text: "x".repeat(5000) });
    expect(result.ok ? undefined : result.refusal.code).toBe("bad-chat");
  });

  it("drops a side from Ready when it is left", () => {
    const left = recordOf(leaveSeat(scenario, readyGuest(), guest, north));
    expect(left.ready).toBeUndefined();
    expect(left.seats[north]).toEqual({ kind: "computer" });
  });

  it("holds Start while another person is not ready, and the host need not be", () => {
    expect(codeOf(startGame(scenario, joined(), host, start))).toBe("not-ready");
    const started = recordOf(startGame(scenario, readyGuest(), host, start));
    expect(started.phase).toBeUndefined();
    expect(started.ready).toBeUndefined();
    expect(recordOf(startGame(scenario, lobby(), host, start)).phase).toBeUndefined();
  });

  it("lets a person with a side talk to the table, and carries the talk into the game without its counts", () => {
    const said = recordOf2(sayInLobby(scenario, joined(), guest, { factionId: north, text: "Hello all" }));
    const table = chatOf(said.state).channels.find((channel) => channel.kind === "table");
    expect(table?.messages.map((message) => [message.author, message.body])).toEqual([[north, "Hello all"]]);
    const started = recordOf(startGame(scenario, recordOf(setReady(scenario, said, guest, true)), host, start));
    const carried = chatOf(started.state).channels.find((channel) => channel.kind === "table");
    expect(carried?.messages.map((message) => message.body)).toEqual(["Hello all"]);
    expect(chatOf(started.state)).not.toHaveProperty("acts");
  });

  it("keeps the lobby's talk to the people with a side", () => {
    const refused = (result: ReturnType<typeof sayInLobby>): string | undefined =>
      result.ok ? undefined : result.refusal.code;
    expect(
      refused(
        sayInLobby(scenario, joined(), { host: false, playerId: "cy" as PlayerId }, { factionId: north, text: "hi" })
      )
    ).toBe("not-your-seat");
    expect(refused(sayInLobby(scenario, joined(), guest, { factionId: republic, text: "hi" }))).toBe("not-your-seat");
    expect(refused(sayInLobby(scenario, playing(), guest, { factionId: north, text: "hi" }))).toBe("not-lobby");
  });
});

function recordOf2(result: ReturnType<typeof sayInLobby>): GameRecord {
  if (!result.ok) throw new Error(result.refusal.code);
  return result.record;
}
