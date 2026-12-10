import type { AirMissionKind, GameState, TerritoryId, UnitId } from "../../engine/types";
import { type Cursor, type Draft, proposalMission, type Subject } from "./plan";

/**
 * Reading the cursor the way today's screens ask. Where the player is in giving an
 * order, the selected territory and aircraft, and the opened district are all derived from it.
 */

/**
 * Where the player is in giving an order: choosing the target of a Move or Withdraw, or a
 * mission's target (then a raid's sub-territory, `territoryId`). Derived from the cursor's proposal.
 */
export type OrderStage =
  | { readonly orderKind: "move" | "withdraw"; readonly step: "choose-destination" }
  | { readonly mission: AirMissionKind; readonly step: "choose-target"; readonly territoryId?: TerritoryId };

/** The step the cursor's proposal is at, if one is open and waiting for its target. */
export function stageOf(draft: Draft): OrderStage | undefined {
  const proposal = draft.cursor.proposal;
  if (proposal === undefined) return undefined;
  const mission = proposalMission(proposal);
  if (mission !== undefined) {
    const chosen = proposal.target?.kind === "territory" ? { territoryId: proposal.target.territoryId } : {};
    return { mission, step: "choose-target", ...chosen };
  }
  return (proposal.action === "move" || proposal.action === "withdraw") && proposal.target === undefined
    ? { orderKind: proposal.action, step: "choose-destination" }
    : undefined;
}

/** The aircraft the cursor has open, if any: its own card's, or the one a mission from its place's card flies. */
export function selectedAircraftOf(draft: Draft): UnitId | undefined {
  const { proposal, subject } = draft.cursor;
  if (subject?.kind === "unit") return subject.unitId;
  if (proposal === undefined || proposalMission(proposal) === undefined) return undefined;
  return proposal.unitIds[0];
}

/** The territory the cursor is on: its place, or where its unit stands. */
export function selectedTerritoryOf({
  draft,
  game
}: {
  readonly draft: Draft;
  readonly game: { readonly state: Pick<GameState, "units"> };
}): TerritoryId | undefined {
  const { subject } = draft.cursor;
  if (subject === undefined) return undefined;
  return subject.kind === "place" ? subject.territoryId : game.state.units[subject.unitId]?.territoryId;
}

/** A cursor on a place (none: on nothing), its units ticked when `chosenUnitIds` is given. */
export function placeCursor(territoryId: TerritoryId | undefined, chosenUnitIds?: readonly UnitId[]): Cursor {
  return {
    ...(territoryId === undefined ? {} : { subject: { kind: "place", territoryId } }),
    ...(chosenUnitIds === undefined ? {} : { chosenUnitIds })
  };
}

/** The cursor with no proposal open. */
export function withoutProposal(cursor: Cursor): Cursor {
  return cursor.proposal === undefined ? cursor : omit(cursor, "proposal");
}

/** A copy of an object without some of its optional fields. */
export function omit<T extends object, K extends keyof T>(object: T, ...keys: readonly K[]): Omit<T, K> {
  const copy: Partial<T> = { ...object };
  for (const key of keys) Reflect.deleteProperty(copy, key);
  return copy as Omit<T, K>;
}

/** A cursor on a subject, or on nothing. */
export function cursorOn(subject: Subject | undefined): Cursor {
  return subject === undefined ? {} : { subject };
}
