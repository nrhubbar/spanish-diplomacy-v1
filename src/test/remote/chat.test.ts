import { describe, expect, it } from "vitest";
import { north, republic, south } from "../diplomacy/fixture";
import { scenario as shipped } from "../server/fixtures";
import { harness, started } from "../server/http/harness";
import { gid, player, until, fakeTimeEachTest } from "./support";

fakeTimeEachTest();

const setup = async () => {
  const h = harness({ scenario: shipped });
  const { gameId } = await started(h);
  const ana = player(h, "ana");
  const bea = player(h, "bea");
  await ana.client.online.open(gid(gameId));
  await bea.client.online.open(gid(gameId));
  return { ana, bea, gameId, h };
};

describe("the online client's talk calls", () => {
  it("sends a say and an ask, reads them back, and the other seat's view carries only its own talk", async () => {
    const { ana, bea } = await setup();
    const said = await ana.client.chat.send({
      channel: `pair:${republic}:${north}`,
      factionId: republic,
      kind: "chat-say",
      text: "Hello, north.",
      turnNumber: 1
    });
    expect(said.ok && said.value.chat.channels.some((channel) => channel.messages.length === 1)).toBe(true);
    const asked = await ana.client.chat.send({
      channel: `pair:${republic}:${south}`,
      factionId: republic,
      intent: "friend",
      kind: "chat-ask",
      turnNumber: 1
    });
    expect(
      asked.ok &&
        asked.value.chat.channels.find((channel) => channel.id === `pair:${republic}:${south}`)?.messages.length
    ).toBe(2);
    await until(() => ana.views().at(-1)?.state.chat?.channels.length === 2);
    const mine = await ana.client.chat.read();
    expect(mine.ok && mine.value.chat.channels.length).toBe(2);
    const theirs = await bea.client.chat.read();
    expect(theirs.ok && theirs.value.chat.channels.some((channel) => channel.id === `pair:${republic}:${north}`)).toBe(
      true
    );
    expect(theirs.ok && theirs.value.chat.channels.some((channel) => channel.id === `pair:${republic}:${south}`)).toBe(
      false
    );
    ana.client.dispose();
    bea.client.dispose();
  });

  it("mutes, opens a group, reports, and the host clears the report", async () => {
    const { ana, bea } = await setup();
    const group = await ana.client.chat.send({
      factionId: republic,
      kind: "chat-open-group",
      members: [republic, north, south],
      turnNumber: 1
    });
    const id = group.ok ? group.value.channel : undefined;
    expect(id).toBeDefined();
    await bea.client.chat.send({ channel: id!, factionId: north, kind: "chat-say", text: "Hello all.", turnNumber: 1 });
    const muted = await ana.client.chat.send({ factionId: republic, kind: "chat-mute", target: north, turnNumber: 1 });
    expect(muted.ok && muted.value.chat.mutes).toEqual([{ author: north, by: republic }]);
    const reported = await ana.client.chat.send({
      channel: id!,
      factionId: republic,
      id: "1",
      kind: "chat-report",
      reason: "abuse",
      turnNumber: 1
    });
    expect(reported.ok && reported.value.chat.reports).toHaveLength(1);
    const read = await ana.client.chat.read();
    expect(read.ok && read.value.reports).toHaveLength(1);
    const handle = read.ok ? (read.value.reports[0]?.handle ?? "") : "";
    expect((await bea.client.chat.clearReport(handle)).ok).toBe(false);
    const cleared = await ana.client.chat.clearReport(handle);
    expect(cleared).toEqual({ ok: true, value: [] });
    ana.client.dispose();
    bea.client.dispose();
  });

  it("tells a refusal with the engine's reason, and sends one from a screen's send as an event", async () => {
    const { ana, gameId } = await setup();
    const blank = await ana.client.chat.send({
      channel: "table",
      factionId: republic,
      kind: "chat-say",
      text: "  ",
      turnNumber: 1
    });
    expect(blank.ok).toBe(false);
    expect(!blank.ok && blank.refusal.code).toBe("bad-chat");
    ana.client.send({
      command: { channel: "table", factionId: republic, kind: "chat-say", text: "  ", turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => ana.events.some((event) => event.kind === "refused" && event.refusal.code === "bad-chat"));
    ana.client.send({
      command: { channel: "table", factionId: republic, kind: "chat-say", text: "Hi", turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => ana.views().at(-1)?.state.chat?.channels[0]?.messages.length === 1);
    const wrong = await ana.client.chat.send({
      channel: "table",
      factionId: republic,
      kind: "chat-say",
      text: "x",
      turnNumber: 9
    });
    expect(!wrong.ok && wrong.refusal.code).toBe("wrong-turn");
    ana.client.dispose();
  });

  it("answers with no game open as unknown-game", async () => {
    const h = harness({ scenario: shipped });
    const ana = player(h, "ana");
    expect(await ana.client.chat.read()).toEqual({ ok: false, refusal: { code: "unknown-game" } });
    expect(await ana.client.chat.clearReport("0".repeat(32))).toEqual({ ok: false, refusal: { code: "unknown-game" } });
    expect(
      await ana.client.chat.send({ channel: "table", factionId: republic, kind: "chat-say", text: "x", turnNumber: 1 })
    ).toEqual({ ok: false, refusal: { code: "unknown-game" } });
    expect(await ana.client.advise(republic, { clauses: [], lifetime: 2, parties: [republic, south] })).toEqual({
      ok: false,
      refusal: { code: "unavailable" }
    });
    ana.client.dispose();
  });
});

describe("the online client's advice", () => {
  it("asks what each computer would say, and is told why not when the draft is not its own", async () => {
    const { ana } = await setup();
    const clause = { members: [republic, south], type: "non-aggression" } as never;
    const advice = await ana.client.advise(republic, {
      clauses: [clause],
      lifetime: 2,
      parties: [republic, south]
    });
    expect(advice.ok && advice.advice.map((one) => one.faction)).toEqual([south]);
    const bad = await ana.client.advise(republic, {
      clauses: [{ members: [north, south], type: "non-aggression" } as never],
      lifetime: 2,
      parties: [north, south]
    });
    expect(bad.ok).toBe(false);
    const other = await ana.client.advise(north, {
      clauses: [clause],
      lifetime: 2,
      parties: [republic, south]
    });
    expect(!other.ok && other.refusal.code).toBe("not-your-seat");
    ana.client.dispose();
  });
});
