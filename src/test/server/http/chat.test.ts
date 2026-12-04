// @vitest-environment node
import { describe, expect, it } from "vitest";
import { maxChatCommands } from "../../../server/http/chat";
import { scenario as shipped } from "../fixtures";
import { bodyOf, north, republic, south } from "./harness";
import { plain, record, rig, turnOf, type Rig } from "./treatyKit";

const say = (r: Rig, person: "ana" | "bea" | "cara", faction: string, channel: string, text: string, extra: object = {}) =>
  r.send(person, "ChatSay", turnOf(r.gameId, faction, { channel, text, ...extra }));
const table = (reply: { body: unknown }, id = "table"): readonly { body: unknown; author: string }[] =>
  (reply.body as { chat: { channels: { id: string; messages: { body: unknown; author: string }[] }[] } }).chat.channels.find((channel) => channel.id === id)?.messages ?? [];

describe("ChatSay", () => {
  it("posts at the table and answers with the seat's own talk and the version", async () => {
    const r = await rig();
    const posted = await say(r, "ana", republic, "table", "Good morning.");
    expect(posted.status).toBe(200);
    expect(table(posted).map((message) => [message.author, message.body])).toEqual([[republic, "Good morning."]]);
    expect(typeof bodyOf(posted)["version"]).toBe("number");
    expect(Object.keys(bodyOf(posted)).sort()).toEqual(["chat", "version"]);
  });

  it("shows a pair to its two seats only, and a group that is not there is bad-channel", async () => {
    const r = await rig({ three: true });
    expect((await say(r, "ana", republic, `pair:${republic}:${north}`, "Between us.")).status).toBe(200);
    expect(bodyOf(await say(r, "cara", south, "group:nowhere", "Hello?"))).toEqual({ code: "bad-chat", refusal: { code: "bad-channel" } });
    expect(bodyOf(await say(r, "cara", south, `pair:${republic}:${north}`, "Hello?"))).toEqual({ code: "bad-chat", refusal: { code: "not-a-member" } });
    expect(JSON.stringify(bodyOf(await r.send("bea", "GetGame", { gameId: r.gameId }))["game"].chat)).toContain("Between us.");
    const asCara = JSON.stringify(bodyOf(await r.send("cara", "GetGame", { gameId: r.gameId }))["game"].chat);
    for (const hidden of ["Between us.", `pair:${republic}:${north}`]) expect(asCara).not.toContain(hidden);
  });

  it("takes the seat from the verified caller, never from the body: another person's seat is not-your-seat", async () => {
    const r = await rig();
    expect(bodyOf(await say(r, "bea", republic, "table", "I am the republic."))).toEqual({ code: "not-your-seat" });
    expect(bodyOf(await say(r, "ana", "nowhere", "table", "x"))).toEqual({ code: "not-your-seat" });
    expect(table(await say(r, "ana", republic, "table", "ok"))).toHaveLength(1);
  });

  it("posts once for a retried request id, and again for a new one", async () => {
    const r = await rig();
    await say(r, "ana", republic, "table", "One.", { requestId: "q-1" });
    const again = await say(r, "ana", republic, "table", "One.", { requestId: "q-1" });
    expect(table(again)).toHaveLength(1);
    expect(table(await say(r, "ana", republic, "table", "Two.", { requestId: "q-2" }))).toHaveLength(2);
  });

  it("refuses malformed bodies, over-long text, the wrong turn, a stopped game, an unknown game and a stranger", async () => {
    const r = await rig();
    expect(bodyOf(await r.send("ana", "ChatSay", { gameId: r.gameId }))).toEqual({ code: "malformed" });
    expect(bodyOf(await say(r, "ana", republic, "table", "x".repeat(5000)))).toEqual({ code: "malformed" });
    expect(bodyOf(await say(r, "ana", republic, "table", "x", { requestId: "has space" }))).toEqual({ code: "malformed" });
    expect(bodyOf(await r.send("ana", "ChatSay", { ...turnOf(r.gameId, republic, { channel: "table", text: "x" }), turnNumber: 2 }))).toEqual({ code: "wrong-turn" });
    expect(bodyOf(await r.send("ana", "ChatSay", turnOf("nope", republic, { channel: "table", text: "x" })))).toEqual({ code: "unknown-game" });
    expect(bodyOf(await r.send("cara", "ChatSay", turnOf(r.gameId, republic, { channel: "table", text: "x" })))).toEqual({ code: "unknown-game" });
    const blank = await say(r, "ana", republic, "table", "   ");
    expect(blank.status).toBe(409);
    expect(bodyOf(blank)["code"]).toBe("bad-chat");
    const now = await record(r);
    await r.store.saveGame({ ...now, status: "stopped", stopReason: "host", version: now.version + 1 }, now.version, r.clock.now, { deadline: "clear" });
    expect(bodyOf(await say(r, "ana", republic, "table", "x"))).toEqual({ code: "game-stopped" });
  });

  it("refuses a seat that has ended its turn, and the time after the deadline", async () => {
    const r = await rig();
    await r.send("ana", "StopSeat", { factionId: republic, gameId: r.gameId, revision: 0, turnNumber: 1 });
    expect(bodyOf(await say(r, "ana", republic, "table", "late"))).toEqual({ code: "turn-ended" });
    const timed = await rig({ timerMinutes: 10 });
    timed.clock.now += 10 * 24 * 60 * 60_000;
    expect(bodyOf(await say(timed, "ana", republic, "table", "late"))).toEqual({ code: "deadline-passed" });
  });

  it("caps accepted talk commands per seat per turn, and counts no repeat", async () => {
    const r = await rig();
    const toggle = (n: number) => r.send("ana", "ChatMute", turnOf(r.gameId, republic, { target: north, ...(n % 2 === 1 ? { undo: true } : {}) }));
    for (let n = 0; n < maxChatCommands; n += 1) expect((await toggle(n)).status).toBe(200);
    expect(await toggle(maxChatCommands)).toEqual({ body: { code: "chat-limit" }, status: 429 });
    // The same mute again changes nothing and counts nothing.
    expect((await toggle(maxChatCommands - 1)).status).toBe(200);
    expect((await say(r, "bea", north, "table", "mine")).status).toBe(200);
  });
});

describe("a computer's answer", () => {
  it("is part of the question's reply, planned from the channel view, and reaches no one else", async () => {
    const r = await rig({ scenario: shipped });
    const asked = await r.send("ana", "ChatAsk", turnOf(r.gameId, republic, { channel: `pair:${republic}:${south}`, intent: "friend" }));
    expect(asked.status).toBe(200);
    const channel = (bodyOf(asked)["chat"].channels as { id: string; messages: { author: string }[] }[]).find((one) => one.id === `pair:${republic}:${south}`);
    expect(channel?.messages.map((message) => message.author)).toEqual([republic, south]);
    // bea (north) cannot see that talk, and was sent nothing about it.
    expect(JSON.stringify(bodyOf(await r.send("bea", "GetGame", { gameId: r.gameId }))["game"].chat)).not.toContain(south);
    expect(r.pushes.flatMap((push) => push.to ?? [])).not.toContain("sub-bea");
  });
});

describe("ChatOpenGroup, ChatMute, ChatReport, ChatClearReport", () => {
  it("opens a group once (a repeat names the same group), mutes and unmutes, reports, and lets only the host clear", async () => {
    const r = await rig({ three: true });
    const first = await r.send("ana", "ChatOpenGroup", turnOf(r.gameId, republic, { members: [republic, north, south] }));
    expect(first.status).toBe(200);
    const group = bodyOf(first)["channel"] as string;
    const again = await r.send("ana", "ChatOpenGroup", turnOf(r.gameId, republic, { members: [south, north, republic] }));
    expect(bodyOf(again)["channel"]).toBe(group);
    await say(r, "bea", north, group, "Hello all.");
    const muted = await r.send("ana", "ChatMute", turnOf(r.gameId, republic, { target: north }));
    expect(muted.status).toBe(200);
    expect(JSON.stringify(bodyOf(muted)["chat"].channels)).not.toContain("Hello all.");
    expect(bodyOf(muted)["chat"].mutes).toEqual([{ author: north, by: republic }]);
    expect(JSON.stringify(bodyOf(await r.send("cara", "GetGame", { gameId: r.gameId }))["game"].chat)).toContain("Hello all.");
    const undone = await r.send("ana", "ChatMute", turnOf(r.gameId, republic, { target: north, undo: true }));
    expect(JSON.stringify(bodyOf(undone)["chat"].channels)).toContain("Hello all.");
    const reported = await r.send("ana", "ChatReport", turnOf(r.gameId, republic, { channel: group, id: "1", reason: "abuse" }));
    expect(reported.status).toBe(200);
    expect(bodyOf(reported)["chat"].reports).toHaveLength(1);
    expect((await r.send("ana", "ChatReport", turnOf(r.gameId, republic, { channel: group, id: "1", reason: "abuse" }))).status).toBe(200);
    // Only the host reads every report, and the report carries no text.
    const host = bodyOf(await r.send("ana", "GetGame", { gameId: r.gameId }))["game"];
    expect(host.chatReports).toHaveLength(1);
    expect(JSON.stringify(host.chatReports)).not.toContain("Hello all.");
    expect(bodyOf(await r.send("bea", "GetGame", { gameId: r.gameId }))["game"].chatReports).toBeUndefined();
    const clear = { by: republic, channel: group, gameId: r.gameId, id: "1" };
    expect(bodyOf(await r.send("bea", "ChatClearReport", clear))).toEqual({ code: "not-host" });
    const cleared = await r.send("ana", "ChatClearReport", clear);
    expect(bodyOf(cleared)["reports"]).toEqual([]);
    expect((await r.send("ana", "ChatClearReport", clear)).status).toBe(200);
  });

  it("refuses a malformed group, a mute of oneself and a report of a message that is not there", async () => {
    const r = await rig();
    expect(bodyOf(await r.send("ana", "ChatOpenGroup", turnOf(r.gameId, republic, { members: [republic] })))).toEqual({ code: "malformed" });
    expect(bodyOf(await r.send("ana", "ChatMute", turnOf(r.gameId, republic, { target: republic })))["code"]).toBe("bad-chat");
    expect(bodyOf(await r.send("ana", "ChatReport", turnOf(r.gameId, republic, { channel: "table", id: "9", reason: "abuse" })))["code"]).toBe("bad-chat");
    expect(bodyOf(await r.send("ana", "ChatReport", turnOf(r.gameId, republic, { channel: "table", id: "1", reason: "boring" })))).toEqual({ code: "malformed" });
  });
});

describe("what reaches the socket", () => {
  it("pushes a content-free change to the players whose own view changed, and to no other", async () => {
    const r = await rig({ three: true });
    await say(r, "ana", republic, `pair:${republic}:${north}`, "Secret words.");
    expect(r.pushes.map((push) => ({ kind: push.kind, to: push.to }))).toEqual([{ kind: "chat", to: ["sub-ana", "sub-bea"] }]);
    expect(JSON.stringify(r.pushes)).not.toContain("Secret words.");
    r.pushes.length = 0;
    await say(r, "ana", republic, "table", "To everyone.");
    expect(r.pushes[0]?.to).toEqual(["sub-ana", "sub-bea", "sub-cara"]);
    r.pushes.length = 0;
    await r.send("ana", "ChatMute", turnOf(r.gameId, republic, { target: north }));
    expect(r.pushes.map((push) => push.to)).toEqual([["sub-ana"]]);
  });

  it("keeps the talk's words out of every log line", async () => {
    const r = await rig();
    await say(r, "ana", republic, "table", "Words that must not be logged.");
    await say(r, "ana", republic, "table", "   ");
    expect(JSON.stringify(r.logs)).not.toContain("must not be logged");
    expect(r.logs.some((line) => line.outcome === "bad-chat")).toBe(true);
  });
});

describe("AdviseTreaty", () => {
  it("answers for the computer parties only, read-only, and refuses a seat the caller does not hold", async () => {
    const r = await rig({ scenario: shipped });
    const before = (await record(r)).version;
    const asked = await r.send("ana", "AdviseTreaty", turnOf(r.gameId, republic, { body: plain([republic, south]) }));
    expect(asked.status).toBe(200);
    const advice = bodyOf(asked)["advice"] as { faction: string; verdict: string; reasons: unknown[] }[];
    expect(advice.map((one) => one.faction)).toEqual([south]);
    expect(["sign", "close", "refuse"]).toContain(advice[0]?.verdict);
    expect((await record(r)).version).toBe(before);
    expect(r.pushes).toEqual([]);
    expect(bodyOf(await r.send("bea", "AdviseTreaty", turnOf(r.gameId, republic, { body: plain([republic, south]) })))).toEqual({ code: "not-your-seat" });
    // A draft the seat could not make is refused as a draft would be.
    expect(bodyOf(await r.send("ana", "AdviseTreaty", turnOf(r.gameId, republic, { body: plain([north, south]) })))["code"]).toBe("bad-treaty");
    expect(bodyOf(await r.send("ana", "AdviseTreaty", turnOf(r.gameId, republic, { body: { clauses: [] } })))).toEqual({ code: "malformed" });
    expect(bodyOf(await r.send("ana", "AdviseTreaty", { ...turnOf(r.gameId, republic, { body: plain([republic, south]) }), turnNumber: 2 }))).toEqual({ code: "wrong-turn" });
    expect(bodyOf(await r.send("cara", "AdviseTreaty", turnOf(r.gameId, republic, { body: plain([republic, south]) })))).toEqual({ code: "unknown-game" });
  });

  it("refuses after the seat has ended its turn, and says nothing about a human party", async () => {
    const r = await rig({ scenario: shipped });
    const human = await r.send("ana", "AdviseTreaty", turnOf(r.gameId, republic, { body: plain([republic, north]) }));
    expect(bodyOf(human)["advice"]).toEqual([]);
    await r.send("ana", "StopSeat", { factionId: republic, gameId: r.gameId, revision: 0, turnNumber: 1 });
    expect(bodyOf(await r.send("ana", "AdviseTreaty", turnOf(r.gameId, republic, { body: plain([republic, south]) })))).toEqual({ code: "turn-ended" });
  });
});
