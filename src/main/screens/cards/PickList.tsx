import type { JSX, ReactNode } from "react";
import { OrderIcon } from "../../components/icons/orderIcons";
import type { Odds } from "../../presentation/orders/forecast";

/** One row of a pick list: every choice is a list of same-sized rows. */
export interface PickRow {
  /** Controls at the row's end (Remove); the row itself is then not a button. */
  readonly actions?: ReactNode;
  readonly detail?: string;
  /** More under the row, inside its list item (Change route and its routes). */
  readonly extra?: ReactNode;
  /** The icon before a row's words, by order kind or button name (`OrderIcon`). */
  readonly icon?: string;
  readonly id: string;
  /** The same number as the target's pin on the map. */
  readonly number?: number;
  readonly odds?: Odds;
  /** Taps the row; without `actions`, the whole row is one button. */
  readonly onPick?: () => void;
  /** Rows that toggle (a route chosen) say whether they are on. */
  readonly pressed?: boolean;
  /** Why it can't be picked: the row is greyed and says so. */
  readonly reason?: string;
  readonly title: string;
}

function RowText({ row }: { readonly row: PickRow }): JSX.Element {
  return (
    <>
      {row.number === undefined ? null : (
        <span aria-hidden="true" className="pick-number">
          {row.number}
        </span>
      )}
      {row.icon === undefined ? null : <OrderIcon kind={row.icon} />}
      <span className="pick-text">
        <span className="pick-title">{row.title}</span>
        {row.detail === undefined || row.detail === "" ? null : <span className="pick-detail">{row.detail}</span>}
        {row.reason === undefined ? null : <span className="pick-reason">{row.reason}</span>}
      </span>
      {row.odds === undefined ? null : (
        <span className="odds-tag" data-tone={row.odds.tone}>
          {row.odds.text}
        </span>
      )}
    </>
  );
}

/**
 * A list of same-sized rows, each at least a finger high. A row is one button, or
 * its text with its own buttons at the end. A greyed row says its one reason in words.
 */
export function PickList({ label, rows }: { readonly label: string; readonly rows: readonly PickRow[] }): JSX.Element {
  return (
    <ul aria-label={label} className="pick-list plain-list">
      {rows.map((row) => (
        <li key={row.id}>
          {row.actions === undefined && row.onPick !== undefined ? (
            <button
              {...(row.pressed === undefined ? {} : { "aria-pressed": row.pressed })}
              aria-disabled={row.reason === undefined ? undefined : true}
              className="pick-row"
              data-greyed={row.reason !== undefined}
              onClick={row.reason === undefined ? row.onPick : undefined}
              type="button"
            >
              <RowText row={row} />
            </button>
          ) : (
            <div className="pick-row" data-greyed={row.reason !== undefined}>
              <RowText row={row} />
              {row.actions === undefined ? null : <span className="pick-actions">{row.actions}</span>}
            </div>
          )}
          {row.extra}
        </li>
      ))}
    </ul>
  );
}

/** Remove, its icon then its word, named for what it removes. */
export function RemoveButton({
  label,
  name,
  onRemove
}: {
  readonly label: string;
  readonly name: string;
  readonly onRemove: () => void;
}): JSX.Element {
  return (
    <button aria-label={name} className="row-button" onClick={onRemove} type="button">
      <OrderIcon kind="remove" />
      <span>{label}</span>
    </button>
  );
}
