import { type JSX, useState } from "react";
import type { Scenario, TerritoryId, UnitId } from "../../engine/types";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/card";
import { type ForecastView, missionHint, missionName, missionsOf, routeHow, routeName, type TargetRow } from "../../presentation/forecast";
import { forcesText, unitRows } from "../../presentation/placeCard";
import { buildGroups, recruitList } from "../../presentation/production";
import { refusalText } from "../../presentation/refusals";
import { territoryName } from "../../presentation/text";
import {
  cancelProposal,
  changeRecruitQuantity,
  chooseFlyMission,
  chooseProposalRoute,
  chooseProposalTarget,
  giveProposal,
  queueBuildOrder,
  removeFromPlan,
  toggleProposalForce,
  toggleUnitChoice
} from "../../state/gameSlice";
import { chosenRoute, offerFor, placeOf, planOrders, type PlanningSession, proposalForces, proposalTargets, recruitQuantity, unitOrderOf } from "../../state/planning";
import { FeedbackLine } from "./FeedbackLine";
import { Training } from "./PlaceCard";
import { PickList, type PickRow } from "./PickList";

interface CardProps {
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}

/** Pattern 2: a target list. Each row has the number of its pin on the map; a tap opens the forecast. */
export function TargetList({ label, rows, scenario, session }: CardProps & { readonly label: string; readonly rows: readonly TargetRow[] }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  return (
    <>
      <FeedbackLine scenario={scenario} session={session} />
      {rows.length === 0 ? <p className="card-note">{t("card.noTargets")}</p> : (
        <PickList
          label={label}
          rows={rows.map((row): PickRow => ({
            detail: [row.what, ...(row.how === undefined ? [] : [row.how])].filter((part) => part !== "").join(" · "),
            id: `${row.target.kind}:${row.target.kind === "territory" ? row.target.territoryId : row.target.subTerritoryId}`,
            number: row.number,
            ...(row.odds === undefined ? {} : { odds: row.odds }),
            onPick: () => dispatch(chooseProposalTarget(row.target)),
            ...(row.reason === undefined ? {} : { reason: row.reason }),
            title: row.name
          }))}
        />
      )}
    </>
  );
}

/** U2: Fly's first step: the aircraft's missions, each with its hint. */
export function MissionList({ scenario, session, unitId }: CardProps & { readonly unitId: UnitId }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  return (
    <>
      <FeedbackLine scenario={scenario} session={session} />
      <PickList
        label={t("card.actionFly")}
        rows={missionsOf(scenario, session.game.state, unitId).map((kind): PickRow => ({ detail: missionHint(kind), id: kind, onPick: () => dispatch(chooseFlyMission(kind)), title: missionName(kind) }))}
      />
    </>
  );
}

/** U-15, U-19, U-21: the forecast: the odds, what it counts, its cost, what is left behind, and Change route when there is a real choice. */
export function Forecast({ scenario, session, view }: CardProps & { readonly view: ForecastView }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const [routing, setRouting] = useState(false);
  const { proposal } = session.draft.cursor;
  const offer = proposal?.action === "move" && proposal.target !== undefined ? offerFor(proposalTargets(scenario, session), proposal.target) : undefined;
  const routes = offer?.routes ?? [];
  const chosen = proposal === undefined ? undefined : chosenRoute(proposal, offer);
  return (
    <div className="forecast">
      <FeedbackLine scenario={scenario} session={session} />
      {view.odds === undefined ? null : <p className="forecast-odds" data-tone={view.odds.tone}>{view.odds.text}</p>}
      <ul className="forecast-lines plain-list">
        {view.lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
      {routes.length > 1 ? (
        <>
          <button aria-expanded={routing} className="row-button" onClick={() => { setRouting(!routing); }} type="button">{t("card.changeRoute")}</button>
          {routing ? (
            <PickList
              label={t("card.changeRoute")}
              rows={routes.map((route, index): PickRow => ({
                id: String(index),
                onPick: () => { dispatch(chooseProposalRoute(index)); setRouting(false); },
                pressed: route === chosen,
                title: routeName(scenario, route)
              }))}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** The forecast's buttons: Give the order, and Choose somewhere else for an order picked from a list. */
export function ForecastFooter({ elsewhere, ready = true }: { readonly elsewhere: boolean; readonly ready?: boolean }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  return (
    <div className="forecast-actions">
      <button aria-disabled={ready ? undefined : true} className="main-button give-order" onClick={ready ? () => dispatch(giveProposal()) : undefined} type="button">{t("card.giveOrder")}</button>
      {elsewhere ? <button className="row-button" onClick={() => dispatch(cancelProposal())} type="button">{t("card.elsewhere")}</button> : null}
    </div>
  );
}

/**
 * U-5, U6 (the invasion screen): target first. The combined forecast, then every force of the
 * side that can reach the place, "From Madrid · 5 units · by rail", with Add or Remove and its
 * own Choose units. Give the order sends them all.
 */
export function ForcesList({ scenario, session, view }: CardProps & { readonly view: ForecastView }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const [open, setOpen] = useState<TerritoryId | undefined>(undefined);
  const { draft, game: { state } } = session;
  const picked = new Set(draft.cursor.proposal?.unitIds ?? []);
  const forces = proposalForces(scenario, session);
  const orderOf = (unitId: UnitId) => unitOrderOf(draft.plan, unitId);
  return (
    <div className="forces">
      <Forecast scenario={scenario} session={session} view={view} />
      <h3 className="card-heading">{t("card.forcesTitle")}</h3>
      {forces.length === 0 ? <p className="card-note">{t("card.noForces")}</p> : null}
      <ul aria-label={t("card.forcesTitle")} className="plain-list force-list">
        {forces.map((force, index) => {
          const units = force.unitIds.flatMap((id) => state.units[id] ?? []);
          const added = units.filter((unit) => picked.has(unit.id));
          const place = territoryName(scenario, force.from);
          const how = routeHow(scenario, force.routes[0]);
          const row: PickRow = {
            actions: (
              <button
                aria-label={added.length > 0 ? t("card.removeNamed", { name: place }) : t("card.addNamed", { name: place })}
                aria-pressed={added.length > 0}
                className="row-button"
                onClick={() => dispatch(toggleProposalForce(force.from))}
                type="button"
              >
                {added.length > 0 ? t("card.remove") : t("card.add")}
              </button>
            ),
            detail: [forcesText(scenario, state, added.length > 0 ? added : units), ...(how === undefined ? [] : [how])].join(" · "),
            id: force.from,
            number: index + 1,
            ...(force.availability.ok ? {} : { reason: refusalText(scenario, force.availability.refusal) }),
            title: t("card.forceFrom", { place })
          };
          return (
            <li key={force.from}>
              <PickList label={t("card.forceFrom", { place })} rows={[row]} />
              {added.length > 0 ? (
                <button aria-expanded={open === force.from} className="row-button force-choose" onClick={() => { setOpen(open === force.from ? undefined : force.from); }} type="button">{t("card.chooseUnits")}</button>
              ) : null}
              {open === force.from && added.length > 0 ? (
                <PickList
                  label={t("card.chooseUnits")}
                  rows={unitRows(scenario, state, units, orderOf).map((unit): PickRow => ({
                    detail: unit.order === undefined ? unit.detail : `${unit.detail} · ${unit.order}`,
                    id: unit.unitId,
                    onPick: () => dispatch(toggleUnitChoice(unit.unitId)),
                    pressed: picked.has(unit.unitId),
                    title: unit.name
                  }))}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** R2-R7: Recruit, one list. Each type with a −/+ stepper; what needs a building folds into one row per building. */
export function RecruitList({ scenario, session }: CardProps): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const territoryId = placeOf(session);
  const { draft, factionId, game: { state } } = session;
  if (territoryId === undefined) return <></>;
  const list = recruitList(scenario, state, factionId, territoryId, planOrders(draft.plan), (unitTypeId) => recruitQuantity(draft.plan, territoryId, unitTypeId));
  const step = (unitTypeId: (typeof list.rows)[number]["unitTypeId"], quantity: number) => dispatch(changeRecruitQuantity({ quantity, territoryId, unitTypeId }));
  return (
    <>
      <FeedbackLine scenario={scenario} session={session} />
      <Training scenario={scenario} session={session} territoryId={territoryId} />
      <PickList
        label={t("card.actionRecruit")}
        rows={[
          ...list.rows.map((row): PickRow => ({
            actions: (
              <span className="stepper">
                <button aria-disabled={row.quantity === 0 ? true : undefined} aria-label={t("card.fewerOf", { name: row.name })} className="step-button" onClick={row.quantity === 0 ? undefined : () => step(row.unitTypeId, row.quantity - 1)} type="button">{"−"}</button>
                <span aria-label={t("card.ordered", { count: row.quantity })} className="step-count" role="status">{row.quantity}</span>
                <button aria-disabled={row.reason === undefined ? undefined : true} aria-label={t("card.moreOf", { name: row.name })} className="step-button" onClick={row.reason === undefined ? () => step(row.unitTypeId, row.quantity + 1) : undefined} type="button">+</button>
              </span>
            ),
            detail: row.terms,
            id: row.unitTypeId,
            ...(row.reason === undefined ? {} : { reason: row.reason }),
            steady: true,
            title: `${row.name} · ${row.values}`
          })),
          ...list.missing.map((row): PickRow => ({ detail: row.types, id: `needs:${row.needs}`, title: row.needs }))
        ]}
      />
    </>
  );
}

/** $5, U-14: Build, by district only when there is more than one. Add queues a project; this turn's own have Remove. */
export function BuildList({ scenario, session }: CardProps): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const territoryId = placeOf(session);
  const { draft, factionId, game: { state } } = session;
  if (territoryId === undefined) return <></>;
  const groups = buildGroups(scenario, state, factionId, territoryId, planOrders(draft.plan), draft.plan.entries);
  return (
    <>
      <FeedbackLine scenario={scenario} session={session} />
      {groups.length === 0 ? <p className="card-note">{t("card.nothingToBuild")}</p> : null}
      {groups.map((group) => (
        <section className="card-section" key={group.subTerritoryId}>
          {groups.length > 1 ? <h3 className="card-heading">{group.name}</h3> : null}
          {group.underWay.length === 0 ? null : <p className="card-note">{t("card.underWay", { names: group.underWay.join(", ") })}</p>}
          <PickList
            label={groups.length > 1 ? group.name : t("card.actionBuild")}
            rows={[
              ...group.queued.map((row): PickRow => ({
                actions: <button aria-label={t("card.removeNamed", { name: row.name })} className="row-button" onClick={() => dispatch(removeFromPlan([row.key]))} type="button">{t("card.remove")}</button>,
                detail: t("card.queued"),
                id: row.key,
                title: row.name
              })),
              ...group.rows.map((row): PickRow => ({
                actions: (
                  <button
                    aria-disabled={row.reason === undefined ? undefined : true}
                    aria-label={t("card.addNamed", { name: row.name })}
                    className="row-button"
                    onClick={row.reason === undefined ? () => dispatch(queueBuildOrder({ factionId, kind: "build", project: row.project, subTerritoryId: row.subTerritoryId })) : undefined}
                    type="button"
                  >
                    {t("card.add")}
                  </button>
                ),
                detail: row.effect === undefined ? row.terms : `${row.terms} · ${row.effect}`,
                id: `${row.subTerritoryId}:${JSON.stringify(row.project)}`,
                ...(row.reason === undefined ? {} : { reason: row.reason }),
                title: row.name
              }))
            ]}
          />
        </section>
      ))}
    </>
  );
}
