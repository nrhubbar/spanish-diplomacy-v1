import type { FactionId, GameState, Scenario } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/battle";
import { attackLeft, type BattleGroup, claimants, sideFactions } from "./battles";
import { placeName, roadName, sentenceCase } from "./text";
import { factionName, listNames } from "../words/names";

/**
 * The rule behind a battle card that is more than one attacker against one defender (section
 * 1.6), told with the battle's own numbers. Plain two-sided assaults need no note.
 */
export interface RuleNote {
  readonly steps: readonly string[];
  readonly title: string;
}

export function ruleNote(scenario: Scenario, finalState: GameState, group: BattleGroup): RuleNote | undefined {
  const battles = group.battles.map((entry) => entry.battle);
  const first = battles[0];
  if (first === undefined) return undefined;
  const name = (id: FactionId): string => factionName(scenario, id);
  const names = (ids: readonly FactionId[]): string => listNames(ids.map(name));
  const site = first.site;
  switch (group.kind) {
    case "meeting": {
      if (site.kind !== "meeting") return undefined;
      const attacker = name(first.attackerFactionId);
      return {
        steps: [
          t("battle.meetingSetOut", {
            attacker,
            defender: names(sideFactions(first.defender)),
            road: roadName(scenario, site.between)
          }),
          t("battle.meetingFight", { attack: first.attacker.value, attacker, defence: first.defender.value }),
          site.winner === undefined ? t("battle.meetingNone") : t("battle.meetingWon", { side: name(site.winner) })
        ],
        title: t("battle.meetingTitle")
      };
    }
    case "standing":
      return {
        steps: [
          t("battle.standingSides", {
            place: placeName(scenario, first),
            sides: names([first.attackerFactionId, ...sideFactions(first.defender)])
          }),
          t("battle.standingFight", {
            attack: first.attacker.value,
            attacker: name(first.attackerFactionId),
            defence: first.defender.value
          }),
          t("battle.standingRule")
        ],
        title: t("battle.standingTitle")
      };
    case "entry":
      return {
        steps: [
          t("battle.entrySides", {
            place: placeName(scenario, first),
            sides: names([...sideFactions(first.defender), ...battles.map((battle) => battle.attackerFactionId)])
          }),
          t("battle.entryDefender", { defence: first.defender.value, defender: names(sideFactions(first.defender)) }),
          occupationStep(scenario, finalState, group)
        ],
        title: t("battle.entryTitle")
      };
    case "assault":
      if (battles.length < 2) return undefined;
      return {
        steps: [
          t("battle.assaultSides", {
            attackers: sentenceCase(names(battles.map((battle) => battle.attackerFactionId))),
            place: placeName(scenario, first)
          }),
          t("battle.assaultResults"),
          occupationStep(scenario, finalState, group)
        ],
        title: t("battle.assaultTitle")
      };
  }
}

/** The claim step with the real numbers: who claimed the territory and who moved in. */
function occupationStep(scenario: Scenario, finalState: GameState, group: BattleGroup): string {
  const winners = claimants(group);
  const first = group.battles[0]?.battle;
  const place = first === undefined ? "" : placeName(scenario, first);
  const [only] = winners;
  if (only === undefined) return t("battle.claimNone", { place });
  if (winners.length === 1) return t("battle.claimOne", { place, side: factionName(scenario, only.attackerFactionId) });
  const left = listNames(
    winners.map((battle) =>
      t("battle.claimLeft", {
        attack: attackLeft(scenario, finalState, battle),
        side: factionName(scenario, battle.attackerFactionId)
      })
    )
  );
  const site = first?.site;
  const decided =
    site !== undefined && site.kind !== "meeting" && site.occupation.kind === "taken"
      ? t("battle.claimMovedIn", { side: factionName(scenario, site.occupation.factionId) })
      : t("battle.claimTie", { place });
  return `${t("battle.claimSeveral", { left })} ${decided}`;
}
