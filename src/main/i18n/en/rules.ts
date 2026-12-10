import { addMessages } from "../index";

/**
 * The Rules page: six lines, said once, with the numbers from the scenario. Era-neutral: the
 * same lines serve every scenario.
 */
export const rules = addMessages({
  "rules.title": "Rules",
  "rules.odds": "Attack against defence gives the odds. One roll of the die decides.",
  "rules.together": "Units attacking one territory fight together.",
  "rules.digIn": "Digging in adds {perTurn} to the defence roll each turn, up to {max}. A unit that moves loses it.",
  "rules.fatigue":
    "Each attack tires a unit. At fatigue {tired} it rolls {penalty}, and at fatigue {broken} it is demoralized.",
  "rules.demoralized":
    "A demoralized unit fights at {strength} strength and cannot attack. One turn's rest restores it.",
  "rules.noOrder": "A unit with no order digs in."
} as const);
