import { Fragment, type JSX, useId, useState } from "react";
import type { Scenario, TerritoryId } from "../../engine/types";
import { signedResourceAmount } from "../../presentation/economy/amounts";
import type { Ledger as LedgerData } from "../../presentation/economy/ledger";
import "../../i18n/en/app";
import { useT } from "../../i18n/useT";

/**
 * The balance view, one flat list. Each territory's row shows its yield; a
 * contested one shows its loss on the same row and pays nothing. The expense rows follow (Upkeep
 * opens into a line per unit type), then the total, which is the chip's next-turn figure. A
 * territory's name opens that place when the screen can show it.
 */
export function Ledger({
  ledger,
  onOpenPlace,
  scenario
}: {
  readonly ledger: LedgerData;
  /** A territory row opens its place (the card, the map framed on it); without it the rows are text. */
  readonly onOpenPlace?: ((territoryId: TerritoryId) => void) | undefined;
  readonly scenario: Scenario;
}): JSX.Element {
  const t = useT();
  const amount = (value: number): string => signedResourceAmount(scenario, ledger.resourceId, value);
  const id = useId();
  const [open, setOpen] = useState(true);
  return (
    <table className="ledger">
      <tbody>
        {ledger.rows.map((row) => (
          <Fragment key={row.key}>
            <tr data-kind={row.kind} data-contested={row.loss > 0}>
              <th colSpan={row.kind === "territory" ? 1 : 2} scope="row">
                {row.territoryId !== undefined && onOpenPlace !== undefined ? (
                  <PlaceLink label={row.label} onOpen={onOpenPlace} territoryId={row.territoryId} />
                ) : row.lines === undefined ? (
                  row.label
                ) : (
                  <button
                    aria-controls={row.lines.map((line) => `${id}-${line.key}`).join(" ")}
                    aria-expanded={open}
                    className="ledger-fold"
                    onClick={() => {
                      setOpen(!open);
                    }}
                    type="button"
                  >
                    {row.label}
                  </button>
                )}
                {row.note === undefined ? null : <span className="ledger-note">{` ${row.note}`}</span>}
              </th>
              {row.kind === "territory" ? (
                <td className="ledger-yield">
                  {amount(row.yield)}
                  {row.loss > 0 ? (
                    <span className="ledger-loss">{t("app.ledger.contested", { amount: amount(-row.loss) })}</span>
                  ) : null}
                </td>
              ) : null}
              <td className="ledger-value">{amount(row.value)}</td>
            </tr>
            {(row.lines ?? []).map((line) => (
              <tr data-kind="line" hidden={!open} id={`${id}-${line.key}`} key={line.key}>
                <th colSpan={2} scope="row">
                  {line.label}
                </th>
                <td className="ledger-value">{amount(line.value)}</td>
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th colSpan={2} scope="row">
            {t("app.ledger.nextTurn")}
          </th>
          <td className="ledger-value">{amount(ledger.total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

/** A territory row's name, as a button that opens the place. */
function PlaceLink({
  label,
  onOpen,
  territoryId
}: {
  readonly label: string;
  readonly onOpen: (territoryId: TerritoryId) => void;
  readonly territoryId: TerritoryId;
}): JSX.Element {
  return (
    <button
      className="ledger-place"
      onClick={() => {
        onOpen(territoryId);
      }}
      type="button"
    >
      {label}
    </button>
  );
}
