import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { emptyChat } from "../../../main/engine/chat/state";
import { maxChatCommands } from "../../../server/http/chat";
import { handle } from "../../../server/http/handlers";
import { scenario as shipped } from "../fixtures";
import { airWorld } from "../../diplomacy/fixture";
import { bodyOf, harness, lobby, north, readyGuests, republic, south } from "./harness";
import { plain, record, rig, turnOf, type Rig } from "./treatyKit";

const say = (
  r: Rig,
  person: "ana" | "bea" | "cara",
  faction: string,
  channel: string,
  text: string,
  extra: object = {}
) => r.send(person, "ChatSay", turnOf(r.gameId, faction, { channel, text, ...extra }));
const table = (reply: { body: unknown }, id = "table"): readonly { body: unknown; author: string }[] =>
  (
    reply.body as { chat: { channels: { id: string; messages: { body: unknown; author: string }[] }[] } }
  ).chat.channels.find((channel) => channel.id === id)?.messages ?? [];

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
    expect(bodyOf(await say(r, "cara", south, "group:nowhere", "Hello?"))).toEqual({
      code: "bad-chat",
      refusal: { code: "bad-channel" }
    });
    expect(bodyOf(await say(r, "cara", south, `pair:${republic}:${north}`, "Hello?"))).toEqual({
      code: "bad-chat",
      refusal: { code: "not-a-member" }
    });
    expect(JSON.stringify(bodyOf(await r.send("bea", "GetGame", { gameId: r.gameId }))["game"].chat)).toContain(
      "Between us."
    );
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
    expect(bodyOf(await say(r, "ana", republic, "table", "x", { requestId: "has space" }))).toEqual({
      code: "malformed"
    });
    expect(
      bodyOf(
        await r.send("ana", "ChatSay", {
          ...turnOf(r.gameId, republic, { channel: "table", text: "x" }),
          turnNumber: 2
        })
      )
    ).toEqual({ code: "wrong-turn" });
    expect(bodyOf(await r.send("ana", "ChatSay", turnOf("nope", republic, { channel: "table", text: "x" })))).toEqual({
      code: "unknown-game"
    });
    expect(
      bodyOf(await r.send("cara", "ChatSay", turnOf(r.gameId, republic, { channel: "table", text: "x" })))
    ).toEqual({ code: "unknown-game" });
    const blank = await say(r, "ana", republic, "table", "   ");
    expect(blank.status).toBe(409);
    expect(bodyOf(blank)["code"]).toBe("bad-chat");
    const now = await record(r);
    await r.store.saveGame(
      { ...now, status: "stopped", stopReason: "host", version: now.version + 1 },
      now.version,
      r.clock.now,
      { deadline: "clear" }
    );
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
    const toggle = (n: number) =>
      r.send("ana", "ChatMute", turnOf(r.gameId, republic, { target: north, ...(n % 2 === 1 ? { undo: true } : {}) }));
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
    const asked = await r.send(
      "ana",
      "ChatAsk",
      turnOf(r.gameId, republic, { channel: `pair:${republic}:${south}`, intent: "friend" })
    );
    expect(asked.status).toBe(200);
    const channel = (bodyOf(asked)["chat"].channels as { id: string; messages: { author: string }[] }[]).find(
      (one) => one.id === `pair:${republic}:${south}`
    );
    expect(channel?.messages.map((message) => message.author)).toEqual([republic, south]);
    // bea (north) cannot see that talk, and was sent nothing about it.
    expect(JSON.stringify(bodyOf(await r.send("bea", "GetGame", { gameId: r.gameId }))["game"].chat)).not.toContain(
      south
    );
    expect(r.pushes.flatMap((push) => push.to ?? [])).not.toContain("sub-bea");
  });
});

describe("ChatOpenGroup, ChatMute, ChatReport, ChatClearReport", () => {
  it("opens a group once (a repeat names the same group), mutes and unmutes, reports, and lets only the host clear", async () => {
    const r = await rig({ three: true });
    const first = await r.send(
      "ana",
      "ChatOpenGroup",
      turnOf(r.gameId, republic, { members: [republic, north, south] })
    );
    expect(first.status).toBe(200);
    const group = bodyOf(first)["channel"] as string;
    const again = await r.send(
      "ana",
      "ChatOpenGroup",
      turnOf(r.gameId, republic, { members: [south, north, republic] })
    );
    expect(bodyOf(again)["channel"]).toBe(group);
    await say(r, "bea", north, group, "Hello all.");
    const muted = await r.send("ana", "ChatMute", turnOf(r.gameId, republic, { target: north }));
    expect(muted.status).toBe(200);
    expect(JSON.stringify(bodyOf(muted)["chat"].channels)).not.toContain("Hello all.");
    expect(bodyOf(muted)["chat"].mutes).toEqual([{ author: north, by: republic }]);
    expect(JSON.stringify(bodyOf(await r.send("cara", "GetGame", { gameId: r.gameId }))["game"].chat)).toContain(
      "Hello all."
    );
    const undone = await r.send("ana", "ChatMute", turnOf(r.gameId, republic, { target: north, undo: true }));
    expect(JSON.stringify(bodyOf(undone)["chat"].channels)).toContain("Hello all.");
    const reported = await r.send(
      "ana",
      "ChatReport",
      turnOf(r.gameId, republic, { channel: group, id: "1", reason: "abuse" })
    );
    expect(reported.status).toBe(200);
    expect(bodyOf(reported)["chat"].reports).toHaveLength(1);
    expect(
      (await r.send("ana", "ChatReport", turnOf(r.gameId, republic, { channel: group, id: "1", reason: "abuse" })))
        .status
    ).toBe(200);
    // Only the host reads every report, and the report carries no text.
    const host = bodyOf(await r.send("ana", "GetGame", { gameId: r.gameId }))["game"];
    expect(host.chatReports).toHaveLength(1);
    expect(JSON.stringify(host.chatReports)).not.toContain("Hello all.");
    expect(bodyOf(await r.send("bea", "GetGame", { gameId: r.gameId }))["game"].chatReports).toBeUndefined();
    // The host holds the republic, a member of the group: it reads the report in full, with a handle.
    expect(host.chatReports[0]).toMatchObject({ by: republic, channel: group, id: "1", reason: "abuse", turn: 1 });
    const clear = { gameId: r.gameId, handle: host.chatReports[0].handle };
    expect(bodyOf(await r.send("bea", "ChatClearReport", clear))).toEqual({ code: "not-host" });
    const cleared = await r.send("ana", "ChatClearReport", clear);
    expect(bodyOf(cleared)["reports"]).toEqual([]);
    // Already cleared: the handle matches nothing.
    expect(bodyOf(await r.send("ana", "ChatClearReport", clear))).toEqual({
      code: "bad-chat",
      refusal: { code: "message-unknown" }
    });
  });

  it("refuses a malformed group, a mute of oneself and a report of a message that is not there", async () => {
    const r = await rig();
    expect(bodyOf(await r.send("ana", "ChatOpenGroup", turnOf(r.gameId, republic, { members: [republic] })))).toEqual({
      code: "malformed"
    });
    expect(bodyOf(await r.send("ana", "ChatMute", turnOf(r.gameId, republic, { target: republic })))["code"]).toBe(
      "bad-chat"
    );
    expect(
      bodyOf(
        await r.send("ana", "ChatReport", turnOf(r.gameId, republic, { channel: "table", id: "9", reason: "abuse" }))
      )["code"]
    ).toBe("bad-chat");
    expect(
      bodyOf(
        await r.send("ana", "ChatReport", turnOf(r.gameId, republic, { channel: "table", id: "1", reason: "boring" }))
      )
    ).toEqual({ code: "malformed" });
  });
});

describe("what reaches the socket", () => {
  it("pushes a content-free change to the players whose own view changed, and to no other", async () => {
    const r = await rig({ three: true });
    await say(r, "ana", republic, `pair:${republic}:${north}`, "Secret words.");
    expect(r.pushes.map((push) => ({ kind: push.kind, to: push.to }))).toEqual([
      { kind: "chat", to: ["sub-ana", "sub-bea"] }
    ]);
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
    expect(JSON.stringify(r.logs)).not.toContain("must not be logged"); // wording-ok: author or tool message, fixture or id, not player wording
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
    expect(
      bodyOf(await r.send("bea", "AdviseTreaty", turnOf(r.gameId, republic, { body: plain([republic, south]) })))
    ).toEqual({ code: "not-your-seat" });
    // A draft the seat could not make is refused as a draft would be.
    expect(
      bodyOf(await r.send("ana", "AdviseTreaty", turnOf(r.gameId, republic, { body: plain([north, south]) })))["code"]
    ).toBe("bad-treaty");
    expect(bodyOf(await r.send("ana", "AdviseTreaty", turnOf(r.gameId, republic, { body: { clauses: [] } })))).toEqual({
      code: "malformed"
    });
    expect(
      bodyOf(
        await r.send("ana", "AdviseTreaty", {
          ...turnOf(r.gameId, republic, { body: plain([republic, south]) }),
          turnNumber: 2
        })
      )
    ).toEqual({ code: "wrong-turn" });
    expect(
      bodyOf(await r.send("cara", "AdviseTreaty", turnOf(r.gameId, republic, { body: plain([republic, south]) })))
    ).toEqual({ code: "unknown-game" });
  });

  it("refuses after the seat has ended its turn, and says nothing about a human party", async () => {
    const r = await rig({ scenario: shipped });
    const human = await r.send("ana", "AdviseTreaty", turnOf(r.gameId, republic, { body: plain([republic, north]) }));
    expect(bodyOf(human)["advice"]).toEqual([]);
    await r.send("ana", "StopSeat", { factionId: republic, gameId: r.gameId, revision: 0, turnNumber: 1 });
    expect(
      bodyOf(await r.send("ana", "AdviseTreaty", turnOf(r.gameId, republic, { body: plain([republic, south]) })))
    ).toEqual({ code: "turn-ended" });
  });
});

describe("a host who is also a rival seat", () => {
  it("reads a report in full only for a channel its own seat can read, and otherwise gets a handle and the turn", async () => {
    const r = await rig({ three: true });
    await say(r, "bea", north, `pair:${north}:${south}`, "Private between north and south.");
    await say(r, "ana", republic, `pair:${republic}:${north}`, "Mine.");
    r.pushes.length = 0;
    // The host (ana, the republic) is pushed nothing for a private talk it is not in.
    await say(r, "bea", north, `pair:${north}:${south}`, "More.");
    expect(r.pushes.flatMap((push) => push.to ?? [])).not.toContain("sub-ana");
    await r.send(
      "cara",
      "ChatReport",
      turnOf(r.gameId, south, { channel: `pair:${north}:${south}`, id: "1", reason: "abuse" })
    );
    await r.send(
      "bea",
      "ChatReport",
      turnOf(r.gameId, north, { channel: `pair:${republic}:${north}`, id: "1", reason: "spam" })
    );
    const host = bodyOf(await r.send("ana", "GetGame", { gameId: r.gameId }))["game"];
    expect(host.chatReports).toHaveLength(2);
    const [hidden, shown] = host.chatReports;
    expect(Object.keys(hidden).sort()).toEqual(["handle", "turn"]);
    expect(shown).toMatchObject({ by: north, channel: `pair:${republic}:${north}` });
    const text = JSON.stringify(host);
    expect(text).not.toContain(`pair:${north}:${south}`);
    expect(text).not.toContain("chatKey");
    // A handle cannot be worked out from the game's data: it differs from a plain hash of what it stands for.
    expect(hidden.handle).toMatch(/^[0-9a-f]{32}$/u);
    // Clearing by handle works, a forged handle is refused, and only the host may clear.
    expect(bodyOf(await r.send("ana", "ChatClearReport", { gameId: r.gameId, handle: "f".repeat(32) }))).toEqual({
      code: "bad-chat",
      refusal: { code: "message-unknown" }
    });
    expect(bodyOf(await r.send("ana", "ChatClearReport", { gameId: r.gameId, handle: "short" }))).toEqual({
      code: "malformed"
    });
    const cleared = await r.send("ana", "ChatClearReport", { gameId: r.gameId, handle: hidden.handle });
    expect(bodyOf(cleared)["reports"]).toEqual([shown]);
    expect((await r.send("bea", "ChatClearReport", { gameId: r.gameId, handle: shown.handle })).status).toBe(403);
  });

  it("pushes the host when a report it can see appears, and not when the host's own seat sees nothing change", async () => {
    const r = await rig({ three: true });
    await say(r, "bea", north, `pair:${north}:${south}`, "Hidden.");
    r.pushes.length = 0;
    await r.send(
      "cara",
      "ChatReport",
      turnOf(r.gameId, south, { channel: `pair:${north}:${south}`, id: "1", reason: "abuse" })
    );
    // The host's list gained a handle and a turn, so it is told that, and cara is told its own report.
    expect(r.pushes.map((push) => push.to)).toEqual([["sub-cara", "sub-ana"]]);
    r.pushes.length = 0;
    await r.send("cara", "ChatMute", turnOf(r.gameId, south, { target: north }));
    expect(r.pushes.flatMap((push) => push.to ?? [])).not.toContain("sub-ana");
  });
});

describe("refusals and edges", () => {
  it("refuses a body the schema takes but the command parser does not, and a stopped game for clear and advice", async () => {
    const r = await rig({ scenario: shipped });
    expect(bodyOf(await say(r, "ana", republic, "constructor", "x"))).toEqual({ code: "malformed" });
    expect(bodyOf(await r.send("ana", "AdviseTreaty", turnOf(r.gameId, republic, { body: { clauses: [] } })))).toEqual({
      code: "malformed"
    });
    const now = await record(r);
    await r.store.saveGame(
      { ...now, status: "stopped", stopReason: "host", version: now.version + 1 },
      now.version,
      r.clock.now,
      { deadline: "clear" }
    );
    expect(bodyOf(await r.send("ana", "ChatClearReport", { gameId: r.gameId, handle: "0".repeat(32) }))).toEqual({
      code: "game-stopped"
    });
    expect(
      bodyOf(await r.send("ana", "AdviseTreaty", turnOf(r.gameId, republic, { body: plain([republic, south]) })))
    ).toEqual({ code: "game-stopped" });
  });

  it("takes the optional `to` and `subject`", async () => {
    const r = await rig({ scenario: shipped, three: false });
    expect((await say(r, "ana", republic, "table", "South, are you with us?", { to: south })).status).toBe(200);
    const asked = await r.send(
      "ana",
      "ChatAsk",
      turnOf(r.gameId, republic, { channel: "table", intent: "attack", subject: north, to: south })
    );
    expect(asked.status).toBe(200);
  });

  it("gives a group a repeat open with the same members as the same group", async () => {
    const r = await rig({ three: true });
    const one = bodyOf(
      await r.send("ana", "ChatOpenGroup", turnOf(r.gameId, republic, { members: [republic, north, south] }))
    )["channel"];
    expect(
      bodyOf(await r.send("bea", "ChatOpenGroup", turnOf(r.gameId, north, { members: [republic, north, south] })))[
        "channel"
      ]
    ).toBe(one);
  });

  it("answers a retried say that landed with success even after the deadline, and keeps an ask's id apart from a say's", async () => {
    const r = await rig({ timerMinutes: 10 });
    await say(r, "ana", republic, "table", "Once.", { requestId: "same" });
    const ask = await r.send(
      "ana",
      "ChatAsk",
      turnOf(r.gameId, republic, { channel: `pair:${republic}:${north}`, intent: "friend", requestId: "same" })
    );
    expect(
      (ask.body as { chat: { channels: { id: string }[] } }).chat.channels.some(
        (channel) => channel.id === `pair:${republic}:${north}`
      )
    ).toBe(true);
    r.clock.now += 10 * 24 * 60 * 60_000;
    expect((await say(r, "ana", republic, "table", "Once.", { requestId: "same" })).status).toBe(200);
    expect(bodyOf(await say(r, "ana", republic, "table", "New.", { requestId: "other" }))).toEqual({
      code: "deadline-passed"
    });
  });
});

describe("GetGame's talk", () => {
  it("gives no chat to a spectator or a holder of two seats, none to a non-host for chatReports, and reads a named seat the caller holds", async () => {
    const h = harness({ scenario: airWorld() });
    const made = await lobby(h);
    await h.call("ana", "AssociateSeat", { factionId: north, gameId: made.gameId, inviteCode: made.inviteCode });
    await h.call("bea", "AssociateSeat", { factionId: south, gameId: made.gameId, inviteCode: made.inviteCode });
    await readyGuests(h, made.gameId, ["bea"]);
    expect(bodyOf(await h.call("ana", "StartGame", { gameId: made.gameId }))["game"]).toBeDefined();
    expect(bodyOf(await h.call("cara", "GetGame", { inviteCode: made.inviteCode }))["game"].chat).toBeUndefined();
    const both = bodyOf(await h.call("ana", "GetGame", { gameId: made.gameId }))["game"];
    expect(both.chat).toBeUndefined();
    expect(
      bodyOf(await h.call("ana", "GetGame", { factionId: north, gameId: made.gameId }))["game"].chat
    ).toBeDefined();
    expect(bodyOf(await h.call("ana", "GetGame", { factionId: south, gameId: made.gameId }))).toEqual({
      code: "not-your-seat"
    });
    expect(bodyOf(await h.call("bea", "GetGame", { gameId: made.gameId }))["game"].chatReports).toBeUndefined();
  });
});
describe("the secret behind the host's report handles", () => {
  const unkeyed = (report: { by: string; channel: string; id: string }): string =>
    createHmac("sha256", "").update(`${report.channel}\n${report.id}\n${report.by}`).digest("hex").slice(0, 32);

  it("keys the handle with a secret (not the empty key), and keeps the key when a second report is made", async () => {
    const r = await rig({ three: true });
    const pair = `pair:${north}:${south}`;
    await say(r, "bea", north, pair, "One.");
    await say(r, "bea", north, pair, "Two.");
    await r.send("cara", "ChatReport", turnOf(r.gameId, south, { channel: pair, id: "1", reason: "abuse" }));
    const first = bodyOf(await r.send("ana", "GetGame", { gameId: r.gameId }))["game"].chatReports[0].handle as string;
    expect(first).not.toBe(unkeyed({ by: south, channel: pair, id: "1" }));
    const key = (await record(r)).chatKey;
    expect(key).toMatch(/^[0-9a-f]{64}$/u);
    await r.send("cara", "ChatReport", turnOf(r.gameId, south, { channel: pair, id: "2", reason: "spam" }));
    const after = bodyOf(await r.send("ana", "GetGame", { gameId: r.gameId }))["game"].chatReports as {
      handle: string;
    }[];
    expect(after).toHaveLength(2);
    expect(after[0]?.handle).toBe(first);
    expect((await record(r)).chatKey).toBe(key);
  });

  it("shows a host with two seats, in full, a report in a channel only its second seat is in", async () => {
    const h = harness({ scenario: airWorld() });
    const made = await lobby(h);
    await h.call("ana", "AssociateSeat", { factionId: north, gameId: made.gameId, inviteCode: made.inviteCode });
    await h.call("bea", "AssociateSeat", { factionId: south, gameId: made.gameId, inviteCode: made.inviteCode });
    await readyGuests(h, made.gameId, ["bea"]);
    await h.call("ana", "StartGame", { gameId: made.gameId });
    const pair = `pair:${north}:${south}`;
    await h.call("bea", "ChatSay", turnOf(made.gameId, south, { channel: pair, text: "Hello." }));
    await h.call("ana", "ChatSay", turnOf(made.gameId, north, { channel: pair, text: "Hi." }));
    await h.call("bea", "ChatReport", turnOf(made.gameId, south, { channel: pair, id: "2", reason: "spam" }));
    const seen = bodyOf(await h.call("ana", "GetGame", { gameId: made.gameId }))["game"].chatReports;
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ by: south, channel: pair, id: "2", reason: "spam" });
  });

  it("hides a group the host is not in, and the group's id appears nowhere in what the host is sent", async () => {
    const r = await rig({ three: true });
    const group = "group:abc1234567";
    const now = await record(r);
    const chat = now.state.chat ?? emptyChat;
    const hidden = {
      id: group,
      kind: "group" as const,
      members: [north, south],
      messages: [{ author: north, body: "Secret group.", id: "1", kind: "say" as const, turn: 1 }],
      next: 2,
      opened: 1,
      opener: north
    };
    await r.store.saveGame(
      {
        ...now,
        state: { ...now.state, chat: { ...chat, channels: [...chat.channels, hidden] } },
        version: now.version + 1
      },
      now.version,
      r.clock.now
    );
    expect(
      (await r.send("cara", "ChatReport", turnOf(r.gameId, south, { channel: group, id: "1", reason: "abuse" }))).status
    ).toBe(200);
    const text = JSON.stringify(bodyOf(await r.send("ana", "GetGame", { gameId: r.gameId })));
    expect(text).not.toContain(group);
    expect(text).not.toContain("Secret group.");
    const host = bodyOf(await r.send("ana", "GetGame", { gameId: r.gameId }))["game"].chatReports;
    expect(Object.keys(host[0]).sort()).toEqual(["handle", "turn"]);
    expect(r.pushes.flatMap((push) => push.to ?? [])).toContain("sub-ana");
  });

  it("answers a retry with the same id and a different body after the deadline as the first message, and posts nothing", async () => {
    const r = await rig({ timerMinutes: 10 });
    await say(r, "ana", republic, "table", "First.", { requestId: "same" });
    r.clock.now += 10 * 24 * 60 * 60_000;
    const again = await say(r, "ana", republic, "table", "Quite different.", { requestId: "same" });
    expect(again.status).toBe(200);
    expect(table(again).map((message) => message.body)).toEqual(["First."]);
  });

  it("shows no report and clears none when a record has reports but no key, and refuses a short draw of entropy", async () => {
    const r = await rig({ three: true });
    await say(r, "bea", north, "table", "Hi.");
    await r.send("cara", "ChatReport", turnOf(r.gameId, south, { channel: "table", id: "1", reason: "abuse" }));
    const { chatKey, ...keyless } = await record(r);
    expect(chatKey).toBeDefined();
    const now = await record(r);
    await r.store.saveGame({ ...keyless, version: now.version + 1 }, now.version, r.clock.now);
    expect(bodyOf(await r.send("ana", "GetGame", { gameId: r.gameId }))["game"].chatReports).toBeUndefined();
    expect(
      bodyOf(
        await r.send("ana", "ChatClearReport", {
          gameId: r.gameId,
          handle: unkeyed({ by: south, channel: "table", id: "1" })
        })
      )
    ).toEqual({ code: "bad-chat", refusal: { code: "message-unknown" } });
    const fresh = await rig({ three: true });
    await say(fresh, "bea", north, "table", "Hi.");
    const short = await handle(
      "ChatReport",
      { ...fresh.deps, entropy: () => Promise.resolve(new Uint8Array(10)) },
      { playerId: "sub-cara" as never },
      turnOf(fresh.gameId, south, { channel: "table", id: "1", reason: "abuse" })
    );
    expect(short.status).toBe(500);
    expect((await record(fresh)).chatKey).toBeUndefined();
  });
});

describe("talk in a lobby", () => {
  /** A lobby of ana (north) and bea (south), cara a bystander with no seat. */
  async function gathered() {
    const h = harness({ scenario: airWorld() });
    const made = await lobby(h);
    await h.call("ana", "DisassociateSeat", { factionId: republic, gameId: made.gameId });
    await h.call("ana", "AssociateSeat", { factionId: north, gameId: made.gameId, inviteCode: made.inviteCode });
    await h.call("bea", "AssociateSeat", { factionId: south, gameId: made.gameId, inviteCode: made.inviteCode });
    return { gameId: made.gameId, h, inviteCode: made.inviteCode };
  }
  const lobbySay = (
    h: Awaited<ReturnType<typeof gathered>>["h"],
    who: "ana" | "bea" | "cara",
    gameId: string,
    faction: string,
    text: string
  ) => h.call(who, "ChatSay", turnOf(gameId, faction, { channel: "table", text }));

  it("takes a line to the table from a seat holder, tells the seat holders, and is read back by the others", async () => {
    const { gameId, h } = await gathered();
    const told: { to?: readonly string[] }[] = [];
    const changed = (change: { to?: readonly string[] }): Promise<void> => {
      told.push(change);
      return Promise.resolve();
    };
    const posted = await handle(
      "ChatSay",
      { ...h.deps, changed },
      { playerId: (await import("./harness")).people.bea },
      turnOf(gameId, south, { channel: "table", text: "Hello." })
    );
    expect(posted.status).toBe(200);
    expect(table(posted).map((message) => [message.author, message.body])).toEqual([[south, "Hello."]]);
    expect(told).toHaveLength(1);
    expect(told[0]?.to).toEqual(
      expect.arrayContaining([(await import("./harness")).people.ana, (await import("./harness")).people.bea])
    );
    const seen = bodyOf(await h.call("ana", "GetGame", { factionId: north, gameId }))["game"];
    expect(seen.chat.channels.find((channel: { id: string }) => channel.id === "table").messages).toHaveLength(1);
    expect(seen.diplomacy).toBeUndefined();
    // Somebody with no side cannot speak, nor speak as another's side, nor read.
    expect(bodyOf(await lobbySay(h, "cara", gameId, south, "Me too."))).toEqual({ code: "unknown-game" });
    expect(bodyOf(await lobbySay(h, "ana", gameId, south, "As bea."))).toEqual({ code: "not-your-seat" });
    expect(bodyOf(await h.call("cara", "GetGame", { gameId }))).toEqual({ code: "unknown-game" });
  });

  it("answers a line that does not parse as malformed, and keeps not-started for the wrong kind or channel", async () => {
    const { gameId, h } = await gathered();
    const bad = await h.call("ana", "ChatSay", turnOf(gameId, north, { channel: "table", text: "a\u0007b" }));
    expect(bodyOf(bad)).toEqual({ code: "malformed" });
  });

  it("does not count lobby says against the cap", async () => {
    const { gameId, h } = await gathered();
    for (let i = 0; i <= maxChatCommands; i += 1) {
      const reply = await h.call(
        "ana",
        "ChatSay",
        turnOf(gameId, north, { channel: "table", text: `Line ${String(i)}`, requestId: `r${String(i)}` })
      );
      expect(reply.status, `line ${String(i)}`).toBe(200);
    }
  });

  it("refuses a group, an ask, a mute or a line to anywhere but the table as not started", async () => {
    const { gameId, h } = await gathered();
    const refused = (reply: { body: unknown }) => bodyOf(reply as never);
    expect(refused(await h.call("ana", "ChatOpenGroup", turnOf(gameId, north, { members: [north, south] })))).toEqual({
      code: "not-started"
    });
    expect(
      refused(await h.call("ana", "ChatAsk", turnOf(gameId, north, { channel: "table", intent: "friend" })))
    ).toEqual({ code: "not-started" });
    expect(refused(await h.call("ana", "ChatMute", turnOf(gameId, north, { target: south })))).toEqual({
      code: "not-started"
    });
    expect(
      refused(await h.call("ana", "ChatSay", turnOf(gameId, north, { channel: `pair:${north}:${south}`, text: "hi" })))
    ).toEqual({ code: "not-started" });
  });
});
