import { describe, expect, it } from "vitest";
import type { FactionId } from "../../../main/engine/types";
import type { LobbyMessage, OnlineGame, OnlineSeat } from "../../../main/game/client";
import type { GameId } from "../../../main/game/types";
import { lobbyRows, newestId, startState, unreadCount } from "../../../main/presentation/screens/lobby";

const f = (text: string): FactionId => text as FactionId;
const seat = (factionId: string, over: Partial<OnlineSeat> = {}): OnlineSeat => ({
  factionId: f(factionId),
  holder: "OPEN",
  host: false,
  mine: false,
  planning: false,
  ready: false,
  ...over
});
const lobby = (seats: readonly OnlineSeat[]): OnlineGame =>
  ({ gameId: "g" as GameId, host: true, seats, status: "LOBBY", version: 1 }) as unknown as OnlineGame;
const ids = ["a", "b", "c"].map(f);
const line = (id: string, mine = false): LobbyMessage => ({ author: f("a"), id, mine, text: "hi" });

describe("lobby view model", () => {
  it("rows say Host, Ready, Not ready and open", () => {
    const rows = lobbyRows(
      lobby([
        seat("a", { holder: "PERSON", host: true, mine: true }),
        seat("b", { holder: "PERSON", ready: true }),
        seat("c", { holder: "PERSON" })
      ]),
      ids
    );
    expect(rows.map((row) => row.status)).toEqual(["host", "ready", "not-ready"]);
    expect(rows.map((row) => row.who)).toEqual(["you", "player", "player"]);
    expect(rows.map((row) => row.leave)).toEqual([true, false, false]);
    expect(lobbyRows(lobby([seat("a")]), ids).map((row) => row.status)).toEqual(["open", "open", "open"]);
  });

  it("Take is offered to a person with one side, as a switch, but not to one with two", () => {
    const one = lobbyRows(lobby([seat("a", { holder: "PERSON", mine: true }), seat("b")]), ids);
    expect(one[1]?.take).toBe(true);
    expect(one[0]?.take).toBe(false);
    const two = lobbyRows(
      lobby([seat("a", { holder: "PERSON", mine: true }), seat("b", { holder: "PERSON", mine: true }), seat("c")]),
      ids
    );
    expect(two[2]?.take).toBe(false);
    expect(lobbyRows(lobby([seat("c")]), ids)[2]?.take).toBe(true);
  });

  it("Start waits for every guest and counts them", () => {
    const seats = [
      seat("a", { holder: "PERSON", host: true, mine: true }),
      seat("b", { holder: "PERSON", ready: true }),
      seat("c", { holder: "PERSON" })
    ];
    expect(startState(lobby(seats))).toEqual({ enabled: false, waiting: 1 });
    expect(startState(lobby([seats[0]!, seats[1]!]))).toEqual({ enabled: true, waiting: 0 });
    expect(startState(lobby([seat("a", { holder: "PERSON", host: true, mine: true })])).enabled).toBe(true);
  });

  it("unread counts only others' messages after the last seen", () => {
    const talk = [line("2"), line("10"), line("11", true)];
    expect(unreadCount(talk, undefined)).toBe(2);
    expect(unreadCount(talk, "2")).toBe(1);
    expect(unreadCount(talk, "10")).toBe(0);
    expect(newestId(talk)).toBe("11");
    expect(newestId([])).toBeUndefined();
  });
});
