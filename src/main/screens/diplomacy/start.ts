import type { Clause, Crisis, FactionId, Scenario, TreatyDraft } from "../../engine/types";
import { emptyBuild, startBuild } from "./builderStore";
import { sectionOf } from "./clauseKit";
import { openBuilder } from "./nav";

/** Opens the builder on a new treaty with these sides. */
export function startTreaty(others: readonly FactionId[]): void {
  startBuild(emptyBuild(others));
  openBuilder();
}

/** Opens the builder on a demand with a threat to one side. */
export function startDemand(target: FactionId): void {
  startBuild(emptyBuild([target], true));
  openBuilder();
}

/** Opens the builder on a waiting draft, to change its terms. */
export function startAmend(draft: TreatyDraft, viewer: FactionId): void {
  const asks = draft.clauses.filter((clause) => sectionOf(clause, viewer) === "ask");
  const offers = draft.clauses.filter((clause) => sectionOf(clause, viewer) === "offer");
  const demand = draft.ultimatum !== undefined;
  startBuild({
    ...emptyBuild(draft.parties.filter((id) => id !== viewer), demand),
    amend: { id: draft.id, revision: draft.revision },
    asks: demand ? draft.clauses : asks,
    kept: draft.ultimatum?.orders ?? [],
    lifetime: draft.lifetime,
    offers: demand ? [] : offers,
    secret: draft.clauses.length > 0 && draft.clauses.every((clause) => clause.secret === true),
    ...(draft.ultimatum?.threat === undefined ? {} : { threat: draft.ultimatum.threat })
  });
  openBuilder();
}

/**
 * Opens the builder on Military Access for a crisis: the holder offers it to the other side, and
 * the other side asks the holder for it. A scenario that lets no treaty carry Military Access opens
 * a plain treaty with the other side.
 */
export function startAccess(scenario: Scenario, viewer: FactionId, crisis: Crisis): void {
  const counterpart = viewer === crisis.holder ? crisis.other : crisis.holder;
  const clause: Clause = { from: crisis.holder, territoryIds: [crisis.territoryId], to: crisis.other, type: "passage" };
  const base = emptyBuild([counterpart]);
  if (scenario.diplomacy?.clauses.includes("passage") !== true) startBuild(base);
  else startBuild(viewer === crisis.holder ? { ...base, offers: [clause] } : { ...base, asks: [clause] });
  openBuilder();
}
