import { type JSX, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { FactTip } from "../../components/icons/factIcons";
import { OrderIcon } from "../../components/icons/orderIcons";
import { ShellIcon } from "../../components/header/ShellIcon";
import { useT } from "../../i18n/useT";
import "../../i18n/en/card";
import "../../i18n/en/info";
import "../../i18n/en/shell";
import type { UnitStat } from "../../presentation/card/unitFacts";

/**
 * A table of figures in the facts grid's frame: each row its icon (a button with its meaning)
 * and its name, then its figure, with a bar when it has one. The unit details table and the info
 * pane of a unit type or a building are this one component.
 */
export function InfoTable({
  before,
  caption,
  rows
}: {
  readonly before?: ReactNode;
  readonly caption: string;
  readonly rows: readonly UnitStat[];
}): JSX.Element {
  return (
    <table className="data-table unit-table">
      <caption>{caption}</caption>
      <tbody>
        {before}
        {rows.map((stat) => (
          <tr data-stat={stat.kind} key={stat.label}>
            <th scope="row">
              <span className="effect-name">
                <FactTip kind={stat.kind} label={stat.label} note={stat.note} />
                <span>{stat.label}</span>
              </span>
            </th>
            <td>
              <span className="fact-value">{stat.value}</span>
              {stat.bar === undefined ? null : (
                <meter
                  aria-label={stat.label}
                  className="strength-bar"
                  max={stat.bar.max}
                  min={0}
                  value={stat.bar.value}
                />
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * An "i" button on a Recruit or Build row that opens what the row is
 * as a table, in a pane of its own over the card: a native modal dialog, so opening it moves
 * nothing in the list under it. It scrolls inside when it is long, takes the focus on opening,
 * and closes with Escape or Close, handing the focus back to the "i".
 */
export function InfoPane({
  children,
  name,
  title
}: {
  readonly children?: ReactNode;
  readonly name: string;
  readonly title: string;
}): JSX.Element {
  const t = useT();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    if (open && !dialog.open) {
      dialog.showModal();
      titleRef.current?.focus();
    } else if (!open && dialog.open) dialog.close();
  }, [open]);

  const close = (): void => {
    setOpen(false);
  };
  return (
    <>
      <button
        aria-haspopup="dialog"
        aria-label={t("info.button", { name })}
        className="icon-button info-button"
        onClick={() => {
          setOpen(true);
        }}
        type="button"
      >
        <OrderIcon kind="details" />
      </button>
      <dialog
        aria-labelledby={titleId}
        className="info-pane"
        data-own-escape
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onKeyDown={(event) => {
          // An open note under the focus took this Escape (and kept the browser from closing the dialog).
          if (event.key !== "Escape" || event.defaultPrevented) return;
          event.stopPropagation();
          close();
        }}
        ref={dialogRef}
      >
        {open ? (
          <>
            <div className="card-header">
              <h2 className="card-title" id={titleId} ref={titleRef} tabIndex={-1}>
                {title}
              </h2>
              <button aria-label={t("info.close")} className="card-close" onClick={close} type="button">
                <ShellIcon name="close" />
              </button>
            </div>
            <div className="card-body info-body">{children}</div>
          </>
        ) : null}
      </dialog>
    </>
  );
}
