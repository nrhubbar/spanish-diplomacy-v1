import type { JSX } from "react";
import { signed } from "../presentation/battle/odds";
import { DieChip } from "./DieChip";
import type { RollLedgerData } from "../presentation/battle/rollLedger";
import "../i18n/en/app";
import { useT } from "../i18n/useT";

interface RollLedgerProps extends RollLedgerData {
  /** Each effect's value as a die chip, as the battle report shows it. */
  readonly chips?: boolean;
  readonly title?: string;
  readonly totalLabel?: string;
}

function tone(value: number): "minus" | "none" | "plus" {
  if (value === 0) return "none";
  return value > 0 ? "plus" : "minus";
}

/** The effects on a battle's roll as one running list, plus in green and minus in red, with the total below. */
export function RollLedger({ chips = false, rows, title, total, totalLabel }: RollLedgerProps): JSX.Element {
  const t = useT();
  return (
    <table className="roll-ledger">
      <caption>{title ?? t("app.ledger.dieModifiers")}</caption>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={2}>{t("app.ledger.noChange")}</td>
          </tr>
        ) : (
          rows.map((row, index) => (
            <tr key={`${row.label}-${String(index)}`}>
              <th scope="row">
                {row.label}
                {row.note === undefined ? null : <span className="roll-ledger-note">{` (${row.note})`}</span>}
                {row.details === undefined ? null : (
                  <details className="roll-ledger-details">
                    <summary>{row.details.summary}</summary>
                    <ul>
                      {row.details.lines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </th>
              <td className="roll-ledger-value" data-tone={tone(row.value)}>
                {chips ? <DieChip value={row.value} /> : signed(row.value)}
              </td>
            </tr>
          ))
        )}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{totalLabel ?? t("app.ledger.total")}</th>
          <td className="roll-ledger-value" data-tone={tone(total)}>
            {signed(total)}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
