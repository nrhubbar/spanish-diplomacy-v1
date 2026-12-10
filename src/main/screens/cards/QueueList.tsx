import type { JSX } from "react";
import { ButtonGlyph, ProjectIcon } from "../../components/BuyIcons";
import { NatoMarker } from "../../components/NatoMarker";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/buy";
import { glyphs } from "../../presentation/words/glyphs";
import type { QueueRow } from "../../presentation/economy/queues";
import { removeFromPlan } from "../../state/gameActions";
import type { PlanKey } from "../../state/planning";

interface QueueListProps {
  /** The side's colour, for the NATO markers. */
  readonly color: string;
  readonly label: string;
  /** The Production card: each row's words open its place. */
  readonly onOpen?: (row: QueueRow<PlanKey>) => void;
  /** The place's name, said by a row that opens it. */
  readonly place?: string;
  readonly rows: readonly QueueRow<PlanKey>[];
}

/** Takes this turn's orders of a row back out of the plan. */
function RemoveButton({ keys, name }: { readonly keys: readonly PlanKey[]; readonly name: string }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  return (
    <button
      aria-label={t("buy.removeNamed", { name })}
      className="row-button buy-remove"
      onClick={() => dispatch(removeFromPlan(keys))}
      type="button"
    >
      <ButtonGlyph kind="remove" />
      {t("buy.remove")}
    </button>
  );
}

function RowIcon({ color, row }: { readonly color: string; readonly row: QueueRow<PlanKey> }): JSX.Element {
  const { icon } = row;
  if (icon.kind === "project") return <ProjectIcon picture={icon.picture} />;
  return <NatoMarker color={color} {...(icon.symbol === undefined ? {} : { symbol: icon.symbol })} />;
}

/**
 * A queue, one compact card per item. Its marker or picture, its name, where
 * it stands and the turn it is ready, a progress bar of the turns done and the turns left, and
 * Remove for this turn's own orders. Earlier work shows its progress only.
 */
export function QueueList({ color, label, onOpen, place, rows }: QueueListProps): JSX.Element {
  const t = useT();
  return (
    <ul aria-label={label} className="buy-list buy-queue plain-list">
      {rows.map((row) => {
        const detail =
          row.district === undefined || onOpen === undefined
            ? row.status
            : t("buy.atDistrict", { district: row.district, dot: glyphs.dot, status: row.status });
        const words = (
          <span className="buy-text">
            <span className="buy-title">{row.name}</span>
            <span className="buy-detail">{detail}</span>
          </span>
        );
        return (
          <li className="queue-row" data-stage={row.stage} key={row.id}>
            <RowIcon color={color} row={row} />
            {onOpen === undefined ? (
              words
            ) : (
              <button
                aria-label={t("buy.openAt", { name: row.name, place: place ?? "" })}
                className="queue-open"
                onClick={() => {
                  onOpen(row);
                }}
                type="button"
              >
                {words}
              </button>
            )}
            {row.keys.length === 0 ? null : <RemoveButton keys={row.keys} name={row.name} />}
            <span className="queue-progress">
              <progress
                aria-label={t("buy.progressOf", { name: row.name })}
                aria-valuetext={t("buy.progressText", { done: row.done, total: row.total })}
                max={row.total}
                value={row.done}
              />
              <span className="queue-left">{t("buy.turnsLeft", { count: row.turnsLeft })}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
