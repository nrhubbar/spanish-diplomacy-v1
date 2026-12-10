import { standingRoleAt } from "../../engine/d20/roles";
import type { FactionId, GameState, Scenario, TerritoryId } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/card";
import { factionName, listNames } from "../words/names";

/**
 * Who attacks and who defends a contested place's standing battle, read from
 * the engine's stored roles (`standingRoleAt`), for the place card's banner and badges, the map's
 * marker and the report. The roles stay the same each turn until one side leaves.
 */

export type StandingRoleKind = "attacker" | "defender";

/** A contested place's sides: the attackers (the first is the one whose move began it) and the defender. */
export interface StandingSides {
  readonly attackers: readonly FactionId[];
  readonly defender: FactionId;
}

/** The sides of a place's standing battle; undefined unless the place is contested with roles. */
export function standingSides(
  scenario: Scenario,
  state: GameState,
  territoryId: TerritoryId
): StandingSides | undefined {
  if (state.control[territoryId]?.kind !== "contested") return undefined;
  const role = standingRoleAt(scenario, state, territoryId);
  if (role === undefined) return undefined;
  return { attackers: [role.attacker, ...(role.extraAttackers ?? [])], defender: role.defender };
}

/** A side's role there, if it has one. */
export function roleOf(sides: StandingSides | undefined, factionId: FactionId): StandingRoleKind | undefined {
  if (sides === undefined) return undefined;
  if (sides.defender === factionId) return "defender";
  return sides.attackers.includes(factionId) ? "attacker" : undefined;
}

/** A role's word: "Attacker", "Defender". */
export function roleWord(kind: StandingRoleKind): string {
  return t(kind === "attacker" ? "card.roleAttacker" : "card.roleDefender");
}

/** The banner of a contested place's card: "Serbian Rising attacks, Ottoman Empire defends.", and that it stays so. */
export function standingBanner(
  scenario: Scenario,
  sides: StandingSides
): { readonly note: string; readonly text: string } {
  return {
    note: t("card.standingSame"),
    text: t("card.standingBanner", {
      attackers: listNames(sides.attackers.map((id) => factionName(scenario, id))),
      count: sides.attackers.length,
      defender: factionName(scenario, sides.defender)
    })
  };
}
