import { type JSX, type PointerEvent, type ReactNode, useId, useState } from "react";
import type { UnitId } from "../../engine/types";
import { NatoMarker } from "../../components/NatoMarker";
import { pressUnits } from "../../map/unitDrag";
import "../../i18n/en/drag";
import { OrderIcon } from "../../components/icons/orderIcons";
import { useT } from "../../i18n/useT";
import "../../i18n/en/card";
import type { UnitRow } from "../../presentation/placeCard";

interface UnitListProps {
  /** A unit's details, shown under its row when its Details button is pressed. */
  readonly details?: (unitId: UnitId) => ReactNode;
  /** Its rows can be dragged (onto a place of the map, or `onRelease` elsewhere). */
  readonly draggable?: boolean;
  readonly label: string;
  /** Where a drag of a row ended off the map: the card's own drop targets. */
  readonly onRelease?: (unitIds: readonly UnitId[], x: number, y: number) => void;
  /** Change order: the unit's order is taken back and it is ticked for another. */
  readonly onSwap?: (unitId: UnitId) => void;
  /** Ticks the unit for the next order, when its row has a tick. */
  readonly onTick?: (unitId: UnitId) => void;
  readonly rows: readonly UnitRow[];
  readonly ticked?: ReadonlySet<UnitId>;
}

/** What a unit's row says: its NATO marker, its name, attack-defence, and its order when it has one. */
function UnitText({ row }: { readonly row: UnitRow }): JSX.Element {
  const t = useT();
  return (
    <>
      <NatoMarker {...(row.color === undefined ? {} : { color: row.color })} {...(row.symbol === undefined ? {} : { symbol: row.symbol })} />
      <span className="unit-text">
        <span className="unit-name">{row.name}</span>
        {row.attack === undefined || row.defence === undefined ? null : <span className="unit-values">{t("card.attackDefence", { attack: row.attack, defence: row.defence })}</span>}
        {row.order === undefined ? null : <span className="unit-order">{row.order}</span>}
      </span>
    </>
  );
}

/**
 * Revision 4 (item 6): units as rows, one line each and as compact as a finger allows: a tick
 * (when the row can be ticked; the whole row is its target, and the map glows what is ticked),
 * the NATO marker, the name and attack-defence; then Change order and Details, icon buttons at
 * full tap size, named for the unit. Details opens the unit's table under its row. A draggable
 * row can be dragged onto a place on the map, or onto another order group of the card: a ticked
 * one takes every ticked unit with it, an unticked one goes alone. A finger holds still a moment
 * first, so the list still scrolls.
 */
export function UnitList({ details, draggable = false, label, onRelease, onSwap, onTick, rows, ticked }: UnitListProps): JSX.Element {
  const t = useT();
  const hintId = useId();
  const tickedIds = [...(ticked ?? [])];
  const [open, setOpen] = useState<readonly UnitId[]>([]);
  const toggle = (unitId: UnitId): void => { setOpen(open.includes(unitId) ? open.filter((id) => id !== unitId) : [...open, unitId]); };
  return (
    <>
    {draggable ? <span className="visually-hidden" id={hintId}>{t("drag.hint")}</span> : null}
    <ul aria-label={label} className="unit-rows">
      {rows.map((row) => {
        const on = ticked?.has(row.unitId) === true;
        const shown = details !== undefined && open.includes(row.unitId);
        const press = draggable ? {
          onPointerDown: (event: PointerEvent) => { pressUnits(event, () => (on ? tickedIds : [row.unitId]), { hold: true, ...(onRelease === undefined ? {} : { onRelease }) }); }
        } : {};
        return (
          <li className="unit-row" data-ticked={onTick === undefined ? undefined : on} data-unit-id={row.unitId} key={row.unitId}>
            {onTick === undefined ? <div className="unit-pick" {...press}><UnitText row={row} /></div> : (
              <label className="unit-pick" {...press}>
                <input {...(draggable ? { "aria-describedby": hintId } : {})} aria-label={row.name} checked={on} className="unit-tick" onChange={() => { onTick(row.unitId); }} type="checkbox" />
                <UnitText row={row} />
              </label>
            )}
            {onSwap === undefined ? null : (
              <button aria-label={t("card.swapOf", { name: row.name })} className="icon-button unit-swap" onClick={() => { onSwap(row.unitId); }} title={t("card.swap")} type="button">
                <OrderIcon kind="swap" />
              </button>
            )}
            {details === undefined ? null : (
              <button aria-expanded={shown} aria-label={t("card.detailsOf", { name: row.name })} className="icon-button unit-details-button" onClick={() => { toggle(row.unitId); }} title={t("card.details")} type="button">
                <OrderIcon kind="details" />
              </button>
            )}
            {shown ? <div className="unit-more">{details(row.unitId)}</div> : null}
          </li>
        );
      })}
    </ul>
    </>
  );
}
