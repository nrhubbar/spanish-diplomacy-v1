import type { JSX } from "react";
import { RollLedger } from "../../components/RollLedger";
import type { AirBattleOutcome, Scenario } from "../../engine/types";
import { airBattleView } from "../../presentation/battle/air";
import "../../i18n/en/battle";
import { useT } from "../../i18n/useT";

interface BattleAirProps {
  readonly air: AirBattleOutcome;
  readonly scenario: Scenario;
}

/**
 * An engagement's air battle on the battle card, above its ground battle and drawn like
 * it: one die, everything that changed it, the score, the table with the row it hit, who got
 * Air Support, who was driven off and who was lost.
 */
export function BattleAir({ air, scenario }: BattleAirProps): JSX.Element {
  const t = useT();
  const view = airBattleView(scenario, air);
  return (
    <section aria-label={t("battle.airTitle")} className="battle-air">
      <p className="battle-air-heading">{t("battle.airTitle")}</p>
      <div className="battle-roll battle-roll-d20">
        <p className="battle-die">
          <span className="visually-hidden">{t("battle.dieRoll", { die: String(view.die) })}</span>
          <span aria-hidden="true" className="d20-face">
            {String(view.die)}
          </span>
        </p>
        <RollLedger rows={view.ledger.rows} total={view.ledger.total} />
        <p className="battle-outcome">
          {t("battle.outcome")}
          <span className="battle-outcome-score">{String(view.score)}</span>
          {view.clamp === undefined ? null : <span className="battle-outcome-clamp">{` (${view.clamp})`}</span>}
        </p>
        <table className="battle-bands">
          <caption className="visually-hidden">{t("battle.airCaption")}</caption>
          <thead className="visually-hidden">
            <tr>
              <th scope="col">{t("battle.score")}</th>
              <th scope="col">{t("battle.result")}</th>
              <th scope="col">{t("battle.effect")}</th>
            </tr>
          </thead>
          <tbody>
            {view.bands.map((band) => (
              <tr
                aria-current={band.hit ? "true" : undefined}
                className={band.hit ? "battle-band battle-band-hit" : "battle-band"}
                key={band.range}
              >
                <td className="battle-band-range">{band.range}</td>
                <th className="battle-band-grade" scope="row">
                  {band.name}
                </th>
                <td className="battle-band-effect">{band.effect}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {view.results.map((result) => (
        <p className="battle-air-result" key={result}>
          {result}
        </p>
      ))}
    </section>
  );
}
