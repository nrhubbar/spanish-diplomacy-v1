import { describe, expect, it } from "vitest";
import type { DraftBody } from "../../main/engine/types";
import { createRemoteClient } from "../../main/remote/client";
import { createDevAuth } from "../../main/remote/devAuth";
import { onlineRefusalText } from "../../main/remote/words";
import { airWorld, body as draftBody, funds, north, republic, south } from "../diplomacy/fixture";
import { harness, started } from "../server/http/harness";
import { fakeSockets, gid, handlerFetch, memoryStorage, player, tick, until, fakeTimeEachTest } from "./support";

fakeTimeEachTest();

const rules = (): ReturnType<typeof harness> => harness({ scenario: airWorld() });
const refusals = (p: ReturnType<typeof player>) =>
  p.events.flatMap((event) => (event.kind === "refused" ? [event] : []));
const draftsOf = async (h: ReturnType<typeof harness>, gameId: string) =>
  (await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" }))?.record.state.diplomacy?.drafts ?? [];
const note = (lifetime = 2): DraftBody =>
  draftBody([republic, north], [{ members: [republic, north], type: "non-aggression" } as never], lifetime);
const create = (body: DraftBody = note()) => ({
  command: { body, factionId: republic, kind: "draft-treaty" as const, turnNumber: 1 }
});

/** A fetch that does the call for real and then loses the reply, for the first `times` calls of an action. */
function losing(real: typeof fetch, action: string, times = 1): typeof fetch {
  let left = times;
  return (input, init) => {
    const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!target.endsWith(`/${action}`) || left <= 0) return real(input, init);
    left -= 1;
    return real(input, init).then(() => {
      throw new TypeError("the reply was lost");
    });
  };
}

describe("the online client's treaty commands", () => {
  it("drafts, amends, marks and abandons through the same GameClient.send, and both players see each change as a view", async () => {
    const h = rules();
    const { gameId } = await started(h);
    const ana = player(h, "ana");
    const bea = player(h, "bea");
    await ana.client.online.open(gid(gameId));
    await bea.client.online.open(gid(gameId));
    ana.client.send({ ...create(), gameId: gid(gameId), kind: "game" });
    await until(() => ana.views().at(-1)?.state.diplomacy?.drafts.length === 1);
    expect((await draftsOf(h, gameId))[0]?.id).toBe("republic-1");
    // The other player sees it after one look (a socket frame would cause it).
    await bea.client.online.open(gid(gameId));
    await until(() => bea.views().at(-1)?.state.diplomacy?.drafts.length === 1);
    bea.client.send({
      command: {
        draftId: "republic-1",
        factionId: north,
        kind: "mark-treaty",
        mark: "signed",
        revision: 1,
        turnNumber: 1
      },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(async () => (await draftsOf(h, gameId))[0]?.marks[north] === "signed");
    ana.client.send({
      command: {
        body: note(3),
        draftId: "republic-1",
        factionId: republic,
        kind: "draft-treaty",
        revision: 1,
        turnNumber: 1
      },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(async () => (await draftsOf(h, gameId))[0]?.revision === 2);
    expect((await draftsOf(h, gameId))[0]?.marks).toEqual({});
    ana.client.send({
      command: { draftId: "republic-1", factionId: republic, kind: "abandon-treaty", turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(async () => (await draftsOf(h, gameId)).length === 0);
    expect(refusals(ana)).toEqual([]);
    ana.client.dispose();
    bea.client.dispose();
  });

  it("tells a refusal as the local host does: bad-treaty with the engine's reason, a stale mark too, after bringing the player up to date", async () => {
    const h = rules();
    const { gameId } = await started(h);
    const ana = player(h, "ana");
    await ana.client.online.open(gid(gameId));
    ana.client.send({
      command: {
        body: draftBody([north, south], [{ members: [north, south], type: "non-aggression" } as never]),
        factionId: republic,
        kind: "draft-treaty",
        turnNumber: 1
      },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => refusals(ana).length === 1);
    expect(refusals(ana)[0]?.refusal).toEqual({ code: "bad-treaty", refusal: { code: "not-a-party" } });
    ana.client.send({ ...create(), gameId: gid(gameId), kind: "game" });
    await until(() => ana.views().at(-1)?.state.diplomacy?.drafts.length === 1);
    ana.client.send({
      command: {
        draftId: "republic-1",
        factionId: republic,
        kind: "mark-treaty",
        mark: "signed",
        revision: 9,
        turnNumber: 1
      },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => refusals(ana).length === 2);
    expect(refusals(ana)[1]).toMatchObject({
      refusal: { code: "bad-treaty", refusal: { code: "draft-changed" } },
      turnNumber: 1
    });
    ana.client.dispose();
  });

  it("makes one draft when the reply to a create is lost and the create is sent again", async () => {
    const h = rules();
    const { gameId } = await started(h);
    const ana = player(h, "ana", { fetch: losing(handlerFetch(h).fetch, "CreateDraft") });
    await ana.client.online.open(gid(gameId));
    ana.client.send({ ...create(), gameId: gid(gameId), kind: "game" });
    await until(() => ana.views().at(-1)?.state.diplomacy?.drafts.length === 1);
    expect(await draftsOf(h, gameId)).toHaveLength(1);
    expect(refusals(ana)).toEqual([]);
    ana.client.dispose();
  });

  it("takes an amendment, a mark and an abandon whose first try landed as done, with no refusal shown", async () => {
    for (const action of ["AmendDraft", "MarkDraft", "AbandonDraft", "EndAgreement", "SetWarCase"]) {
      const h = rules();
      const { gameId } = await started(h);
      const ana = player(h, "ana", { fetch: losing(handlerFetch(h).fetch, action) });
      await ana.client.online.open(gid(gameId));
      ana.client.send({ ...create(), gameId: gid(gameId), kind: "game" });
      await until(() => ana.views().at(-1)?.state.diplomacy?.drafts.length === 1);
      const commands = {
        AbandonDraft: { draftId: "republic-1", factionId: republic, kind: "abandon-treaty" as const, turnNumber: 1 },
        AmendDraft: {
          body: note(3),
          draftId: "republic-1",
          factionId: republic,
          kind: "draft-treaty" as const,
          revision: 1,
          turnNumber: 1
        },
        EndAgreement: {
          agreementId: "nothing",
          factionId: republic,
          how: "notice" as const,
          kind: "end-agreement" as const,
          turnNumber: 1
        },
        MarkDraft: {
          draftId: "republic-1",
          factionId: republic,
          kind: "mark-treaty" as const,
          mark: "signed" as const,
          revision: 1,
          turnNumber: 1
        },
        SetWarCase: { against: north, factionId: republic, kind: "war-case" as const, turnNumber: 1 }
      } as const;
      ana.client.send({ command: commands[action as keyof typeof commands], gameId: gid(gameId), kind: "game" });
      await tick(60);
      if (action === "EndAgreement")
        expect(refusals(ana)[0]?.refusal).toMatchObject({ code: "bad-treaty", refusal: { code: "agreement-unknown" } });
      else if (action === "SetWarCase")
        // Spain has no consent rule: the server answers the request with its refusal.
        expect(refusals(ana)[0]?.refusal).toMatchObject({ code: "bad-treaty", refusal: { code: "no-consent-rule" } });
      else expect(refusals(ana), action).toEqual([]);
      const drafts = await draftsOf(h, gameId);
      if (action === "AbandonDraft") expect(drafts).toEqual([]);
      if (action === "AmendDraft") expect(drafts[0]?.revision).toBe(2);
      if (action === "MarkDraft") expect(drafts[0]?.marks).toEqual({ [republic]: "signed" });
      ana.client.dispose();
    }
  });

  it("words the draft limit in plain English, and sends nothing for a command that names no open game", async () => {
    expect(onlineRefusalText({ code: "draft-limit" })).toMatch(/treaties/u);
    const h = rules();
    const fetched = handlerFetch(h);
    const auth = createDevAuth(memoryStorage());
    void auth.signIn("ana");
    const client = createRemoteClient({
      apiUrl: "https://api.test",
      auth,
      fetch: fetched.fetch,
      makeSocket: fakeSockets().factory,
      retry: { attempts: 1, baseMs: 1, maxMs: 1 },
      sleep: () => Promise.resolve(),
      visible: () => true
    });
    const seen: unknown[] = [];
    client.subscribe((event) => {
      seen.push(event);
    });
    client.send({ ...create(), gameId: gid("nope"), kind: "game" });
    await until(() => seen.length === 1);
    expect(fetched.calls.count("CreateDraft")).toBe(0);
    expect(funds).toBeDefined();
    client.dispose();
  });
});

describe("the retries of the treaty commands", () => {
  it("treats the gateway's own 429 (no code of ours) as busy and sends again, instead of bad-response", async () => {
    const h = rules();
    const { gameId } = await started(h);
    const real = handlerFetch(h).fetch;
    let throttled = 0;
    const fetch: typeof globalThis.fetch = (input, init) => {
      const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (target.endsWith("/CreateDraft") && throttled < 2) {
        throttled += 1;
        return Promise.resolve(new Response(JSON.stringify({ message: "Too Many Requests" }), { status: 429 }));
      }
      return real(input, init);
    };
    const ana = player(h, "ana", { fetch });
    await ana.client.online.open(gid(gameId));
    ana.client.send({ ...create(), gameId: gid(gameId), kind: "game" });
    await until(() => ana.views().at(-1)?.state.diplomacy?.drafts.length === 1);
    expect(throttled).toBe(2);
    expect(refusals(ana)).toEqual([]);
    ana.client.dispose();
  });

  it("takes a retried abandoned mark whose first try removed the draft as done", async () => {
    const h = rules();
    const { gameId } = await started(h);
    const ana = player(h, "ana", { fetch: losing(handlerFetch(h).fetch, "MarkDraft") });
    await ana.client.online.open(gid(gameId));
    ana.client.send({ ...create(), gameId: gid(gameId), kind: "game" });
    await until(() => ana.views().at(-1)?.state.diplomacy?.drafts.length === 1);
    await h.call("bea", "MarkDraft", {
      draftId: "republic-1",
      factionId: north,
      gameId,
      mark: "abandoned",
      revision: 1,
      turnNumber: 1
    });
    ana.client.send({
      command: {
        draftId: "republic-1",
        factionId: republic,
        kind: "mark-treaty",
        mark: "abandoned",
        revision: 1,
        turnNumber: 1
      },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(async () => (await draftsOf(h, gameId)).length === 0);
    await tick(60);
    expect(refusals(ana)).toEqual([]);
    ana.client.dispose();
  });
});
