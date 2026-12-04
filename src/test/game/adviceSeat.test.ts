// The host answers "what would they say?" only for a seat that is open: the one person at the device from the start of planning, or, with several people at one device, the seat that has been handed it.
import { describe, expect, it } from "vitest";
import type { DraftBody, FactionId, ResourceId } from "../../main/engine/types";
import { shippedRegistry, spainId, testHost } from "../support";

const republic = "republic" as FactionId;
const north = "north" as FactionId;
const south = "south" as FactionId;
const funds = "funds" as ResourceId;
const draft = (author: FactionId, other: FactionId): DraftBody => ({ clauses: [{ amount: 3, from: author, resourceId: funds, to: other, type: "transfer" }], lifetime: 2, parties: [author, other] });

function start(people: readonly FactionId[]) {
  const host = testHost(shippedRegistry());
  host.send({ assignments: { [north]: "computer", [republic]: "computer", [south]: "computer", ...Object.fromEntries(people.map((id) => [id, "local-human"])) }, kind: "create", scenarioId: spainId, timerMinutes: 0 });
  const record = host.record();
  if (record === undefined) throw new Error("no game");
  return { host, open: (id: FactionId) => { host.send({ command: { factionId: id, kind: "open", turnNumber: record.state.turnNumber }, gameId: record.gameId, kind: "game" }); } };
}

describe("who may ask what the computers would say", () => {
  it("the one person at the device may from the first turn, with no timer and no open", () => {
    const { host } = start([republic]);
    const reply = host.advise(republic, draft(republic, north));
    expect(reply.ok).toBe(true);
    expect(reply.ok ? reply.advice.map((entry) => entry.faction) : []).toEqual([north]);
  });

  it("with two people, a seat is refused until it has been handed the device, and the other stays refused", () => {
    const { host, open } = start([republic, north]);
    expect(host.advise(republic, draft(republic, south))).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
    expect(host.advise(north, draft(north, south))).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
    open(republic);
    expect(host.advise(republic, draft(republic, south)).ok).toBe(true);
    expect(host.advise(north, draft(north, south))).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
  });

  it("refuses a computer's seat and a faction the game does not have", () => {
    const { host } = start([republic]);
    expect(host.advise(north, draft(north, republic))).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
    expect(host.advise("nobody" as FactionId, draft(republic, north))).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
  });

  it("answers nothing before a game is made", () => {
    expect(testHost(shippedRegistry()).advise(republic, draft(republic, north))).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
  });
});
