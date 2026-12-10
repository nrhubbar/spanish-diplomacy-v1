import type { JSX } from "react";
import type { BattleOutcome, Scenario } from "../../engine/types";
import { formatMen } from "../../presentation/battle/text";
import { territoryName, unitName } from "../../presentation/words/names";
import "../../i18n/en/battle";
import { useT } from "../../i18n/useT";

type EffectKind = "loss" | "destroyed" | "demoralized" | "retreat" | "surrendered";

interface Effect {
  readonly kind: EffectKind;
  readonly text: string;
}

function effect(kind: EffectKind, text: string): Effect {
  return { kind, text };
}

/** What the result did to each army: men lost, destroyed, demoralized, retreated, surrendered. */
export function BattleEffects({
  battle,
  scenario
}: {
  readonly battle: BattleOutcome;
  readonly scenario: Scenario;
}): JSX.Element {
  const t = useT();
  const effects: readonly Effect[] = [
    ...battle.losses.map((loss) =>
      effect(
        loss.destroyed ? "destroyed" : "loss",
        t(loss.destroyed ? "battle.effect.destroyed" : "battle.effect.loss", {
          men: formatMen(loss.men),
          unit: unitName(scenario, loss.unitId)
        })
      )
    ),
    ...battle.demoralizedUnitIds.map((id) =>
      effect("demoralized", t("battle.effect.demoralized", { unit: unitName(scenario, id) }))
    ),
    ...battle.retreats.map((retreat) =>
      effect(
        "retreat",
        t("battle.effect.retreat", {
          place: territoryName(scenario, retreat.to),
          unit: unitName(scenario, retreat.unitId)
        })
      )
    ),
    ...battle.surrenderedUnitIds.map((id) =>
      effect("surrendered", t("battle.effect.surrendered", { unit: unitName(scenario, id) }))
    )
  ];
  return effects.length === 0 ? (
    <p className="battle-effects-none">{t("battle.noEffects")}</p>
  ) : (
    <ul className="battle-effects">
      {effects.map((effect, index) => (
        <li data-effect={effect.kind} key={`${effect.kind}-${String(index)}`}>
          {effect.text}
        </li>
      ))}
    </ul>
  );
}
