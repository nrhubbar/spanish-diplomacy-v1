import type { JSX } from "react";
import { requireFaction } from "../../engine/lookup";
import type { Scenario, UnitTypeId } from "../../engine/types";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/buy";
import "../../i18n/en/card";
import { ButtonGlyph } from "../../components/BuyIcons";
import { NatoMarker } from "../../components/NatoMarker";
import { glyphs } from "../../presentation/glyphs";
import { recruitList, recruitQueue } from "../../presentation/production";
import { changeRecruitQuantity, removeFromPlan } from "../../state/gameSlice";
import { placeOf, planOrders, type PlanningSession, recruitQuantity } from "../../state/planning";

interface SectionProps {
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}

/**
 * R2-R7, X7: the place card's Recruit section. Every type the side can raise is a row of the same
 * shape whatever is ordered: its NATO marker, name, attack-defence, cost and training time, a line
 * kept for the reason one more can't be added, and a −/+ stepper under the text. What needs a
 * building folds into one row per building. Under the rows, so the rows never move, what is
 * ordered this turn and what is in training here, each with the turn it is ready.
 */
export function RecruitSection({ scenario, session }: SectionProps): JSX.Element | null {
  const t = useT();
  const dispatch = useAppDispatch();
  const territoryId = placeOf(session);
  const { draft, factionId, game: { state } } = session;
  if (territoryId === undefined) return null;
  const color = requireFaction(scenario, factionId).color;
  const list = recruitList(scenario, state, factionId, territoryId, planOrders(draft.plan), (unitTypeId) => recruitQuantity(draft.plan, territoryId, unitTypeId));
  const coming = recruitQueue(scenario, state, factionId, territoryId, draft.plan.entries);
  const step = (unitTypeId: UnitTypeId, quantity: number) => dispatch(changeRecruitQuantity({ quantity, territoryId, unitTypeId }));
  return (
    <div className="buy-section" data-section="recruit">
      <ul aria-label={t("buy.recruitTypes")} className="buy-list plain-list">
        {list.rows.map((row) => (
          <li className="buy-row" data-greyed={row.reason !== undefined} data-shape="stepper" key={row.unitTypeId}>
            <NatoMarker color={color} {...(row.symbol === undefined ? {} : { symbol: row.symbol })} />
            <span className="buy-text">
              <span className="buy-title">{row.name}</span>
              <span className="buy-detail">{`${row.values} ${glyphs.dot} ${row.terms}`}</span>
              <span aria-hidden={row.reason === undefined ? true : undefined} className="buy-reason">{row.reason ?? " "}</span>
            </span>
            <span className="buy-actions stepper">
              <button aria-disabled={row.quantity === 0 ? true : undefined} aria-label={t("card.fewerOf", { name: row.name })} className="step-button" onClick={row.quantity === 0 ? undefined : () => step(row.unitTypeId, row.quantity - 1)} type="button">{glyphs.minus}</button>
              <span aria-label={t("card.ordered", { count: row.quantity })} className="step-count" role="status">{row.quantity}</span>
              <button aria-disabled={row.reason === undefined ? undefined : true} aria-label={t("card.moreOf", { name: row.name })} className="step-button" onClick={row.reason === undefined ? () => step(row.unitTypeId, row.quantity + 1) : undefined} type="button">+</button>
            </span>
          </li>
        ))}
        {list.missing.map((row) => (
          <li className="buy-row" data-greyed="true" data-shape="note" key={`needs:${row.needs}`}>
            <span className="buy-text">
              <span className="buy-title">{row.needs}</span>
              <span className="buy-detail">{row.types}</span>
            </span>
          </li>
        ))}
      </ul>
      <h4 className="buy-heading">{t("buy.recruitComing")}</h4>
      {coming.length === 0 ? <p className="card-note">{t("buy.recruitNone")}</p> : (
        <ul aria-label={t("buy.recruitComing")} className="buy-list plain-list">
          {coming.map((row) => (
            <li className="buy-row" data-shape="line" key={row.id}>
              <NatoMarker color={color} {...(row.symbol === undefined ? {} : { symbol: row.symbol })} />
              <span className="buy-text">
                <span className="buy-title">{row.name}</span>
                <span className="buy-detail">{row.status}</span>
              </span>
              {row.keys.length === 0 ? null : (
                <span className="buy-actions">
                  <button aria-label={t("card.removeNamed", { name: row.name })} className="row-button" onClick={() => dispatch(removeFromPlan(row.keys))} type="button">
                    <ButtonGlyph kind="remove" />
                    {t("card.remove")}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
