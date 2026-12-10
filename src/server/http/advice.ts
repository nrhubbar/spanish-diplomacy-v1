import type { Reason } from "../../main/engine/types";
import { adviseOnDraft } from "../../main/game/advice";
import type { ParsedRequest } from "../../main/game/api";
import { parseCommand } from "../../main/game/commandSchema";
import { notPlaying } from "../../main/game/online";
import { findGame } from "./load";
import { isReply, ok, refuse } from "./reply";
import type { Caller, Deps, Reply } from "./types";

/**
 * `AdviseTreaty`: "what would each computer say to this draft?", asked by a seat's holder (`project/specs/ai-diplomacy.md`). Read-only:
 * nothing is saved and nothing is pushed. The seat is named in the body but must be one the verified token holds, and the draft is judged
 * first as that seat's own draft would be (the same limits and parse as `CreateDraft`). The answer is the host's `adviseOnDraft`, over the
 * computers' own views, rebuilt here field by field: for each computer party its verdict, its reasons (for or against, with the public
 * fact each rests on; what only it knows is left out by the engine) and what would change it. Nothing of any other seat, and no number.
 * Throttled at the gateway like a draft (the route has its own limit); it writes no counter, so it cannot grow the game's record.
 */

const reasonShape = (reason: Reason): Reason => ({
  amount: reason.amount < 0 ? -1 : 1,
  code: reason.code,
  ...(reason.clause === undefined ? {} : { clause: reason.clause }),
  ...(reason.kind === undefined ? {} : { kind: reason.kind }),
  ...(reason.place === undefined ? {} : { place: reason.place }),
  ...(reason.side === undefined ? {} : { side: reason.side })
});

export async function adviseTreaty(deps: Deps, caller: Caller, body: ParsedRequest<"AdviseTreaty">): Promise<Reply> {
  const parsed = parseCommand({
    body: body.body,
    factionId: body.factionId,
    kind: "draft-treaty",
    turnNumber: body.turnNumber
  });
  if (!parsed.ok || parsed.command.kind !== "draft-treaty") return refuse("malformed");
  const found = await findGame(deps, caller, body, "play");
  if (isReply(found)) return found;
  const { record } = found;
  const { factionId } = body;
  const stopped = notPlaying(record);
  if (stopped !== undefined) return refuse(stopped.code);
  if (!found.seats.includes(factionId)) return refuse("not-your-seat");
  if (body.turnNumber !== record.state.turnNumber) return refuse("wrong-turn");
  const advice = adviseOnDraft(found.scenario, record, factionId, parsed.command.body);
  if (!advice.ok)
    return advice.refusal.code === "not-your-seat" || advice.refusal.code === "turn-ended"
      ? refuse(advice.refusal.code)
      : refuse("bad-treaty", advice.refusal);
  return ok({
    advice: advice.advice.map((one) => ({
      faction: one.faction,
      reasons: one.reasons.map(reasonShape),
      suggestions: one.suggestions.map(({ body: suggested, code, edit }) => ({ body: suggested, code, edit })),
      verdict: one.verdict
    })),
    version: record.version
  });
}
