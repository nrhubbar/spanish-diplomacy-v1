import type { RandomSource } from "../../engine/random";
import type { AiMotives, ChatBand, VoicesRules } from "../../engine/types";
import type { Plan } from "./plan";

/**
 * Tell, hedge, lie or refuse, by the persona's candour and deception and by trust. The draws are
 * fixed: three numbers from the stream, always, so the answer to one question never moves the
 * stream's position for the next.
 *
 *   frankness f = clamp(candour + (trust in the asker - 50) / 200, 0, 1)
 *   belief    b = the asker's trust in the computer / 100 (public in the ledger: a lie is likelier to be believed)
 *   craft     d = deception * (0.5 + 0.5 b) if lies are on (`choice.lies`, off in the shipped data) and deception >= lieFrom, else 0
 *   With lies off the shares are those of "otherwise" below whatever the computer has to hide, so hedging says nothing of a planned attack.
 *   draw 1: a hostile asker is refused outright with probability (1 - f) * refuseShare
 *   draw 2 places the answer on one line, tell first, then hedge, then lie, in these shares:
 *       truth worth hiding (a planned attack, a promise to be broken): f : (1 - f)(1 - d) : (1 - f) d
 *       otherwise: 1 - (1 - f)/2 - (1 - f) d bluffShare : (1 - f)/2 : (1 - f) d bluffShare  (a bluff is rare)
 *     so a low draw is always the truth, and a persona that cannot lie (d = 0) has no share of lies.
 *   draw 3 picks the variant of the stock line.
 * A lie is possible only when the plan holds a falsehood, which it does for questions about an
 * intention alone.
 */

export type Choice = "hedge" | "lie" | "refuse" | "tell";

export interface Chosen {
  readonly choice: Choice;
  /** The draw that picks the variant, 0 to 1. */
  readonly variant: number;
}

const clamp = (value: number): number => Math.max(0, Math.min(1, value));

export function choose(rules: VoicesRules, motives: AiMotives, plan: Plan, band: ChatBand, trustInAsker: number, askerTrustInMe: number, random: RandomSource): Chosen {
  const first = random();
  const second = random();
  const variant = random();
  const { candour, deception } = motives.temperament;
  const frank = clamp(candour + (trustInAsker - 50) / 200);
  const craft = rules.choice.lies && deception >= rules.choice.lieFrom && plan.falsehood !== undefined ? deception * (0.5 + 0.5 * (askerTrustInMe / 100)) : 0;
  if (band === "hostile" && first < (1 - frank) * rules.choice.refuseShare) return { choice: "refuse", variant };
  // Tell, hedge and lie lie along one line in that order, so a low draw is always the truth.
  // With lies off, whether it has something to hide changes nothing: a firm answer is true, and how often it hedges must not say whether an attack is planned.
  const weights = plan.hide && rules.choice.lies ? [frank, (1 - frank) * (1 - craft), (1 - frank) * craft] : [1 - (1 - frank) * 0.5 - (1 - frank) * craft * rules.choice.bluffShare, (1 - frank) * 0.5, (1 - frank) * craft * rules.choice.bluffShare];
  const at = second * weights.reduce((total, weight) => total + weight, 0);
  const [tells = 0, hedges = 0] = weights;
  return { choice: at < tells ? "tell" : at < tells + hedges ? "hedge" : "lie", variant };
}
