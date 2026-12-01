import { type JSX, useState } from "react";
import type { Scenario, TerritoryId, UnitId } from "../../engine/types";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/card";
import { orderGroups } from "../../presentation/orderList";
import { trainingHere } from "../../presentation/production";
import { type ActionButton, actionButtons, forceLines, generalEffect, groundHere, pieceFacts, pieceRows, placeFacts, standingOrderText, unitCardButtons, unitOrderText, unitRows } from "../../presentation/placeCard";
import { unitName } from "../../presentation/text";
import { chooseAllUnitChoices, digInUnits, openSubject, proposeAction, removeFromPlan, toggleUnitChoice } from "../../state/gameSlice";
import { offersHere, type PlanningSession, placeUnitIds, unitOrderOf, unitsOrdered } from "../../state/planning";
import { FeedbackLine } from "./FeedbackLine";
import { PickList, type PickRow } from "./PickList";

interface CardProps {
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}

/** The big buttons of a card: the main ones, then the rest under More (U-5). A greyed one says why. */
function ActionButtons({ buttons, onAction }: { readonly buttons: readonly ActionButton[]; readonly onAction: (button: ActionButton) => void }): JSX.Element | null {
  const t = useT();
  const [more, setMore] = useState(false);
  if (buttons.length === 0) return null;
  const main = buttons.filter((button) => button.main);
  const rest = buttons.filter((button) => !button.main);
  const shown = more ? buttons : main;
  return (
    <div className="card-actions">
      {shown.map((button) => (
        <button
          aria-disabled={button.reason === undefined ? undefined : true}
          className="action-button"
          data-greyed={button.reason !== undefined}
          data-kind={button.kind}
          key={button.kind}
          onClick={button.reason === undefined ? () => { onAction(button); } : undefined}
          type="button"
        >
          <span className="action-label">{button.label}</span>
          {button.reason === undefined ? null : <span className="action-reason">{button.reason}</span>}
        </button>
      ))}
      {rest.length === 0 ? null : (
        <button aria-expanded={more} className="action-more" onClick={() => { setMore(!more); }} type="button">{more ? t("card.fewer") : t("card.more")}</button>
      )}
    </div>
  );
}

/** The orders already given that touch a place, each with Remove (U-15). */
export function OrdersHere({ scenario, session, territoryId }: CardProps & { readonly territoryId: TerritoryId }): JSX.Element | null {
  const t = useT();
  const dispatch = useAppDispatch();
  const { draft, factionId, game } = session;
  const rows = orderGroups(scenario, game.state, factionId, draft.plan.entries).flatMap((group) => group.rows).filter((row) => row.places.includes(territoryId));
  if (rows.length === 0) return null;
  return (
    <section className="card-section">
      <h3 className="card-heading">{t("card.ordersHere")}</h3>
      <PickList
        label={t("card.ordersHere")}
        rows={rows.map((row): PickRow => ({
          actions: <button aria-label={t("card.removeNamed", { name: row.title })} className="row-button" onClick={() => dispatch(removeFromPlan(row.keys))} type="button">{t("card.remove")}</button>,
          detail: row.detail,
          id: row.id,
          ...(row.odds === undefined ? {} : { odds: row.odds }),
          title: row.title
        }))}
      />
    </section>
  );
}

/** X7: the side's units training here, and when each is ready. */
export function Training({ scenario, session, territoryId }: CardProps & { readonly territoryId: TerritoryId }): JSX.Element | null {
  const t = useT();
  const lines = trainingHere(scenario, session.game.state, session.factionId, territoryId);
  if (lines.length === 0) return null;
  return (
    <ul aria-label={t("card.trainingTitle")} className="card-training plain-list">
      {lines.map((line, index) => <li key={`${String(index)}:${line}`}>{line}</li>)}
    </ul>
  );
}

/**
 * Pattern 1 (U-5): a place's card. Its facts on one line, each side's forces, Choose units, what
 * units left alone will do, the orders given here with Remove, the actions as big buttons, and
 * the aircraft and generals here as rows that open their own cards.
 */
export function PlaceCard({ scenario, session, territoryId }: CardProps & { readonly territoryId: TerritoryId }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const [choosing, setChoosing] = useState(false);
  const { draft, factionId, game: { state } } = session;
  const facts = placeFacts(scenario, state, factionId, territoryId);
  const own = groundHere(scenario, state, territoryId, factionId);
  const ordered = unitsOrdered(draft.plan, "move", "withdraw", "replenish", "disband");
  const standing = standingOrderText(scenario, state, territoryId, own.filter((unit) => !ordered.has(unit.id)));
  const chosen = new Set(placeUnitIds(session, scenario));
  const orderOf = (unitId: UnitId) => unitOrderOf(draft.plan, unitId);
  const buttons = actionButtons(scenario, offersHere(scenario, session), ["fly", "sack"], facts.contested !== undefined);
  const pieces = pieceRows(scenario, state, factionId, territoryId, orderOf);
  const act = (button: ActionButton): void => {
    dispatch(button.kind === "dig-in" ? digInUnits({ unitIds: button.offer.unitIds }) : proposeAction(button.kind));
  };
  return (
    <div className="place-card">
      <FeedbackLine scenario={scenario} session={session} />
      <p className="card-facts">{facts.facts.join(" · ")}</p>
      {facts.contested === undefined ? null : <p className="card-contested">{facts.contested}</p>}
      <ul aria-label={t("card.forcesTitle")} className="card-forces plain-list">
        {forceLines(scenario, state, factionId, territoryId).map((line) => (
          <li data-own={line.own} key={line.factionId}>{line.own ? line.text : t("card.forcesOf", { forces: line.text, side: line.side })}</li>
        ))}
      </ul>
      {own.length === 0 ? null : (
        <>
          <div className="card-row">
            <span className="card-picked">{t("card.unitsChosen", { count: chosen.size })}</span>
            <button aria-expanded={choosing} className="row-button" onClick={() => { setChoosing(!choosing); }} type="button">{choosing ? t("card.done") : t("card.chooseUnits")}</button>
          </div>
          {choosing ? (
            <>
              <PickList
                label={t("card.chooseUnits")}
                rows={unitRows(scenario, state, own, orderOf).map((row): PickRow => ({
                  detail: row.order === undefined ? row.detail : `${row.detail} · ${row.order}`,
                  id: row.unitId,
                  onPick: () => dispatch(toggleUnitChoice(row.unitId)),
                  pressed: chosen.has(row.unitId),
                  title: row.name
                }))}
              />
              <button className="row-button" onClick={() => dispatch(chooseAllUnitChoices())} type="button">{t("card.allUnits")}</button>
            </>
          ) : null}
        </>
      )}
      {standing === undefined ? null : <p className="card-standing">{standing}</p>}
      <Training scenario={scenario} session={session} territoryId={territoryId} />
      <OrdersHere scenario={scenario} session={session} territoryId={territoryId} />
      <ActionButtons buttons={buttons} onAction={act} />
      {pieces.length === 0 ? null : (
        <PickList
          label={t("card.piecesTitle")}
          rows={pieces.map((piece): PickRow => ({ detail: piece.detail, id: piece.unitId, onPick: () => dispatch(openSubject({ kind: "unit", unitId: piece.unitId })), title: piece.name }))}
        />
      )}
    </div>
  );
}

/** U2, U5: an aircraft's or a general's own card: what it is, its order with Remove, then Fly (and Disband) or Sack. */
export function UnitCard({ scenario, session, unitId }: CardProps & { readonly unitId: UnitId }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const { draft, game: { state } } = session;
  const unit = state.units[unitId];
  const order = unitOrderOf(draft.plan, unitId);
  const buttons = unitCardButtons(scenario, state, unitId, offersHere(scenario, session));
  const said = unitOrderText(scenario, order);
  return (
    <div className="place-card">
      <FeedbackLine scenario={scenario} session={session} />
      {unit === undefined ? null : <p className="card-facts">{pieceFacts(scenario, state, unit)}</p>}
      {generalEffect(scenario, state, unitId)?.map((line) => <p className="card-standing" key={line}>{line}</p>)}
      {order === undefined || said === undefined ? null : (
        <PickList
          label={t("card.ordersHere")}
          rows={[{
            actions: <button aria-label={t("card.removeNamed", { name: unitName(scenario, unitId) })} className="row-button" onClick={() => dispatch(removeFromPlan([`unit:${unitId}`]))} type="button">{t("card.remove")}</button>,
            id: unitId,
            title: said
          }]}
        />
      )}
      <ActionButtons buttons={buttons} onAction={(button) => dispatch(proposeAction(button.kind))} />
    </div>
  );
}
