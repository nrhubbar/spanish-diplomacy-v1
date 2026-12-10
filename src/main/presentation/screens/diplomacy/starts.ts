import type { Clause, Crisis, FactionId, Scenario, TreatyDraft } from "../../../engine/types";
import { type Build, emptyBuild } from "./build";
import { sectionOf } from "./clauseKit";

/** A new treaty with these sides. */
export const treatyBuild = (others: readonly FactionId[]): Build => emptyBuild(others);

/** A demand with a threat to one side. */
export const demandBuild = (target: FactionId): Build => emptyBuild([target], true);

/** A waiting draft, to change its terms. */
export function amendBuild(draft: TreatyDraft, viewer: FactionId): Build {
  const demand = draft.ultimatum !== undefined;
  return {
    ...emptyBuild(
      draft.parties.filter((id) => id !== viewer),
      demand
    ),
    amend: { id: draft.id, revision: draft.revision },
    asks: demand ? draft.clauses : draft.clauses.filter((clause) => sectionOf(clause, viewer) === "ask"),
    kept: draft.ultimatum?.orders ?? [],
    lifetime: draft.lifetime,
    offers: demand ? [] : draft.clauses.filter((clause) => sectionOf(clause, viewer) === "offer"),
    secret: draft.clauses.length > 0 && draft.clauses.every((clause) => clause.secret === true),
    ...(draft.ultimatum?.threat === undefined ? {} : { threat: draft.ultimatum.threat })
  };
}

/**
 * Military Access for a crisis: the holder offers it to the other side, and the other side asks the
 * holder for it. A scenario that lets no treaty carry Military Access gives a plain treaty with the
 * other side.
 */
export function accessBuild(scenario: Scenario, viewer: FactionId, crisis: Crisis): Build {
  const counterpart = viewer === crisis.holder ? crisis.other : crisis.holder;
  const clause: Clause = { from: crisis.holder, territoryIds: [crisis.territoryId], to: crisis.other, type: "passage" };
  const base = emptyBuild([counterpart]);
  if (scenario.diplomacy?.clauses.includes("passage") !== true) return base;
  return viewer === crisis.holder ? { ...base, offers: [clause] } : { ...base, asks: [clause] };
}
