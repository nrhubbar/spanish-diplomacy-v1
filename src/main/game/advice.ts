import { adviseComputer, forAsker, type AskerAdvice } from "../ai/diplomacy/advice";
import { checkDraftBody } from "../engine/diplomacy/drafts";
import type { DiplomacyRefusal, DraftBody, FactionId, Scenario, UnitId } from "../engine/types";
import type { GameRecord } from "./types";

export type { AskerAdvice };

export type Advice =
  | { readonly advice: readonly AskerAdvice[]; readonly ok: true }
  | {
      readonly ok: false;
      readonly refusal: DiplomacyRefusal | { readonly code: "not-your-seat" | "turn-ended" | "unavailable" };
    };

/**
 * The host's answer to "what would each computer say to this draft?", asked by a person. The draft is
 * judged first as that person's own draft would be (the engine's `checkDraftBody`: the asker is a
 * party, the limits on clauses, parties, lifetime and bytes hold), and only a person with a seat
 * of this game whose turn has not ended may ask; anything else is refused with a plain code and no
 * information. For each computer party it returns that computer's band, its reasons that rest on
 * public facts and what would change it, worked out from ITS OWN view (`forAsker`): no number, and
 * nothing that rests on what only it knows.
 */
export function adviseOnDraft(scenario: Scenario, record: GameRecord, asker: FactionId, body: DraftBody): Advice {
  if (scenario.ai.diplomacy === undefined || scenario.diplomacy === undefined) return { advice: [], ok: true };
  const seats = record.seats as Readonly<Partial<Record<FactionId, GameRecord["seats"][FactionId]>>>;
  if (seats[asker]?.kind !== "human") return { ok: false, refusal: { code: "not-your-seat" } };
  const saved = record.orders[asker];
  if (record.status !== "planning" || saved === undefined || saved.ended)
    return { ok: false, refusal: { code: "turn-ended" } };
  const committed = new Set(
    Object.entries(record.orders)
      .filter(([id, orders]) => orders !== undefined && orders.ended && seats[id as FactionId]?.kind === "human")
      .map(([id]) => id as FactionId)
  );
  const ordered = new Set<UnitId>(saved.orders.flatMap((order) => ("unitId" in order ? [order.unitId] : [])));
  const refusal = checkDraftBody(scenario, record.state, asker, body, ordered, committed);
  if (refusal !== undefined) return { ok: false, refusal };
  return {
    advice: body.parties
      .filter((party) => party !== asker && seats[party]?.kind === "computer")
      .map((party) => forAsker(scenario, adviseComputer(scenario, record.state, party, body, asker))),
    ok: true
  };
}
