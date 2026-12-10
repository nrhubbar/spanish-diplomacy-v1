import type { JSX } from "react";
import { requireFaction } from "../../engine/lookup";
import type { UnitSymbol, UnitTypeId } from "../../engine/types";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/buy";
import "../../i18n/en/info";
import { NatoMarker } from "../../components/NatoMarker";
import { glyphs } from "../../presentation/words/glyphs";
import { recruitView } from "../../presentation/economy/production";
import { recruitStats } from "../../presentation/economy/typeInfo";
import { placeQueue } from "../../presentation/economy/queues";
import { changeRecruitQuantity } from "../../state/gameActions";
import { placeOf } from "../../state/planning";
import type { SectionProps } from "./BuildSection";
import { useHoldStill } from "./holdStill";
import { InfoPane, InfoTable } from "./InfoPane";
import { QueueList } from "./QueueList";

/** A row's NATO marker in the side's colour. */
function Marker({ color, symbol }: { readonly color: string; readonly symbol: UnitSymbol | undefined }): JSX.Element {
  return <NatoMarker color={color} {...(symbol === undefined ? {} : { symbol })} />;
}

/**
 * The place card's Recruit section, its content only (the card gives it its fold).
 * Every type the side raises is a row of one shape whatever is ordered: its NATO marker, name,
 * attack-defence, cost and training time, then a line kept for the reason one more can't be
 * added, beside the −/+ stepper. The section leads with its queue, what is
 * ordered this turn and what is in training here, each with its progress and the turn it is ready.
 */
export function RecruitSection({ scenario, session }: SectionProps): JSX.Element | null {
  const t = useT();
  const dispatch = useAppDispatch();
  const holdStill = useHoldStill();
  const territoryId = placeOf(session);
  if (territoryId === undefined) return null;
  const {
    draft,
    factionId,
    game: { state }
  } = session;
  const { color } = requireFaction(scenario, factionId);
  const { blocked, rows } = recruitView(scenario, state, factionId, territoryId, draft.plan.entries);
  const coming = placeQueue(scenario, state, factionId, territoryId, draft.plan.entries).recruits;
  const step = (unitTypeId: UnitTypeId, quantity: number, control: Element) => {
    holdStill(control);
    dispatch(changeRecruitQuantity({ quantity, territoryId, unitTypeId }));
  };
  return (
    <div className="buy-section" data-section="recruit">
      <h3 className="buy-heading">{t("buy.trainingTitle")}</h3>
      {coming.length === 0 ? (
        <p className="card-note">{t("buy.comingNone")}</p>
      ) : (
        <QueueList color={color} label={t("buy.trainingTitle")} rows={coming} />
      )}
      <h3 className="buy-heading">{t("buy.typesLabel")}</h3>
      {blocked !== undefined ? (
        <p className="card-note">{blocked}</p>
      ) : rows.length === 0 ? (
        <p className="card-note">{t("buy.recruitNone")}</p>
      ) : (
        <ul aria-label={t("buy.typesLabel")} className="buy-list plain-list">
          {rows.map((row) => (
            <li className="buy-type" data-greyed={row.reason !== undefined} key={row.unitTypeId}>
              <Marker color={color} symbol={row.symbol} />
              <span className="buy-text">
                <span className="buy-title">{`${row.name} ${glyphs.dot} ${row.values}`}</span>
                <span className="buy-detail">{row.terms}</span>
              </span>
              <InfoPane name={row.name} title={row.name}>
                <div className="unit-frame">
                  <InfoTable caption={row.name} rows={recruitStats(scenario, state, factionId, row.unitTypeId)} />
                </div>
              </InfoPane>
              <span aria-hidden={row.reason === undefined ? true : undefined} className="buy-reason">
                {row.reason ?? " "}
              </span>
              <span className="stepper">
                <button
                  aria-disabled={row.quantity === 0 ? true : undefined}
                  aria-label={t("buy.fewerOf", { name: row.name })}
                  className="step-button"
                  onClick={
                    row.quantity === 0
                      ? undefined
                      : (event) => step(row.unitTypeId, row.quantity - 1, event.currentTarget)
                  }
                  type="button"
                >
                  {glyphs.minus}
                </button>
                <span aria-label={t("buy.ordered", { count: row.quantity })} className="step-count" role="status">
                  {row.quantity}
                </span>
                <button
                  aria-disabled={row.reason === undefined ? undefined : true}
                  aria-label={t("buy.moreOf", { name: row.name })}
                  className="step-button"
                  onClick={
                    row.reason === undefined
                      ? (event) => step(row.unitTypeId, row.quantity + 1, event.currentTarget)
                      : undefined
                  }
                  type="button"
                >
                  +
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
