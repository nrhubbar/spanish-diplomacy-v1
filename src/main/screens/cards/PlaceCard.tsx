import type { JSX } from "react";
import type { ActionOffer } from "../../engine/actions";
import { isSeaZone } from "../../engine/lookup";
import type { Scenario, TerritoryId, UnitId } from "../../engine/types";
import { Fold } from "../../components/Fold";
import { DieChip } from "../../components/DieChip";
import { Flag } from "../../components/Flag";
import { FactTip } from "../../components/icons/factIcons";
import { OrderIcon } from "../../components/icons/orderIcons";
import { RoleBadge } from "../../components/RoleBadge";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/card";
import "../../i18n/en/orders";
import type { OrderRow as GivenRow } from "../../presentation/orders/orderList";
import { actionLabel, type OrderRow } from "../../presentation/card/orderRows";
import type { Fact, PlaceFacts } from "../../presentation/card/placeFacts";
import type {
  EnemyForcesView,
  EnemySideView,
  InvasionView,
  PlaceCardView
} from "../../presentation/card/placeCardView";
import { digInUnits, proposeAction, removeFromPlan, reopenOrders } from "../../state/gameActions";
import { useCanChangeOrders } from "../online/OnlineContext";
import { type PlanKey, type PlanningSession, pieceCardView, placeCardView } from "../../state/planning";
import { ActionRows, offerButtons } from "./ActionRows";
import { FeedbackLine } from "./FeedbackLine";
import { PickList, type PickRow, RemoveButton } from "./PickList";
import { BuildSection } from "./BuildSection";
import { ForceFolds, ForecastLines, GiveButton } from "./ProposalCards";
import { invadeViewOf } from "./proposalViews";
import { RecruitSection } from "./RecruitSection";
import { DieTable, UnitCards, UnitDetails } from "./UnitDetails";
import { UnitsSection } from "./UnitsSection";

interface CardProps {
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}

/** The orders given that touch a place, each with Remove. */
function OrdersHere({ rows }: { readonly rows: readonly GivenRow<PlanKey>[] }): JSX.Element | null {
  const t = useT();
  const dispatch = useAppDispatch();
  if (rows.length === 0) return null;
  return (
    <section className="card-section">
      <h3 className="card-heading">{t("card.ordersHere")}</h3>
      <PickList
        label={t("card.ordersHere")}
        rows={rows.map((row): PickRow => ({
          actions: (
            <RemoveButton
              label={t("card.remove")}
              name={t("card.removeNamed", { name: row.title })}
              onRemove={() => dispatch(removeFromPlan(row.keys))}
            />
          ),
          detail: row.detail,
          id: row.id,
          ...(row.odds === undefined ? {} : { odds: row.odds }),
          title: row.title
        }))}
      />
    </section>
  );
}

/**
 * The facts grid, two columns of icon and figure like a printed data card.
 * each icon is a button with its meaning (`FactTip`), and each cell that changes the roll carries
 * its die chip.
 */
function FactsGrid({ facts }: { readonly facts: readonly Fact[] }): JSX.Element {
  return (
    <dl className="fact-grid" data-section="facts">
      {facts.map((fact) => (
        <div className="fact" data-fact={fact.kind} key={`${fact.kind}:${fact.label}`}>
          <dt>
            <FactTip
              kind={fact.kind}
              label={fact.label}
              note={fact.note}
              {...(fact.weatherId === undefined ? {} : { weatherId: fact.weatherId })}
            />
          </dt>
          <dd>
            {fact.value === "" ? null : <span className="fact-value">{fact.value}</span>}
            {fact.die === undefined ? null : <DieChip value={fact.die} />}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The holder's flag and name, with no "Yours" or "Held by". */
function HolderLine({ facts, scenario }: { readonly facts: PlaceFacts; readonly scenario: Scenario }): JSX.Element {
  const faction = scenario.factions.find((each) => each.id === facts.holderFactionId);
  return (
    <p className="card-facts card-holder">
      {faction === undefined ? null : <Flag faction={faction} />}
      <span>{facts.holder}</span>
    </p>
  );
}

/**
 * One other side's forces in the place as a table: its units, attack and
 * defence, where more could join from this turn and the most it could defend with; then its
 * units as small cards, each with More for its details.
 */
function SideTable({ scenario, session, side }: CardProps & { readonly side: EnemySideView }): JSX.Element {
  const t = useT();
  const faction = scenario.factions.find((each) => each.id === side.factionId);
  return (
    <section className="card-section" data-side={side.factionId}>
      <table className="data-table side-table">
        <caption>
          {faction === undefined ? null : <Flag faction={faction} />}
          <span>{side.side}</span>
          {side.role === undefined ? null : <RoleBadge role={side.role} />}
        </caption>
        <tbody>
          {side.units === 0 && side.ships > 0 ? null : (
            <tr>
              <th scope="row">{t("card.unitsColumn")}</th>
              <td>{side.units}</td>
            </tr>
          )}
          {side.ships === 0 ? null : (
            <tr>
              <th scope="row">{t("card.shipsColumn")}</th>
              <td>{side.ships}</td>
            </tr>
          )}
          <tr>
            <th scope="row">{t("card.attackColumn")}</th>
            <td>{side.attack}</td>
          </tr>
          <tr>
            <th scope="row">{t("card.defenceColumn")}</th>
            <td>{side.defence}</td>
          </tr>
          <tr>
            <th scope="row">{t("card.couldJoin")}</th>
            <td>{side.couldJoin}</td>
          </tr>
          <tr>
            <th scope="row">{t("card.mostDefence")}</th>
            <td>{side.mostDefence}</td>
          </tr>
        </tbody>
      </table>
      <UnitCards label={side.unitsLabel} scenario={scenario} session={session} units={side.unitList} />
    </section>
  );
}

/**
 * The other sides' forces in the place: a table for each side, then its units as small cards.
 * Closed at first, its heading saying their units, attack-defence and the
 * most they could defend with; on contested ground each side says whether it attacks or defends.
 */
function EnemyForces({
  enemy,
  territoryId,
  ...props
}: CardProps & { readonly enemy: EnemyForcesView | undefined; readonly territoryId: TerritoryId }): JSX.Element | null {
  const t = useT();
  if (enemy === undefined) return null;
  return (
    // Keyed by the place, so another place's forces open closed.
    <Fold
      count={enemy.count}
      icon={<OrderIcon kind="enemy" />}
      key={territoryId}
      section="enemy"
      title={t(isSeaZone(props.scenario, territoryId) ? "card.enemyTitleSea" : "card.enemyTitle")}
    >
      {enemy.sides.map((side) => (
        <SideTable key={side.factionId} {...props} side={side} />
      ))}
    </Fold>
  );
}

/** A contested place's banner: who attacks, who defends, and that it stays so each turn. */
function StandingBanner({ standing }: { readonly standing: PlaceCardView["standing"] }): JSX.Element | null {
  if (standing === undefined) return null;
  return (
    <p className="standing-banner" data-section="standing">
      <OrderIcon kind="attack" />
      <span>
        <strong>{standing.text}</strong> {standing.note}
      </span>
    </p>
  );
}

/** The Recruit or Build section, its lists and queue, inside the fold. */
function ProductionFold({ kind, ...props }: CardProps & { readonly kind: "recruit" | "build" }): JSX.Element {
  return (
    <Fold icon={<OrderIcon kind={kind} />} section={kind} title={actionLabel(kind)}>
      {kind === "recruit" ? <RecruitSection {...props} /> : <BuildSection {...props} />}
    </Fold>
  );
}

/**
 * An enemy or contested place's invasion, in its own card. The combined forecast on
 * top, then a section for each territory that can send forces, its units ticked. The first unit
 * ticked starts the invasion; Give the order, at the end of the scroll, sends them all. What changes the die for this attack, as a table with its total.
 */
function InvadeSection({
  invasion,
  scenario,
  session,
  territoryId
}: CardProps & { readonly invasion: InvasionView; readonly territoryId: TerritoryId }): JSX.Element {
  const t = useT();
  const view = invadeViewOf(scenario, session, territoryId);
  const die = view.die ?? invasion.placeDie;
  const dieTotal = die.reduce((sum, effect) => sum + effect.value, 0);
  // A section of its own, open: the odds, the sending places set in under it, On the die, then Give the order.
  return (
    <Fold
      count={invasion.count}
      icon={<OrderIcon kind="invade" />}
      key={territoryId}
      open
      section="invade"
      title={t("card.invadeTitle")}
    >
      <h3 className="visually-hidden">{view.title}</h3>
      <ForecastLines view={view} />
      <ForceFolds
        forces={invasion.forces}
        picked={invasion.picked}
        scenario={scenario}
        session={session}
        target={territoryId}
      />
      <div className="buy-districts">
        <Fold count={<DieChip value={dieTotal} />} section="die" title={t("card.onTheDie")}>
          <DieTable effects={die} title={t("card.onTheDie")} />
        </Fold>
      </div>
      <GiveButton ordered={invasion.ticked > 0} ready={invasion.adding > 0} />
    </Fold>
  );
}

/** What every place card shows on top: the standing battle, the holder, the contested line, the facts and the other sides. */
function PlaceTop({ card, ...props }: CardProps & { readonly card: PlaceCardView }): JSX.Element {
  return (
    <>
      <StandingBanner standing={card.standing} />
      {card.sea ? null : <HolderLine facts={card.facts} scenario={props.scenario} />}
      {card.facts.contested === undefined ? null : <p className="card-contested">{card.facts.contested}</p>}
      <FactsGrid facts={card.grid} />
      <EnemyForces enemy={card.enemy} territoryId={card.territoryId} {...props} />
    </>
  );
}

/**
 * A place's card, one scroll of sections. Who holds it, the facts grid, the
 * enemy forces; for a place of the viewer's, its Units (each ticked for the next order, with its
 * NATO marker and its details), its Orders (a row each, for the ticked units), Recruit and Build;
 * for an enemy or contested place, its invasion. `offers` is what the place offers now (`offersHere`).
 */
export function PlaceCard({
  offers,
  onUnitsOpenChange,
  scenario,
  session,
  territoryId,
  unitsOpen
}: CardProps & {
  readonly offers: readonly ActionOffer[];
  readonly onUnitsOpenChange: (open: boolean) => void;
  readonly territoryId: TerritoryId;
  readonly unitsOpen: boolean;
}): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const canChange = useCanChangeOrders();
  const card = placeCardView(scenario, session, territoryId, offers);
  const props = { scenario, session };
  // Sent orders are the host's: the place can be looked at, with no order controls, and one quiet line says how to give new ones.
  if (card.sent) return <SentPlace canChange={canChange} card={card} {...props} />;
  const press = (row: OrderRow): void => {
    dispatch(row.kind === "dig-in" ? digInUnits({ unitIds: row.offer.unitIds }) : proposeAction(row.kind));
  };
  const actions = <ActionRows label={t("card.ordersTitle")} rows={offerButtons(card.rows, press)} />;
  return (
    <div className="place-card">
      <FeedbackLine {...props} />
      <PlaceTop card={card} {...props} />
      {card.units.length === 0 ? (
        card.rows.length === 0 && card.ordersHere.length === 0 ? null : (
          <Fold icon={<OrderIcon kind="orders" />} section="orders" title={t("card.ordersTitle")}>
            {actions}
            <OrdersHere rows={card.ordersHere} />
          </Fold>
        )
      ) : (
        <UnitsSection
          orders={actions}
          onOpenChange={onUnitsOpenChange}
          open={unitsOpen}
          others={<OrdersHere rows={card.ordersHere} />}
          {...props}
          {...(card.standingKind === undefined ? {} : { standing: card.standingKind })}
          territoryId={territoryId}
          units={card.units}
        />
      )}
      {card.production.map((kind) => (
        <ProductionFold key={kind} kind={kind} {...props} />
      ))}
      {card.invasion === undefined ? null : (
        <InvadeSection invasion={card.invasion} territoryId={territoryId} {...props} />
      )}
    </div>
  );
}

/** The place after Send: its facts and the other sides' forces to read, and the way to change the orders (when the host would allow it). */
function SentPlace({
  canChange,
  card,
  ...props
}: CardProps & { readonly canChange: boolean; readonly card: PlaceCardView }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  return (
    <div className="place-card" data-sent="true">
      <p className="card-note" role="status">
        {t("orders.sentPlace")}
      </p>
      {canChange ? (
        <ActionRows
          rows={[
            {
              icon: "send",
              id: "change",
              label: t("orders.change"),
              main: true,
              onPress: () => {
                dispatch(reopenOrders());
              }
            }
          ]}
        />
      ) : null}
      <PlaceTop card={card} {...props} />
    </div>
  );
}

/**
 * A unit's own card: what it is, its details (tables of its figures
 * and its effects on the die), its order with Remove, then its own order rows. Another side's
 * unit (opened from the enemy forces) shows its details only.
 */
export function UnitCard({
  scenario,
  session,
  territoryId,
  unitId
}: CardProps & { readonly territoryId: TerritoryId; readonly unitId: UnitId }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const card = pieceCardView(scenario, session, territoryId, unitId);
  const { order } = card;
  return (
    <div className="place-card">
      <FeedbackLine scenario={scenario} session={session} />
      <p className="card-facts">{card.facts}</p>
      <UnitDetails scenario={scenario} session={session} unitId={unitId} />
      {order === undefined ? null : (
        <PickList
          label={t("card.ordersHere")}
          rows={[
            {
              actions: (
                <RemoveButton
                  label={t("card.remove")}
                  name={t("card.removeNamed", { name: order.name })}
                  onRemove={() => dispatch(removeFromPlan([order.key]))}
                />
              ),
              id: unitId,
              title: order.text
            }
          ]}
        />
      )}
      <ActionRows
        label={t("card.ordersTitle")}
        rows={offerButtons(card.rows, (row) => dispatch(proposeAction(row.kind)))}
      />
    </div>
  );
}
