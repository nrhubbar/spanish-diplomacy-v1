import { describe, expect, it } from "vitest";
import { handle } from "../../../server/http/handlers";
import { createApp } from "../../../server/app";
import { local } from "../../../server/platform/local";
import { scenarioVersion } from "../fixtures";
import { airWorld } from "../../diplomacy/fixture";
import { handleMessage } from "../../../server/socket/handlers";
import { notifyGameChanged } from "../../../server/socket/notify";
import { north, plain, republic, rig, south, turnOf, type Rig } from "../http/treatyKit";
import { people } from "../http/harness";

const watchAll = async (r: Rig): Promise<void> => {
  for (const who of ["ana", "bea", "cara"] as const)
    await handleMessage(
      r.socket.deps,
      { connectionId: `c-${who}`, playerId: people[who] },
      JSON.stringify({ gameId: r.gameId, type: "watch" })
    );
};
const frames = (r: Rig, who: string): unknown[] =>
  (r.socket.frames.get(`c-${who}`) ?? [])
    .map((frame) => JSON.parse(frame) as unknown)
    .filter((frame) => (frame as { type: string }).type === "game-changed");

describe("the treaty push, on the wire", () => {
  it("sends a frame of four fields to the parties only, so the third seat counts no frames at all", async () => {
    const r = await rig({ three: true });
    await watchAll(r);
    await r.send("ana", "CreateDraft", turnOf(r.gameId, republic, { body: plain([republic, north]) }));
    await r.send("bea", "MarkDraft", turnOf(r.gameId, north, { draftId: "republic-1", mark: "signed", revision: 1 }));
    await r.send(
      "ana",
      "AmendDraft",
      turnOf(r.gameId, republic, {
        body: plain([republic, north], undefined, { lifetime: 4 }),
        draftId: "republic-1",
        revision: 1
      })
    );
    await r.send("ana", "AbandonDraft", turnOf(r.gameId, republic, { draftId: "republic-1" }));
    expect(frames(r, "ana")).toHaveLength(3);
    expect(frames(r, "bea")).toHaveLength(4);
    expect(frames(r, "cara")).toEqual([]);
    for (const frame of frames(r, "bea"))
      expect(Object.keys(frame as object).sort()).toEqual(["gameId", "kind", "turnNumber", "type", "version"]);
    expect((frames(r, "bea") as { kind: string }[]).map((frame) => frame.kind)).toEqual([
      "treaty",
      "treaty",
      "treaty",
      "treaty"
    ]);
  });

  it("tells no one named in `to` by accident: a change that names nobody reaches nobody", async () => {
    const r = await rig({ three: true });
    await watchAll(r);
    await notifyGameChanged(r.socket.deps, {
      gameId: r.gameId as never,
      kind: "treaty",
      to: [],
      turnNumber: 1,
      version: 5
    });
    await notifyGameChanged(r.socket.deps, { gameId: r.gameId as never, kind: "trust", turnNumber: 1, version: 6 });
    expect(frames(r, "cara")).toEqual([
      { gameId: r.gameId, kind: "trust", turnNumber: 1, type: "game-changed", version: 6 }
    ]);
    expect(people.cara).toBeDefined();
    expect(south).toBeDefined();
  });

  /** Everyone ends the turn without the turn service, then the turn service resolves it with its push wired. */
  async function resolved(r: Rig): Promise<void> {
    const base = local({ clock: () => r.clock.now, log: () => undefined, store: r.store });
    const app = createApp({
      ...base,
      scenarios: () => ({ scenario: airWorld(), version: scenarioVersion }),
      settings: { socketPush: true, stage: "test" },
      sockets: { post: r.socket.deps.post }
    });
    for (const [who, faction] of [
      ["ana", republic],
      ["bea", north],
      ["cara", south]
    ] as const) {
      await handle(
        "StopSeat",
        { ...r.deps, startJob: () => Promise.resolve() },
        { playerId: people[who] },
        { factionId: faction, gameId: r.gameId, revision: 0, turnNumber: 1 }
      );
    }
    r.socket.frames.clear();
    expect((await app.work({ gameId: r.gameId, kind: "resolve", turnNumber: 1 })).outcome).toBe("resolved");
  }
  const kinds = (r: Rig, who: string): string[] => (frames(r, who) as { kind: string }[]).map((frame) => frame.kind);

  it("sends only `turn-resolved` when the public ledger did not move, and a secret treaty signed in the dark changes nothing for the third seat", async () => {
    const r = await rig({ three: true });
    await watchAll(r);
    await r.send(
      "ana",
      "CreateDraft",
      turnOf(r.gameId, republic, {
        body: plain([republic, north], [{ members: [republic, north], secret: true, type: "non-aggression" } as never])
      })
    );
    await r.send(
      "ana",
      "MarkDraft",
      turnOf(r.gameId, republic, { draftId: "republic-1", mark: "signed", revision: 1 })
    );
    await r.send("bea", "MarkDraft", turnOf(r.gameId, north, { draftId: "republic-1", mark: "signed", revision: 1 }));
    await resolved(r);
    for (const who of ["ana", "bea", "cara"]) expect(kinds(r, who)).toEqual(["turn-resolved"]);
    expect((await r.send("ana", "GetTurn", { gameId: r.gameId, turnNumber: 2 })).body).toMatchObject({
      turn: { board: { diplomacy: { treaties: [expect.anything()] } } }
    });
  });

  it("sends `turn-resolved` and then `trust` to everyone when the public ledger moved (an ultimatum is public at results)", async () => {
    const r = await rig({ three: true });
    await watchAll(r);
    const march = { factionId: republic, from: "madrid", kind: "move", to: "castilla-y-leon", unitId: "rep-wad-ras-1" };
    const made = await r.send(
      "ana",
      "CreateDraft",
      turnOf(r.gameId, republic, {
        body: plain(
          [republic, north],
          [{ from: north, territoryIds: ["castilla-y-leon"], to: republic, type: "passage" } as never],
          { ultimatum: { orders: [march], threat: "castilla-y-leon" } } as never
        )
      })
    );
    expect(made.status).toBe(200);
    await resolved(r);
    for (const who of ["ana", "bea", "cara"]) expect(kinds(r, who)).toEqual(["turn-resolved", "trust"]);
  });
});
