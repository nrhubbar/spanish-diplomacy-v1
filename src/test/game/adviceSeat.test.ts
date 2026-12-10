// The host answers "what would they say?" only for a seat that is open: the one person at the device from the start of planning, or, with several people at one device, the seat that has been handed it.
import { describe, expect, it } from "vitest";
import type { DraftBody, FactionId, ResourceId } from "../../main/engine/types";
import { createClientSwitch } from "../../main/connection";
import { shippedRegistry, spainId, testHost } from "../support/support";

const republic = "republic" as FactionId;
const north = "north" as FactionId;
const south = "south" as FactionId;
const funds = "funds" as ResourceId;
const draft = (author: FactionId, other: FactionId): DraftBody => ({
  clauses: [{ amount: 3, from: author, resourceId: funds, to: other, type: "transfer" }],
  lifetime: 2,
  parties: [author, other]
});

function start(people: readonly FactionId[]) {
  const host = testHost(shippedRegistry());
  host.send({
    assignments: {
      [north]: "computer",
      [republic]: "computer",
      [south]: "computer",
      ...Object.fromEntries(people.map((id) => [id, "local-human"]))
    },
    kind: "create",
    scenarioId: spainId,
    timerMinutes: 0
  });
  const record = host.record();
  if (record === undefined) throw new Error("no game");
  return {
    host,
    open: (id: FactionId) => {
      host.send({
        command: { factionId: id, kind: "open", turnNumber: record.state.turnNumber },
        gameId: record.gameId,
        kind: "game"
      });
    }
  };
}

describe("who may ask what the computers would say", () => {
  it("the one person at the device may from the first turn, with no timer and no open", async () => {
    const { host } = start([republic]);
    const reply = await host.advise(republic, draft(republic, north));
    expect(reply.ok).toBe(true);
    expect(reply.ok ? reply.advice.map((entry) => entry.faction) : []).toEqual([north]);
  });

  it("with two people, a seat is refused until it has been handed the device, and the other stays refused", async () => {
    const { host, open } = start([republic, north]);
    expect(await host.advise(republic, draft(republic, south))).toEqual({
      ok: false,
      refusal: { code: "not-your-seat" }
    });
    expect(await host.advise(north, draft(north, south))).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
    open(republic);
    expect((await host.advise(republic, draft(republic, south))).ok).toBe(true);
    expect(await host.advise(north, draft(north, south))).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
  });

  it("refuses a computer's seat and a faction the game does not have", async () => {
    const { host } = start([republic]);
    expect(await host.advise(north, draft(north, republic))).toEqual({ ok: false, refusal: { code: "not-your-seat" } });
    expect(await host.advise("nobody" as FactionId, draft(republic, north))).toEqual({
      ok: false,
      refusal: { code: "not-your-seat" }
    });
  });

  it("answers nothing before a game is made", async () => {
    expect(await testHost(shippedRegistry()).advise(republic, draft(republic, north))).toEqual({
      ok: false,
      refusal: { code: "not-your-seat" }
    });
  });
});

describe("talk on the local host, answered when it is taken", () => {
  it("says the engine's refusal, takes a good command, and has no reports for anyone", async () => {
    const empty = testHost(shippedRegistry());
    const say = { channel: "table", factionId: republic, kind: "chat-say", text: "Hello", turnNumber: 1 } as const;
    expect(await empty.chat.send(say)).toEqual({ ok: false, refusal: { code: "unknown-game" } });
    const { host } = start([republic]);
    expect(await host.chat.send(say)).toEqual({ ok: true, value: undefined });
    expect(await host.chat.send({ ...say, channel: "nowhere" })).toMatchObject({
      ok: false,
      refusal: { code: "bad-chat" }
    });
    expect(await host.chat.reports(republic)).toEqual({ ok: false, refusal: { code: "not-host" } });
    expect(await host.chat.clearReport("h")).toEqual({ ok: false, refusal: { code: "not-host" } });
  });
});

describe("the store's client switch", () => {
  it("asks whichever client is in use, and with none refuses as no seat open", async () => {
    const noSeat = { ok: false, refusal: { code: "not-your-seat" } };
    const client = createClientSwitch();
    expect(await client.advise(republic, draft(republic, north))).toEqual(noSeat);
    expect(await client.chat.reports(republic)).toEqual(noSeat);
    expect(await client.chat.clearReport("h")).toEqual(noSeat);
    expect(await client.chat.send({ factionId: republic, kind: "chat-mute", target: north, turnNumber: 1 })).toEqual(
      noSeat
    );
    const { host } = start([republic]);
    client.attachLocal(host);
    expect((await client.advise(republic, draft(republic, north))).ok).toBe(true);
    expect(await client.chat.reports(republic)).toEqual({ ok: false, refusal: { code: "not-host" } });
    expect(await client.chat.clearReport("h")).toEqual({ ok: false, refusal: { code: "not-host" } });
    const say = { channel: "table", factionId: republic, kind: "chat-say", text: "Hello", turnNumber: 1 } as const;
    expect(await client.chat.send(say)).toEqual({ ok: true, value: undefined });
  });
});
