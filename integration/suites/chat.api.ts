import { describe, expect, it } from "vitest";
import { cast, expectShape, type Player } from "../support/driver";
import { expectRefusal, spain, startTable } from "../support/game";
import { scanForMarkers } from "../support/leaks";
import { adviceReply, chatReply, clearReply, gameReply } from "../support/schemas";
import { connect, socketAddress, type Watch } from "../support/socket";
import { currentTarget } from "../support/target";

/**
 * Talk over the public API alone: a message reaches the seats of its channel and no other, the computer seat answers a question
 * in the same reply, the socket says only that the game changed, a mute and a report work and only the host clears one, and
 * the advice action answers for a computer seat and for nothing else.
 */
const target = currentTarget();
const sign = (factionId: string, gameId: string) => ({ factionId, gameId, turnNumber: 1 });
const secret = "A secret between the republic and the north";

describe.skipIf(target.capabilities.maxActors < 3)("chat", () => {
  it("round-trips a message, answers a question from the computer, keeps a pair private and pushes without content", async () => {
    const [ana, bea, dan] = cast(target, "chat-round", ["ana", "bea", "dan"]) as [Player, Player, Player];
    const table = await startTable(
      ana,
      spain,
      [
        { factionId: "north", player: bea },
        { factionId: "south", player: dan }
      ],
      "republic"
    );
    const watches: Watch[] = [];
    const url = target.socketUrl;
    if (url !== undefined) {
      for (const player of [ana, bea, dan]) {
        const watch = await connect(socketAddress(url, await player.authorization()));
        watch.send({ gameId: table.gameId, type: "watch" });
        await watch.next("watching", (message) => message.type === "watching");
        watches.push(watch);
      }
    }
    const said = expectShape(
      await ana.call("ChatSay", {
        ...sign("republic", table.gameId),
        channel: "pair:republic:north",
        requestId: "r-1",
        text: secret
      }),
      chatReply
    );
    expect(said.chat.channels.find((channel) => channel.id === "pair:republic:north")?.messages).toHaveLength(1);
    // The same request again posts nothing more.
    expect(
      expectShape(
        await ana.call("ChatSay", {
          ...sign("republic", table.gameId),
          channel: "pair:republic:north",
          requestId: "r-1",
          text: secret
        }),
        chatReply
      ).chat.channels.find((channel) => channel.id === "pair:republic:north")?.messages
    ).toHaveLength(1);
    // The other party reads it; the third seat reads nothing of it, not even the channel.
    const asBea = expectShape(await bea.getGame({ gameId: table.gameId }), gameReply).game;
    expect(JSON.stringify(asBea.chat)).toContain(secret);
    const asDan = expectShape(await dan.getGame({ gameId: table.gameId }), gameReply).game;
    expect(scanForMarkers(asDan.chat, [secret, "pair:republic:north"])).toEqual([]);
    if (url !== undefined) {
      const [, beaWatch, danWatch] = watches as [Watch, Watch, Watch];
      const frame = await beaWatch.next(
        "chat push",
        (message) => message.type === "game-changed" && message.kind === "chat"
      );
      expect(JSON.stringify(frame)).not.toContain(secret);
      expect(Object.keys(frame).sort()).toEqual(["gameId", "kind", "turnNumber", "type", "version"]);
      expect(danWatch.seen.some((message) => message.type === "game-changed" && message.kind === "chat")).toBe(false);
    }
    for (const watch of watches) watch.close();
  }, 120_000);

  it("mutes, reports, and lets only the host clear a report; refuses a seat that is not the caller's", async () => {
    const [ana, bea] = cast(target, "chat-report", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    expectShape(
      await bea.call("ChatSay", { ...sign("north", table.gameId), channel: "table", text: "Hello table." }),
      chatReply
    );
    // A question to the computer is answered in the same reply.
    const asked = expectShape(
      await ana.call("ChatAsk", {
        ...sign("republic", table.gameId),
        channel: "pair:republic:south",
        intent: "friend"
      }),
      chatReply
    );
    expect(asked.chat.channels.find((channel) => channel.id === "pair:republic:south")?.messages).toHaveLength(2);
    const muted = expectShape(
      await ana.call("ChatMute", { ...sign("republic", table.gameId), target: "north" }),
      chatReply
    );
    expect(muted.chat.mutes).toEqual([{ author: "north", by: "republic" }]);
    expect(JSON.stringify(muted.chat.channels)).not.toContain("Hello table.");
    expectShape(
      await ana.call("ChatMute", { ...sign("republic", table.gameId), target: "north", undo: true }),
      chatReply
    );
    const reported = expectShape(
      await ana.call("ChatReport", { ...sign("republic", table.gameId), channel: "table", id: "1", reason: "spam" }),
      chatReply
    );
    expect(reported.chat.reports).toHaveLength(1);
    const host = expectShape(await ana.getGame({ gameId: table.gameId }), gameReply).game;
    expect(host.chatReports).toHaveLength(1);
    expect(JSON.stringify(host.chatReports)).not.toContain("Hello table.");
    expect(expectShape(await bea.getGame({ gameId: table.gameId }), gameReply).game.chatReports).toBeUndefined();
    const clear = { gameId: table.gameId, handle: host.chatReports?.[0]?.handle ?? "" };
    expectRefusal(await ana.call("ChatClearReport", { gameId: table.gameId, handle: "0".repeat(32) }), "bad-chat", 409);
    expectRefusal(await bea.call("ChatClearReport", clear), "not-host", 403);
    expect(expectShape(await ana.call("ChatClearReport", clear), clearReply).reports).toEqual([]);
    expectRefusal(
      await bea.call("ChatSay", { ...sign("republic", table.gameId), channel: "table", text: "I am the republic." }),
      "not-your-seat",
      403
    );
    expectRefusal(
      await ana.call("ChatSay", { ...sign("republic", table.gameId), channel: "table", text: "x".repeat(5000) }),
      "malformed",
      400
    );
    expectRefusal(await ana.call("ChatSay", { gameId: table.gameId }), "malformed", 400);
    expectRefusal(
      await ana.call("ChatSay", { ...sign("republic", table.gameId), channel: "table", text: "   " }),
      "bad-chat",
      409
    );
    expectRefusal(
      await ana.call("ChatSay", {
        channel: "table",
        factionId: "republic",
        gameId: table.gameId,
        text: "x",
        turnNumber: 9
      }),
      "wrong-turn",
      409
    );
    expectRefusal(
      await ana.call("ChatSay", { ...sign("republic", "g-000000000000000000000000"), channel: "table", text: "x" }),
      "unknown-game",
      404
    );
  }, 120_000);

  it("caps the talk commands one seat may have accepted in a turn", async () => {
    const [ana, bea] = cast(target, "chat-limit", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    for (let n = 0; n < 60; n += 1)
      expectShape(
        await ana.call("ChatMute", {
          ...sign("republic", table.gameId),
          target: "north",
          ...(n % 2 === 1 ? { undo: true } : {})
        }),
        chatReply
      );
    const over = await ana.call("ChatMute", { ...sign("republic", table.gameId), target: "north" });
    expectRefusal(over, "chat-limit", 429);
    expect(over.body).toEqual({ code: "chat-limit" });
    expectShape(await bea.call("ChatMute", { ...sign("north", table.gameId), target: "republic" }), chatReply);
  }, 120_000);

  it("advises on a draft for a computer seat, and refuses a seat the caller does not hold", async () => {
    const [ana, bea] = cast(target, "chat-advice", ["ana", "bea"]) as [Player, Player];
    const table = await startTable(ana, spain, [{ factionId: "north", player: bea }], "republic");
    const body = {
      clauses: [{ members: ["republic", "south"], type: "non-aggression" }],
      lifetime: 2,
      parties: ["republic", "south"]
    };
    const advice = expectShape(
      await ana.call("AdviseTreaty", { ...sign("republic", table.gameId), body }),
      adviceReply
    );
    expect(advice.advice.map((one) => one.faction)).toEqual(["south"]);
    expectRefusal(await bea.call("AdviseTreaty", { ...sign("republic", table.gameId), body }), "not-your-seat", 403);
    expectRefusal(
      await ana.call("AdviseTreaty", { ...sign("republic", table.gameId), body: { clauses: [] } }),
      "malformed",
      400
    );
  }, 120_000);
});
