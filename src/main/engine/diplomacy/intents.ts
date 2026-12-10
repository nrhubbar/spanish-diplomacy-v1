import type { DiplomacyRefusal, FactionId, GameState, Intent } from "../types";
import { diplomacyOf, withDiplomacy } from "./state";

/**
 * Ending an agreement, as a mark is given: queued during planning, private to its
 * giver, editable until the turn is committed, and carried out at the income step. `notice` ends
 * a pact (for the giver) or a treaty (for everyone) a turn after, for a small loss of trust.
 * `now` walks out of a pact at once, or takes back a passage the sender granted: each breaks a
 * promise. A sender reads only the agreements it is in: another's answers as none.
 */
export function setIntent(
  state: GameState,
  sender: FactionId,
  id: string,
  how: Intent["how"],
  undo: boolean
): { readonly ok: true; readonly state: GameState } | { readonly ok: false; readonly refusal: DiplomacyRefusal } {
  const diplomacy = diplomacyOf(state);
  const pact = diplomacy.pacts?.find((candidate) => candidate.id === id && candidate.members.includes(sender));
  const treaty = diplomacy.treaties.find((candidate) => candidate.id === id && candidate.parties.includes(sender));
  if (pact === undefined && treaty === undefined) return { ok: false, refusal: { code: "agreement-unknown" } };
  if (
    !undo &&
    pact === undefined &&
    how === "now" &&
    !treaty?.clauses.some((clause) => clause.type === "passage" && clause.from === sender)
  )
    return { ok: false, refusal: { code: "nothing-to-revoke" } };
  const others = (diplomacy.intents ?? []).filter((intent) => !(intent.by === sender && intent.id === id));
  const intents = undo ? others : [...others, { by: sender, how, id }];
  return { ok: true, state: withDiplomacy(state, { ...diplomacy, intents }) };
}
