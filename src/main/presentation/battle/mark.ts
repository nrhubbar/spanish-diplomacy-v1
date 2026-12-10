import type { FactionId, GameState, Scenario } from "../../engine/types";
import { type BattleGroup, decisiveBattle } from "./battles";
import { resultKeyOf } from "./grades";
import type { OutcomeKey } from "../report/outcomeKeys";

/**
 * What a battle came to, in one word for the report's row. A place taken,
 * held (or, for its attackers, a push thrown back), still fought over, its attackers destroyed,
 * or left empty; a meeting on a road won, or with no winner (both sides turn back, as when
 * neither side's grade takes all ground nor leaves the other unhurt).
 */
export type BattleMark =
  "destroyed" | "held" | "left-empty" | "no-winner" | "road-won" | "still-fighting" | "taken" | "thrown-back";

/** The outcome art each mark is drawn with. */
export const markArt: Readonly<Record<BattleMark, OutcomeKey>> = {
  destroyed: "attacker-eliminated",
  held: "dug-in",
  "left-empty": "defender-exchange",
  "no-winner": "attacker-attrition",
  "road-won": "defender-demoralized",
  "still-fighting": "both-demoralized",
  taken: "defender-eliminated",
  "thrown-back": "attacker-demoralized"
};

/** The mark of a battle group, read by its decisive battle and the board it left. */
export function battleMark(
  scenario: Scenario,
  group: BattleGroup,
  finalState: Pick<GameState, "control">,
  viewer: FactionId | undefined
): BattleMark {
  const { battle } = decisiveBattle(group);
  const { site } = battle;
  if (site.kind === "meeting") return site.winner === undefined ? "no-winner" : "road-won";
  if (finalState.control[site.territoryId]?.kind === "contested") return "still-fighting";
  switch (site.occupation.kind) {
    case "taken":
      return "taken";
    case "left-empty":
      return "left-empty";
    case "held": {
      if (resultKeyOf(scenario, battle) === "attacker-eliminated") return "destroyed";
      const attacking = group.battles.some((entry) => entry.battle.attackerFactionId === viewer);
      return attacking ? "thrown-back" : "held";
    }
  }
}
