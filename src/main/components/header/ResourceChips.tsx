import { type JSX, memo, use, useId, useMemo, useState } from "react";
import type { ResourceId, TerritoryId } from "../../engine/types";
import { useSession } from "../../hooks";
import { emptyPlan, planOrders } from "../../state/planning";
import { isInGame } from "../../state/session";
import {
  amountHeld,
  resourceAmount,
  resourceAmountInFull,
  signedResourceAmount
} from "../../presentation/economy/amounts";
import { glyphs } from "../../presentation/words/glyphs";
import { ledgersFor } from "../../presentation/economy/ledger";
import { Ledger } from "./Ledger";
import { EconomyIcon, resourceIcon } from "../economy/EconomyIcon";
import { OpenProductionContext } from "./productionLink";
import { ShellIcon } from "./ShellIcon";
import type { HeaderSlotProps } from "./slots";
import "../../i18n/en/app";
import "../../i18n/en/buy";
import { useT } from "../../i18n/useT";

/**
 * One chip per resource: the balance after this turn's Build and Recruit orders, then
 * next turn's change. Tapping a chip opens its balance view (`Ledger`): one row per territory,
 * the expense rows, and a total that is the chip's second figure, then other factions'
 * balances, which stay hidden unless recon reveals them. The detail has a Close button, and
 * each territory row opens that place (`onOpenPlace`). Renders nothing without an economy or a
 * viewer.
 */
interface ResourceChipsProps extends HeaderSlotProps {
  /** Opens a place from a territory row of the detail; the detail closes. */
  readonly onOpenPlace?: ((territoryId: TerritoryId) => void) | undefined;
}

function Chips({ onOpenPlace, scenario, state, viewer }: ResourceChipsProps): JSX.Element | null {
  const t = useT();
  // Read through the visible session, whose game state stays the same object while the
  // player selects (`visibleSession`), so next turn's income is not recomputed on each click.
  const session = useSession();
  const record = isInGame(session) ? session.game.state : undefined;
  const plan = session.phase === "planning" ? session.draft.plan : emptyPlan;
  const source = record?.turnNumber === state.turnNumber ? record : state;
  const [open, setOpen] = useState<ResourceId | undefined>(undefined);
  const openProduction = use(OpenProductionContext);
  const id = useId();
  const ledgers = useMemo(() => {
    if (viewer === undefined || scenario.rules.economy === "none" || state.treasuries[viewer] === undefined)
      return undefined;
    return ledgersFor(scenario, { ...source, treasuries: state.treasuries }, viewer, planOrders(plan));
  }, [plan, scenario, source, state, viewer]);
  if (ledgers === undefined) return null;
  const others = scenario.factions.filter((faction) => faction.id !== viewer);

  return (
    <>
      {scenario.resources.map((resource, index) => {
        const ledger = ledgers[index];
        if (ledger === undefined) return null;
        const expanded = open === resource.id;
        // Every amount reads through the resource's display scale ("Manpower 18k +9k").
        const shown = (value: number): string => resourceAmount(scenario, resource.id, value);
        // The amount in full ("1,200 men") after a short one ("1.2k"), when the scenario writes it short.
        const inFull = (value: number): string =>
          resource.display === undefined ? "" : ` (${resourceAmountInFull(scenario, resource.id, value)})`;
        const next = signedResourceAmount(scenario, resource.id, ledger.total);
        return (
          <div
            className={`resource-chip-wrap header-meter${index === 0 ? " resource-chip-first" : ""}`}
            key={resource.id}
          >
            <button
              aria-controls={`${id}-${resource.id}`}
              aria-expanded={expanded}
              className="resource-chip"
              onClick={() => {
                setOpen(expanded ? undefined : resource.id);
              }}
              type="button"
            >
              <EconomyIcon name={resourceIcon(scenario, resource.id)} />
              <span className="resource-name">{resource.name}</span>{" "}
              <span className="resource-balance">{shown(ledger.now)}</span>{" "}
              <span className="resource-income" data-negative={ledger.total < 0}>
                {next}
              </span>
              <span className="visually-hidden">{t("app.ledger.nextTurnSpoken")}</span>
            </button>
            {expanded ? (
              <div
                className="resource-detail"
                id={`${id}-${resource.id}`}
                role="region"
                aria-label={t("app.chip.detail", { resource: resource.name })}
              >
                <div className="resource-detail-head">
                  <p>
                    <strong>
                      {t("app.chip.now", { dot: glyphs.dot, next, now: shown(ledger.now), resource: resource.name })}
                    </strong>
                  </p>
                  <button
                    aria-label={t("app.chip.close")}
                    className="resource-detail-close"
                    onClick={() => {
                      setOpen(undefined);
                    }}
                    type="button"
                  >
                    <ShellIcon name="close" />
                  </button>
                </div>
                <Ledger
                  ledger={ledger}
                  onOpenPlace={
                    onOpenPlace === undefined
                      ? undefined
                      : (territoryId) => {
                          setOpen(undefined);
                          onOpenPlace(territoryId);
                        }
                  }
                  scenario={scenario}
                />
                {ledger.spent > 0 ? (
                  <p>
                    {t("app.chip.spend", {
                      held: shown(ledger.held),
                      inFull: inFull(ledger.held),
                      spent: shown(ledger.spent)
                    })}
                  </p>
                ) : (
                  <p>{t("app.chip.hold", { held: shown(ledger.held), inFull: inFull(ledger.held) })}</p>
                )}
                {openProduction === undefined ? null : (
                  <button
                    className="row-button resource-production"
                    onClick={() => {
                      setOpen(undefined);
                      openProduction();
                    }}
                    type="button"
                  >
                    {t("buy.productionTitle")}
                  </button>
                )}
                <ul aria-label={t("app.chip.others")} className="resource-others">
                  {others.map((faction) => {
                    const theirs = state.treasuries[faction.id];
                    return (
                      <li key={faction.id}>
                        <span>{faction.name}</span>
                        <span className={theirs === undefined ? "resource-hidden" : "resource-revealed"}>
                          {theirs === undefined
                            ? t("app.chip.hidden")
                            : t("app.chip.recon", { amount: amountHeld(scenario, theirs, resource.id) })}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        );
      })}
    </>
  );
}

/**
 * Re-rendered only when what it shows can change: the viewer, the turn, the visible balances or
 * raid cuts (planned builds come through the store selection). Selecting territories rebuilds
 * the filtered state without changing any of these.
 */
export const ResourceChips = memo(
  Chips,
  (before, after) =>
    before.scenario === after.scenario &&
    before.onOpenPlace === after.onOpenPlace &&
    before.viewer === after.viewer &&
    before.state.turnNumber === after.state.turnNumber &&
    before.state.raidCuts === after.state.raidCuts &&
    JSON.stringify(before.state.treasuries) === JSON.stringify(after.state.treasuries)
);
