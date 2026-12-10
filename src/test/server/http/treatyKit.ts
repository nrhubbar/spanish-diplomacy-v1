import { airWorld, body as draftBody, funds, transfer } from "../../diplomacy/fixture";
import type { Clause, DraftBody, Scenario } from "../../../main/engine/types";
import type { GameId, GameRecord } from "../../../main/game/types";
import { handle } from "../../../server/http/handlers";
import { notifyGameChanged } from "../../../server/socket/notify";
import { socketHarness, type SocketHarness } from "../socket/support";
import type { GameChange } from "../../../server/socket/types";
import {
  bodyOf,
  harness,
  lobby,
  north,
  people,
  readyGuests,
  republic,
  south,
  type Harness,
  type Person
} from "./harness";

export { bodyOf, funds, north, republic, south, transfer };

/** The server's rig for treaty tests: the shipped-shape Spain with the diplomacy fixture rules, every push recorded. */
export interface Rig extends Harness {
  readonly gameId: string;
  readonly pushes: GameChange[];
  /** Every reply each person was sent through `send`, as text. */
  readonly replies: { readonly action: string; readonly person: Person; readonly text: string }[];
  /** The socket on the same store: frames sent, by connection. */
  readonly socket: SocketHarness;
  readonly send: (person: Person, action: string, body?: unknown) => ReturnType<Harness["call"]>;
}

export const turnOf = (gameId: string, factionId: string, extra: object = {}) => ({
  factionId,
  gameId,
  turnNumber: 1,
  ...extra
});

/** A game in play with ana (republic), bea (north), and cara (south) when `three`, otherwise the south is the computer's. */
export async function rig(options: { scenario?: Scenario; three?: boolean; timerMinutes?: number } = {}): Promise<Rig> {
  const h = harness({ scenario: options.scenario ?? airWorld() });
  const pushes: GameChange[] = [];
  const replies: Rig["replies"][number][] = [];
  const socket = socketHarness(h.store);
  const deps = {
    ...h.deps,
    changed: async (change: GameChange): Promise<void> => {
      pushes.push(change);
      await notifyGameChanged(socket.deps, change);
    }
  };
  const made = await lobby(h, options.timerMinutes ?? 0);
  await h.call("bea", "AssociateSeat", { factionId: north, gameId: made.gameId, inviteCode: made.inviteCode });
  if (options.three === true)
    await h.call("cara", "AssociateSeat", { factionId: south, gameId: made.gameId, inviteCode: made.inviteCode });
  await readyGuests(h, made.gameId, options.three === true ? ["bea", "cara"] : ["bea"]);
  const go = await h.call("ana", "StartGame", { gameId: made.gameId });
  if (go.status !== 200) throw new Error(JSON.stringify(go.body));
  pushes.length = 0;
  const send: Rig["send"] = async (person, action, body = {}) => {
    const reply = await handle(action, deps, { playerId: people[person] }, body);
    replies.push({ action, person, text: JSON.stringify(reply.body) });
    return reply;
  };
  return { ...h, gameId: made.gameId, pushes, replies, send, socket };
}

export const plain = (
  parties: readonly string[],
  clauses: readonly Clause[] = [{ members: [...parties], type: "non-aggression" } as unknown as Clause],
  extra: Partial<DraftBody> = {}
): DraftBody => draftBody(parties as never, clauses, 2, extra);

export const record = async (r: Rig): Promise<GameRecord> => {
  const stored = await r.store.loadGame(r.gameId as GameId, { now: r.clock.now, turns: "none" });
  if (stored === undefined) throw new Error("no game");
  return stored.record;
};
