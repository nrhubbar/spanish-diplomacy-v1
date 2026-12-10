import type { JSX } from "react";
import { requireFaction } from "../../engine/lookup";
import type { BattleOutcome, Scenario } from "../../engine/types";
import { affectedFaction } from "../../presentation/battle/battles";
import { medallionMarkup } from "../../assets/outcomes/outcomeArt";
import { battleTitle, resultKeyOf } from "../../presentation/battle/grades";
import { factionName } from "../../presentation/words/names";
import { BattleEffects } from "./BattleEffects";
import { BattleRoll } from "./BattleRoll";
import { BattleSides } from "./BattleSides";
import "../../i18n/en/battle";
import { useT } from "../../i18n/useT";

interface BattleEngagementProps {
  readonly battle: BattleOutcome;
  /** True on cards with several attacks, where each attack is headed by its result. */
  readonly labelled: boolean;
  readonly scenario: Scenario;
}

/** One attack and its die: the sides, the roll, and what the result did. */
export function BattleEngagement({ battle, labelled, scenario }: BattleEngagementProps): JSX.Element {
  const t = useT();
  const ring = requireFaction(scenario, affectedFaction(battle)).color;
  const result = resultKeyOf(scenario, battle);
  return (
    <div className="battle-engagement" data-result={result}>
      {labelled ? (
        <p className="battle-engagement-heading">
          <span
            aria-hidden="true"
            className="battle-medallion"
            dangerouslySetInnerHTML={{ __html: medallionMarkup(result, ring) }}
          />
          {t("battle.engagement", {
            result: battleTitle(scenario, battle),
            side: factionName(scenario, battle.attackerFactionId)
          })}
        </p>
      ) : null}
      <BattleSides battle={battle} scenario={scenario} />
      <BattleRoll battle={battle} scenario={scenario} />
      <BattleEffects battle={battle} scenario={scenario} />
    </div>
  );
}
