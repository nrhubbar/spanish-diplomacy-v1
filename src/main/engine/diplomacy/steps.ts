import type { TurnStep } from "../modules";
import type { Phase } from "../phases/draft";
import { landItems } from "./items";
import { incomeWithPacts } from "./settle";
import { keepHandedGround, revealTreaties } from "./reveal";
import { planUltimatums, settleUltimatums } from "./ultimatum";

/** Treaties' part of the turn, run after the engine's and the modules' parts of the same step. */
export const treatySteps: Partial<Readonly<Record<TurnStep, Phase>>> = {
  control: keepHandedGround,
  income: incomeWithPacts,
  training: landItems,
  reveal: (draft) => settleUltimatums(planUltimatums(draft.input.scenario, draft.input.start, draft.input.submissions))(revealTreaties(draft))
};
