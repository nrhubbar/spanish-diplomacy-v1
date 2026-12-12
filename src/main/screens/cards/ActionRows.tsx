import { type JSX, useId } from "react";
import { OrderIcon } from "../../components/icons/orderIcons";
import type { OrderRow } from "../../presentation/card/orderRows";

/** One button of a card, a row of its own: its icon, its word, and why it is greyed. */
export interface RowButton {
  /** Open or closed, for a button that shows more below it. */
  readonly expanded?: boolean;
  /** The icon, by order kind or button name (`OrderIcon`). */
  readonly icon: string;
  readonly id: string;
  readonly label: string;
  /** The card's main button (Give the order, Send orders, the order most often given). */
  readonly main?: boolean;
  /** The longer name a screen reader hears, when the one word is not enough alone. */
  readonly name?: string;
  readonly onPress: () => void;
  /** On or off, for a button that adds and removes. */
  readonly pressed?: boolean;
  /** Why it can't be pressed: the row is greyed and says so. */
  readonly reason?: string;
}

/** One button per row, full width, its icon then its word, and under the word why it is greyed. */
export function ActionRow({ row }: { readonly row: RowButton }): JSX.Element {
  const reasonId = useId();
  return (
    <button
      {...(row.expanded === undefined ? {} : { "aria-expanded": row.expanded })}
      {...(row.pressed === undefined ? {} : { "aria-pressed": row.pressed })}
      {...(row.name === undefined ? {} : { "aria-label": row.name })}
      {...(row.reason === undefined ? {} : { "aria-describedby": reasonId })}
      aria-disabled={row.reason === undefined ? undefined : true}
      className="action-row"
      data-kind={row.icon}
      data-main={row.main === true ? true : undefined}
      onClick={row.reason === undefined ? row.onPress : undefined}
      type="button"
    >
      <OrderIcon kind={row.icon} />
      <span className="action-label">{row.label}</span>
      {row.reason === undefined ? null : (
        <span aria-hidden="true" className="action-reason" id={reasonId}>
          {row.reason}
        </span>
      )}
    </button>
  );
}

/** A column of row buttons; nothing when there are none. */
export function ActionRows({
  label,
  rows
}: {
  readonly label?: string;
  readonly rows: readonly RowButton[];
}): JSX.Element | null {
  if (rows.length === 0) return null;
  return (
    <ul {...(label === undefined ? {} : { "aria-label": label })} className="action-rows">
      {rows.map((row) => (
        <li key={row.id}>
          <ActionRow row={row} />
        </li>
      ))}
    </ul>
  );
}

/** The engine's offers as row buttons, each pressed by `onPress`. */
export function offerButtons(rows: readonly OrderRow[], onPress: (row: OrderRow) => void): readonly RowButton[] {
  return rows.map((row): RowButton => ({
    icon: row.kind,
    id: row.kind,
    label: row.label,
    main: row.main,
    onPress: () => {
      onPress(row);
    },
    ...(row.reason === undefined ? {} : { reason: row.reason })
  }));
}
