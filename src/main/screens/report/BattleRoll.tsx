import type { JSX } from "react";
import type { BattleOutcome, Scenario } from "../../engine/types";
import { RollLedger } from "../../components/RollLedger";
import { battleLedger } from "../../presentation/battle/ledger";
import { columnLabel } from "../../presentation/battle/text";
import { battleBands, gradeEffect } from "../../presentation/battle/grades";
import { WhoFought } from "./WhoFought";
import "../../i18n/en/battle";
import { useT } from "../../i18n/useT";

/**
 * A d20 battle's roll. The odds and column, the die, then one ledger of everything that
 * changed it, the total and the outcome; then the column as bands, each with its score range,
 * grade and effect, with the band the outcome hit outlined. Only the battle's own column is shown
 *. Who fought folds out below.
 */
export function BattleRoll({
  battle,
  scenario
}: {
  readonly battle: BattleOutcome;
  readonly scenario: Scenario;
}): JSX.Element {
  const t = useT();
  const ledger = battleLedger(scenario, battle);
  const bands = battleBands(scenario, battle);
  return (
    <div className="battle-roll battle-roll-d20">
      <p className="battle-odds">
        <span className="battle-odds-label">{battle.oddsLabel}</span>
        {t("battle.oddsWord")}
      </p>
      <p className="battle-die">
        <span className="visually-hidden">{t("battle.dieRoll", { die: String(battle.die) })}</span>
        <span aria-hidden="true" className="d20-face">
          {String(battle.die)}
        </span>
      </p>
      <RollLedger chips rows={ledger.rows} total={ledger.total} />
      <p className="battle-outcome">
        {t("battle.outcome")}
        <span className="battle-outcome-score">{String(ledger.outcome)}</span>
        {ledger.clamp === undefined ? null : <span className="battle-outcome-clamp">{` (${ledger.clamp})`}</span>}
      </p>
      <table className="battle-bands">
        <caption className="visually-hidden">
          {t("battle.bandsCaption", { column: columnLabel(battle.column) })}
        </caption>
        <thead className="visually-hidden">
          <tr>
            <th scope="col">{t("battle.score")}</th>
            <th scope="col">{t("battle.result")}</th>
            <th scope="col">{t("battle.effect")}</th>
          </tr>
        </thead>
        <tbody>
          {bands.map(({ band, grade, hit, range }) => (
            <tr
              aria-current={hit ? "true" : undefined}
              className={hit ? "battle-band battle-band-hit" : "battle-band"}
              data-ground={String(grade.ground)}
              key={band.from}
            >
              <td className="battle-band-range">{range}</td>
              <th className="battle-band-grade" scope="row">
                {grade.name}
              </th>
              <td className="battle-band-effect">{gradeEffect(grade)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <WhoFought battle={battle} scenario={scenario} />
    </div>
  );
}
