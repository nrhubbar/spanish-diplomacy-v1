import { casesAtIncome } from "../diplomacy/consent";
import { landItems } from "../diplomacy/items";
import { keepHandedGround, revealTreaties } from "../diplomacy/reveal";
import { incomeWithPacts } from "../diplomacy/settle";
import { planUltimatums, settleUltimatums } from "../diplomacy/ultimatum";
import type { TurnModule } from "../modules";

/**
 * The treaties' part of the turn (`engine/diplomacy/`). It runs last in each step, after
 * Manifesting: it reads what the other modules paid and settled.
 */
export function treatyModule(): TurnModule {
  return {
    id: "treaties",
    steps: {
      control: keepHandedGround,
      income: (draft) => casesAtIncome(incomeWithPacts(draft)),
      reveal: (draft) =>
        settleUltimatums(planUltimatums(draft.input.scenario, draft.input.start, draft.input.submissions))(
          revealTreaties(draft)
        ),
      training: landItems
    }
  };
}
