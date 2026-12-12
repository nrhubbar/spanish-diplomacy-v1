import { caseGround, caseOf, caseTurns } from "../../../engine/diplomacy/consent";
import { requireFaction } from "../../../engine/lookup";
import type { FactionId, GameState, Scenario } from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/diplomacyScreen";
import { amountText } from "../../economy/amounts";

/**
 * The case for war on a side's card (the consent rule): where the viewer stands against the side,
 * what it can do about it, and whether the side is making a case against the viewer. Absent: the
 * scenario has no consent rule, or the card is the viewer's own.
 */
export interface WarCaseLine {
  /** The one action open (begin a case, drop one, or take back the request queued this turn): its label and the request it sends. */
  readonly action?: { readonly label: string; readonly request: WarCaseRequest };
  /** What the other side is doing against the viewer, if anything. */
  readonly theirs?: string;
  readonly text: string;
}

/** The war-case command's own fields. */
export interface WarCaseRequest {
  readonly against: FactionId;
  readonly drop?: true;
  readonly kind: "war-case";
  readonly undo?: true;
}

const request = (against: FactionId, drop: boolean, undo = false): WarCaseRequest => ({
  against,
  kind: "war-case",
  ...(drop ? { drop: true as const } : {}),
  ...(undo ? { undo: true as const } : {})
});

export function warCaseLine(
  scenario: Scenario,
  state: GameState,
  viewer: FactionId | undefined,
  id: FactionId
): WarCaseLine | undefined {
  const rules = scenario.diplomacy?.consent;
  if (rules === undefined || viewer === undefined || viewer === id) return undefined;
  const side = requireFaction(scenario, id).name;
  const diplomacy = state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
  const cost = amountText(scenario, rules.cost);
  const turns = caseTurns(scenario, viewer);
  const theirs = theirCase(scenario, state, viewer, id);
  const withTheirs = (line: WarCaseLine): WarCaseLine => (theirs === undefined ? line : { ...line, theirs });
  const queued = (diplomacy.caseRequests ?? []).find((entry) => entry.by === viewer && entry.against === id);
  if (queued !== undefined)
    return withTheirs({
      action: { label: t("diplomacyScreen.takeBack"), request: request(id, queued.drop === true, true) },
      text: t(queued.drop === true ? "diplomacyScreen.case.queuedDrop" : "diplomacyScreen.case.queuedBegin", { side })
    });
  const ground = caseGround(scenario, state, viewer, id);
  const entry = caseOf(diplomacy, viewer, id);
  switch (ground) {
    case "free":
    case "war":
      return withTheirs({ text: t("diplomacyScreen.case.war", { side }) });
    case "fought":
    case "ally":
      return withTheirs({ text: t("diplomacyScreen.case.provoked", { side }) });
    case "made":
      return withTheirs({ action: dropAction(id), text: t("diplomacyScreen.case.made", { side }) });
    case "none":
      return entry === undefined
        ? withTheirs({
            action: { label: t("diplomacyScreen.case.begin"), request: request(id, false) },
            text: t("diplomacyScreen.case.none", { cost, side, turns })
          })
        : withTheirs({
            action: dropAction(id),
            text: t("diplomacyScreen.case.making", { cost, made: entry.made, side, turns })
          });
  }
}

const dropAction = (id: FactionId): NonNullable<WarCaseLine["action"]> => ({
  label: t("diplomacyScreen.case.drop"),
  request: request(id, true)
});

/** The case the other side makes against the viewer, in words, when it is being made or is made. */
function theirCase(scenario: Scenario, state: GameState, viewer: FactionId, id: FactionId): string | undefined {
  const entry = caseOf(state.diplomacy ?? { drafts: [], next: {}, treaties: [] }, id, viewer);
  if (entry === undefined) return undefined;
  const side = requireFaction(scenario, id).name;
  const turns = caseTurns(scenario, id);
  return entry.made >= turns
    ? t("diplomacyScreen.case.theirsMade", { side })
    : t("diplomacyScreen.case.theirsMaking", { made: entry.made, side, turns });
}
