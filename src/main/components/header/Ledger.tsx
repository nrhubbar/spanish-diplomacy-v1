import { Fragment, type JSX, useId, useState } from "react";
import type { Scenario, TerritoryId } from "../../engine/types";
import { signedResourceAmount } from "../../presentation/economy/amounts";
import type { Ledger as LedgerData } from "../../presentation/economy/ledger";
import { Flag } from "../Flag";
import "../../i18n/en/app";
import { useT } from "../../i18n/useT";

/**
 * The Earnings view. Territories, Trade and Spending are sections; Territories and Trade fold, and
 * a folded section shows its sum on its heading. Each territory's row shows its yield (a contested
 * one shows its loss on the same row and pays nothing). A Trade row is a partner and its amount,
 * and opens into the lines that explain it. Spending lists the expense rows (Upkeep opens into a
 * line per unit type), then the total, which is the chip's next-turn figure. A territory's name
 * opens that place when the screen can show it.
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
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(["territories", "upkeep"]));
  const toggle = (key: string): void => {
    const next = new Set(open);
    if (!next.delete(key)) next.add(key);
    setOpen(next);
  };
  const sum = (kind: LedgerData["rows"][number]["kind"]): number =>
    ledger.rows.filter((row) => row.kind === kind).reduce((total, row) => total + row.value, 0);
  const territories = ledger.rows.filter((row) => row.kind === "territory");
  const trades = ledger.rows.filter((row) => row.kind === "trade");
  const spending = ledger.rows.filter((row) => row.kind === "expense" || row.kind === "raid");
  const folding = (key: string, label: string, total: number, rows: number): JSX.Element => (
    <tr className="ledger-section" data-section={key}>
      <th colSpan={2} scope="colgroup">
        <button
          aria-controls={
            rows === 0 ? undefined : Array.from({ length: rows }, (_, at) => `${id}-${key}-${at}`).join(" ")
          }
          aria-expanded={open.has(key)}
          className="ledger-fold ledger-fold-section"
          onClick={() => {
            toggle(key);
          }}
          type="button"
        >
          {label}
        </button>
      </th>
      <td className="ledger-value">{amount(total)}</td>
    </tr>
  );
  return (
    <table className="ledger">
      <caption className="ledger-title">{t("app.ledger.title")}</caption>
      <tbody>
        {folding("territories", t("app.ledger.territories"), sum("territory"), territories.length)}
        {territories.map((row, at) => (
          <tr
            data-contested={row.loss > 0}
            data-kind={row.kind}
            hidden={!open.has("territories")}
            id={`${id}-territories-${at}`}
            key={row.key}
          >
            <th scope="row">
              {row.territoryId !== undefined && onOpenPlace !== undefined ? (
                <PlaceLink label={row.label} onOpen={onOpenPlace} territoryId={row.territoryId} />
              ) : (
                row.label
              )}
              {row.note === undefined ? null : <span className="ledger-note">{` ${row.note}`}</span>}
            </th>
            <td className="ledger-yield">
              {amount(row.yield)}
              {row.loss > 0 ? (
                <span className="ledger-loss">{t("app.ledger.contested", { amount: amount(-row.loss) })}</span>
              ) : null}
            </td>
            <td className="ledger-value">{amount(row.value)}</td>
          </tr>
        ))}
      </tbody>
      {ledger.trades ? (
        <tbody>
          {folding("trade", t("app.ledger.trade"), sum("trade"), trades.length * 2)}
          {trades.length === 0 && open.has("trade") ? (
            <tr>
              <th colSpan={3} scope="row">
                <span className="ledger-note">{t("app.ledger.tradeNone")}</span>
              </th>
            </tr>
          ) : null}
          {trades.map((row, at) => {
            const shown = open.has(`partner-${row.key}`);
            const faction = scenario.factions.find(({ id: factionId }) => factionId === row.partner);
            return (
              <Fragment key={row.key}>
                <tr data-kind="trade" hidden={!open.has("trade")} id={`${id}-trade-${at * 2}`}>
                  <th colSpan={2} scope="row">
                    <button
                      aria-controls={`${id}-trade-${at * 2 + 1}`}
                      aria-expanded={shown}
                      className="ledger-fold ledger-partner"
                      onClick={() => {
                        toggle(`partner-${row.key}`);
                      }}
                      type="button"
                    >
                      {faction === undefined ? null : <Flag faction={faction} />}
                      {row.label}
                    </button>
                  </th>
                  <td className="ledger-value">{amount(row.value)}</td>
                </tr>
                <tr data-kind="line" hidden={!open.has("trade") || !shown} id={`${id}-trade-${at * 2 + 1}`}>
                  <td colSpan={3}>
                    <ul className="ledger-details">
                      {(row.details ?? []).map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </td>
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      ) : null}
      <tbody>
        <tr className="ledger-section" data-section="spending">
          <th colSpan={3} scope="colgroup">
            {t("app.ledger.spending")}
          </th>
        </tr>
        {spending.map((row) => (
          <Fragment key={row.key}>
            <tr data-contested={false} data-kind={row.kind}>
              <th colSpan={2} scope="row">
                {row.lines === undefined ? (
                  row.label
                ) : (
                  <button
                    aria-controls={row.lines.map((line) => `${id}-${line.key}`).join(" ")}
                    aria-expanded={open.has(row.key)}
                    className="ledger-fold"
                    onClick={() => {
                      toggle(row.key);
                    }}
                    type="button"
                  >
                    {row.label}
                  </button>
                )}
                {row.note === undefined ? null : <span className="ledger-note">{` ${row.note}`}</span>}
              </th>
              <td className="ledger-value">{amount(row.value)}</td>
            </tr>
            {(row.lines ?? []).map((line) => (
              <tr data-kind="line" hidden={!open.has(row.key)} id={`${id}-${line.key}`} key={line.key}>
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
