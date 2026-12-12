import { type JSX, useState } from "react";
import type { ForceOffer, TargetOffer } from "../../engine/actions";
import { placeIds } from "../../engine/lookup";
import type { Refusal, Scenario, TerritoryId, UnitId } from "../../engine/types";
import { Fold } from "../../components/Fold";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/card";
import { type ForecastView, routeHow, routeName, type TargetRow } from "../../presentation/orders/forecast";
import { forcesText } from "../../presentation/card/forces";
import { unitRows } from "../../presentation/card/unitRows";
import { refusalText } from "../../presentation/words/refusals";
import { type BlockView, blockKindOf, blockView } from "../../presentation/card/unitBlock";
import { territoryName } from "../../presentation/words/names";
import { chooseProposalTarget, giveProposal, toggleProposalForce, toggleUnitChoice } from "../../state/gameActions";
import {
  forceBlocks,
  offerFor,
  placeOf,
  type PlanningSession,
  proposalForces,
  proposalMission,
  proposalTargets,
  unitOrderOf
} from "../../state/planning";
import { OrderIcon } from "../../components/icons/orderIcons";
import { ActionRow, type RowButton } from "./ActionRows";
import { FeedbackLine } from "./FeedbackLine";
import { PickList, type PickRow } from "./PickList";
import { UnitDetails } from "./UnitDetails";
import { UnitList } from "./UnitList";

interface CardProps {
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}

/** A target row's icon, by what going there is. */
const relationIcons: Readonly<Record<TargetOffer["relation"], string>> = {
  attack: "attack",
  "join-battle": "attack",
  mission: "patrol",
  rebase: "rebase",
  reinforce: "move",
  withdraw: "withdraw"
};

/**
 * A target list. Each row has the number of its pin on the map, its icon and its odds.
 * A tap gives the order at once; a target with more than one route has a
 * Change route button under its row, whose routes give the order by that route.
 */
export function TargetList({
  label,
  rows,
  scenario,
  session
}: CardProps & { readonly label: string; readonly rows: readonly TargetRow[] }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const [routing, setRouting] = useState<string | undefined>(undefined);
  const offers = proposalTargets(scenario, session);
  const mission = proposalMission(session.draft.cursor.proposal);
  return (
    <>
      <FeedbackLine scenario={scenario} session={session} />
      {rows.length === 0 ? (
        <p className="card-note">{t("card.noTargets")}</p>
      ) : (
        <PickList
          label={label}
          rows={rows.map((row): PickRow => {
            const id = `${row.target.kind}:${row.target.kind === "territory" ? row.target.territoryId : row.target.subTerritoryId}`;
            const routes = row.reason === undefined ? (offerFor(offers, row.target)?.routes ?? []) : [];
            const open = routing === id;
            return {
              detail: [row.what, ...(row.how === undefined ? [] : [row.how])].filter((part) => part !== "").join(" · "),
              ...(routes.length > 1
                ? {
                    extra: (
                      <>
                        <button
                          aria-expanded={open}
                          aria-label={t("card.routeOf", { place: row.name })}
                          className="row-button route-toggle"
                          onClick={() => {
                            setRouting(open ? undefined : id);
                          }}
                          type="button"
                        >
                          <OrderIcon kind="route" />
                          <span>{t("card.route")}</span>
                        </button>
                        {open ? (
                          <PickList
                            label={t("card.routeOf", { place: row.name })}
                            rows={routes.map((route, index): PickRow => ({
                              icon: "route",
                              id: String(index),
                              onPick: () => {
                                dispatch(chooseProposalTarget(row.target, index));
                                setRouting(undefined);
                              },
                              title: routeName(scenario, route)
                            }))}
                          />
                        ) : null}
                      </>
                    )
                  }
                : {}),
              icon: row.relation === "mission" ? (mission ?? relationIcons.mission) : relationIcons[row.relation],
              id,
              number: row.number,
              ...(row.odds === undefined ? {} : { odds: row.odds }),
              onPick: () => dispatch(chooseProposalTarget(row.target)),
              ...(row.reason === undefined ? {} : { reason: row.reason }),
              title: row.name
            };
          })}
        />
      )}
    </>
  );
}

/** The forecast's odds, large, then a line for each fact. */
export function ForecastLines({ view }: { readonly view: ForecastView }): JSX.Element {
  return (
    <>
      {view.odds === undefined ? null : (
        <p className="forecast-odds" data-tone={view.odds.tone}>
          {view.odds.text}
        </p>
      )}
      <ul className="forecast-lines plain-list">
        {view.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </>
  );
}

/** The forecast of an order with no target to tap (Disband, Sack): what it does and costs. */
export function Forecast({ scenario, session, view }: CardProps & { readonly view: ForecastView }): JSX.Element {
  return (
    <div className="forecast">
      <FeedbackLine scenario={scenario} session={session} />
      <ForecastLines view={view} />
    </div>
  );
}

/**
 * Give the order, a normal-size button at the end of the card's scroll, not
 * a sticky footer; greyed with its reason until something is ticked.
 */
export function GiveButton({
  ready = true,
  ordered = false
}: {
  readonly ordered?: boolean;
  readonly ready?: boolean;
}): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const give: RowButton = {
    icon: "give",
    id: "give",
    label: t("card.giveOrder"),
    onPress: () => dispatch(giveProposal())
  };
  return (
    <div className="forecast-actions">
      <ActionRow row={ready ? give : { ...give, reason: t(ordered ? "card.nothingNew" : "card.nothingAdded") }} />
    </div>
  );
}

/**
 * The forces of Invade and Reinforce, a section for each territory that can
 * send them, numbered as its pin, "From Cantabria", with how many are ticked. Inside: what they
 * are and how they go, Add or Remove for all of them, and each unit with its tick.
 * every section starts closed, set in under its parent like Build's districts.
 */
export function ForceFolds({
  forces,
  picked,
  scenario,
  session,
  target
}: CardProps & {
  readonly forces: readonly ForceOffer[];
  readonly picked: ReadonlySet<UnitId>;
  readonly target?: TerritoryId;
}): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const {
    draft,
    game: { state }
  } = session;
  const orderOf = (unitId: UnitId) => unitOrderOf(draft.plan, unitId);
  // The units a force leaves out stay in its rows, greyed with why; a
  // place whose trains are full has a section too, with all its units greyed, so the player sees why.
  const refusals = target === undefined ? new Map<UnitId, Refusal>() : forceBlocks(scenario, session, target);
  const blockedHere = (from: TerritoryId): readonly UnitId[] =>
    [...refusals.keys()].filter((id) => state.units[id]?.territoryId === from);
  const sections = placeIds(scenario).flatMap((id) => {
    const force = forces.find((each) => each.from === id);
    const left = blockedHere(id);
    return force !== undefined || left.some((unitId) => blockKindOf(refusals.get(unitId) as Refusal) === "rail")
      ? [{ blocked: left, force, from: id }]
      : [];
  });
  if (sections.length === 0) return <p className="card-note">{t("card.noForces")}</p>;
  const blocked = new Map([...refusals].map(([unitId, refusal]) => [unitId, blockView(scenario, refusal)] as const));
  return (
    <div className="force-folds buy-districts">
      {sections.map(({ blocked: left, force, from }, index) => {
        const joining = (force?.unitIds ?? []).flatMap((id) => state.units[id] ?? []);
        const rows = [...joining, ...left.flatMap((id) => state.units[id] ?? [])];
        const added = joining.filter((unit) => picked.has(unit.id));
        const place = territoryName(scenario, from);
        const how = routeHow(scenario, force?.routes[0]);
        const reason =
          force === undefined || force.availability.ok ? undefined : refusalText(scenario, force.availability.refusal);
        const sent = added.length > 0;
        return (
          <Fold
            count={t("card.invadeTicked", { count: added.length, total: joining.length })}
            icon={
              <span aria-hidden="true" className="pick-number">
                {index + 1}
              </span>
            }
            key={from}
            section="force"
            title={t("card.forceFrom", { place })}
          >
            {force === undefined ? null : (
              <p className="card-note">
                {[forcesText(scenario, state, sent ? added : joining), ...(how === undefined ? [] : [how])].join(" · ")}
              </p>
            )}
            {force === undefined ? null : (
              <ActionRow
                row={{
                  icon: sent ? "remove" : "add",
                  id: from,
                  label: sent ? t("card.remove") : t("card.add"),
                  name: sent ? t("card.removeNamed", { name: place }) : t("card.addNamed", { name: place }),
                  onPress: () => dispatch(toggleProposalForce(from)),
                  pressed: sent,
                  ...(reason === undefined ? {} : { reason })
                }}
              />
            )}
            <UnitList
              blocked={blocked}
              details={(unitId) => (
                <UnitDetails
                  {...(blocked.has(unitId) ? { block: blocked.get(unitId) as BlockView } : {})}
                  scenario={scenario}
                  session={session}
                  unitId={unitId}
                />
              )}
              label={t("card.forceFrom", { place })}
              {...(reason === undefined ? { onTick: (unitId: UnitId) => dispatch(toggleUnitChoice(unitId)) } : {})}
              rows={unitRows(scenario, state, rows, orderOf)}
              ticked={picked}
            />
          </Fold>
        );
      })}
    </div>
  );
}

/** Reinforce, target first. The combined forecast, the forces that can reach the place, then Give the order. */
export function ForcesList({
  picked,
  scenario,
  session,
  view
}: CardProps & { readonly picked: readonly UnitId[]; readonly view: ForecastView }): JSX.Element {
  const target = placeOf(session);
  return (
    <div className="forces">
      <Forecast scenario={scenario} session={session} view={view} />
      <ForceFolds
        forces={proposalForces(scenario, session)}
        picked={new Set(picked)}
        scenario={scenario}
        session={session}
        {...(target === undefined ? {} : { target })}
      />
      <GiveButton ready={picked.length > 0} />
    </div>
  );
}
