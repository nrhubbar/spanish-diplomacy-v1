import type { JSX } from "react";
import type { ActionOffer } from "../../engine/actions";
import type { Scenario, TerritoryId, UnitId } from "../../engine/types";
import { Fold } from "../../components/Fold";
import { DieChip } from "../../components/DieChip";
import { Flag } from "../../components/Flag";
import { FactTip } from "../../components/icons/factIcons";
import { OrderIcon } from "../../components/icons/orderIcons";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/card";
import "../../i18n/en/orders";
import { orderGroups, type OrderRow as GivenRow } from "../../presentation/orderList";
import {
  actionLabel,
  type Fact,
  factGrid,
  enemySides,
  groundHere,
  type OrderRow,
  orderRows,
  pieceFacts,
  placeFacts,
  type PlaceFacts,
  placeModifiers,
  type SideForces,
  standingOrderKind,
  unitOrderRows,
  unitOrderText,
  unitsHere
} from "../../presentation/placeCard";
import { dieEffects } from "../../presentation/dieEffects";
import { listNames, territoryName, unitName } from "../../presentation/text";
import { digInUnits, proposeAction, removeFromPlan, reopenOrders } from "../../state/gameSlice";
import { useCanChangeOrders } from "../online/OnlineContext";
import { defenderReach, invadeTicked, offersHere, type PlanKey, type PlanningSession, placeForces, unitKey, unitOrderOf, unitsOrdered } from "../../state/planning";
import { RoleBadge } from "../../components/RoleBadge";
import { roleOf, standingBanner, type StandingRoleKind, standingSides, type StandingSides } from "../../presentation/standingRoles";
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

/** The orders given that touch a place, each with Remove (U-15). */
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
          actions: <RemoveButton label={t("card.remove")} name={t("card.removeNamed", { name: row.title })} onRemove={() => dispatch(removeFromPlan(row.keys))} />,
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
 * Revision 2: the facts grid, two columns of icon and figure like a printed data card. Revision 3:
 * each icon is a button with its meaning (`FactTip`), and each cell that changes the roll carries
 * its die chip.
 */
function FactsGrid({ facts }: { readonly facts: readonly Fact[] }): JSX.Element {
  return (
    <dl className="fact-grid" data-section="facts">
      {facts.map((fact) => (
        <div className="fact" data-fact={fact.kind} key={`${fact.kind}:${fact.label}`}>
          <dt><FactTip kind={fact.kind} label={fact.label} note={fact.note} {...(fact.weatherId === undefined ? {} : { weatherId: fact.weatherId })} /></dt>
          <dd>
            {fact.value === "" ? null : <span className="fact-value">{fact.value}</span>}
            {fact.die === undefined ? null : <DieChip value={fact.die} />}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Revision 3 (item 4): the holder's flag and name, with no "Yours" or "Held by". */
function HolderLine({ facts, scenario }: { readonly facts: PlaceFacts; readonly scenario: Scenario }): JSX.Element {
  const faction = scenario.factions.find((each) => each.id === facts.holderFactionId);
  return <p className="card-facts card-holder">{faction === undefined ? null : <Flag faction={faction} />}<span>{facts.holder}</span></p>;
}

/**
 * Revision 3 (item 8): one other side's forces in the place as a table: its units, attack and
 * defence, where more could join from this turn and the most it could defend with; then its
 * units as small cards, each with More for its details.
 */
function SideTable({ role, scenario, session, side, territoryId }: CardProps & { readonly role?: StandingRoleKind; readonly side: SideForces; readonly territoryId: TerritoryId }): JSX.Element {
  const t = useT();
  const { state } = session.game;
  const reach = defenderReach(scenario, session, territoryId, side.factionId);
  const faction = scenario.factions.find((each) => each.id === side.factionId);
  return (
    <section className="card-section" data-side={side.factionId}>
      <table className="data-table side-table">
        <caption>{faction === undefined ? null : <Flag faction={faction} />}<span>{side.side}</span>{role === undefined ? null : <RoleBadge role={role} />}</caption>
        <tbody>
          <tr><th scope="row">{t("card.unitsColumn")}</th><td>{side.units}</td></tr>
          <tr><th scope="row">{t("card.attackColumn")}</th><td>{side.attack}</td></tr>
          <tr><th scope="row">{t("card.defenceColumn")}</th><td>{side.defence}</td></tr>
          <tr><th scope="row">{t("card.couldJoin")}</th><td>{reach.from.length === 0 ? t("card.couldJoinNone") : listNames(reach.from.map((id) => territoryName(scenario, id)))}</td></tr>
          <tr><th scope="row">{t("card.mostDefence")}</th><td>{side.defence + reach.defence}</td></tr>
        </tbody>
      </table>
      <UnitCards label={t("card.enemyUnits", { side: side.side })} scenario={scenario} session={session} units={groundHere(scenario, state, territoryId, side.factionId)} />
    </section>
  );
}

/**
 * The other sides' forces in the place: a table for each side, then its units as small cards.
 * Revision 4 (item 8): closed at first, its heading saying their units, attack-defence and the
 * most they could defend with; on contested ground (item 7) each side says whether it attacks or defends.
 */
function EnemyForces({ roles, scenario, session, territoryId }: CardProps & { readonly roles: StandingSides | undefined; readonly territoryId: TerritoryId }): JSX.Element | null {
  const t = useT();
  const { factionId, game: { state } } = session;
  const sides = enemySides(scenario, state, factionId, territoryId);
  if (sides.length === 0) return null;
  const sum = (value: (side: SideForces) => number): number => sides.reduce((total, side) => total + value(side), 0);
  const most = sum((side) => side.defence + defenderReach(scenario, session, territoryId, side.factionId).defence);
  const count = t("card.enemyCount", { count: sum((side) => side.units), most, values: t("card.attackDefence", { attack: sum((side) => side.attack), defence: sum((side) => side.defence) }) });
  return (
    <Fold count={count} icon={<OrderIcon kind="enemy" />} key={territoryId} section="enemy" title={t("card.enemyTitle")}>
      {sides.map((side) => {
        const role = roleOf(roles, side.factionId);
        return <SideTable key={side.factionId} {...(role === undefined ? {} : { role })} scenario={scenario} session={session} side={side} territoryId={territoryId} />;
      })}
    </Fold>
  );
}

/** Revision 4 (item 7): a contested place's banner: who attacks, who defends, and that it stays so each turn. */
function StandingBanner({ roles, scenario }: { readonly roles: StandingSides; readonly scenario: Scenario }): JSX.Element {
  const words = standingBanner(scenario, roles);
  return (
    <p className="standing-banner" data-section="standing">
      <OrderIcon kind="attack" />
      <span><strong>{words.text}</strong> {words.note}</span>
    </p>
  );
}

/**
 * The Recruit or Build section, when the place offers it (and contested ground has not ruled it
 * out): r2-buy's section, its lists and queue, inside the fold.
 */
function ProductionFold({ contested, kind, offer, ...props }: CardProps & {
  readonly contested: boolean;
  readonly kind: "recruit" | "build";
  readonly offer: ActionOffer | undefined;
}): JSX.Element | null {
  if (orderRows(props.scenario, offer === undefined ? [] : [offer], [], contested).length === 0) return null;
  return (
    <Fold icon={<OrderIcon kind={kind} />} section={kind} title={actionLabel(kind)}>
      {kind === "recruit" ? <RecruitSection {...props} /> : <BuildSection {...props} />}
    </Fold>
  );
}

/**
 * Revision 2: an enemy or contested place's invasion, in its own card. The combined forecast on
 * top, then a section for each territory that can send forces, its units ticked. The first unit
 * ticked starts the invasion; Give the order, at the end of the scroll, sends them all. Revision
 * 3 (item 8): what changes the die for this attack, as a table with its total.
 */
function InvadeSection({ scenario, session, territoryId }: CardProps & { readonly territoryId: TerritoryId }): JSX.Element {
  const t = useT();
  const { proposal } = session.draft.cursor;
  const view = invadeViewOf(scenario, session, territoryId);
  // Note 2: the units already ordered into the place show ticked with those ticked since; Give the order sends the latter.
  const picked = invadeTicked(scenario, session, territoryId);
  const adding = proposal?.action === "invade" ? proposal.unitIds.length : 0;
  const die = view.die ?? dieEffects(scenario, placeModifiers(scenario, session.game.state, territoryId)).effects;
  const forces = placeForces(scenario, session, territoryId);
  const total = forces.reduce((sum, force) => sum + force.unitIds.length, 0);
  const ticked = forces.reduce((sum, force) => sum + force.unitIds.filter((id) => picked.has(id)).length, 0);
  const dieTotal = die.reduce((sum, effect) => sum + effect.value, 0);
  // Revision 4 (item 8): a section of its own, open: the odds, the sending places set in under it, On the die, then Give the order.
  return (
    <Fold count={t("card.invadeTicked", { count: ticked, total })} icon={<OrderIcon kind="invade" />} key={territoryId} open section="invade" title={t("card.invadeTitle")}>
      <h3 className="visually-hidden">{view.title}</h3>
      <ForecastLines view={view} />
      <ForceFolds forces={forces} picked={picked} scenario={scenario} session={session} />
      <div className="buy-districts">
        <Fold count={<DieChip value={dieTotal} />} section="die" title={t("card.onTheDie")}>
          <DieTable effects={die} title={t("card.onTheDie")} />
        </Fold>
      </div>
      <GiveButton ordered={ticked > 0} ready={adding > 0} />
    </Fold>
  );
}

/**
 * Pattern 1, Revision 2: a place's card, one scroll of sections. Who holds it, the facts grid, the
 * enemy forces; for a place of the viewer's, its Units (each ticked for the next order, with its
 * NATO marker and its details), its Orders (a row each, for the ticked units), Recruit and Build;
 * for an enemy or contested place, its invasion. `offers` is what the place offers now (`offersHere`).
 */
export function PlaceCard({ offers, onUnitsOpenChange, scenario, session, territoryId, unitsOpen }: CardProps & { readonly offers: readonly ActionOffer[]; readonly onUnitsOpenChange: (open: boolean) => void; readonly territoryId: TerritoryId; readonly unitsOpen: boolean }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const { draft, factionId, game: { state } } = session;
  const facts = placeFacts(scenario, state, factionId, territoryId);
  const canChange = useCanChangeOrders();
  const contested = facts.contested !== undefined;
  const roles = standingSides(scenario, state, territoryId);
  const mine = unitsHere(state, factionId, territoryId);
  const offerOf = (kind: string): ActionOffer | undefined => offers.find((offer) => offer.kind === kind);
  const invading = offerOf("invade") !== undefined;
  // An invasion being assembled here holds the other orders until it is given or its units are unticked.
  const assembling = draft.cursor.proposal?.action === "invade";
  // Recruit and Build have sections of their own, and Invade its forces; Reinforce too where Invade sends them.
  const rows = orderRows(scenario, offers, ["recruit", "build", "invade", ...(invading ? ["reinforce"] : [])], contested, assembling);
  const here = new Set<string>(mine.map((unit) => unitKey(unit.id)));
  // Revision 4 (item 4): the Units section shows the orders of the units here; the rest that touch the place are listed after it.
  const given = orderGroups(scenario, state, factionId, draft.plan.entries).flatMap((group) => group.rows)
    .filter((row) => row.places.includes(territoryId) && !row.keys.every((key) => here.has(key)));
  const ordered = unitsOrdered(draft.plan, "move", "withdraw", "replenish", "disband");
  const standing = standingOrderKind(scenario, state, territoryId, mine.filter((unit) => !ordered.has(unit.id)));
  const press = (row: OrderRow): void => {
    dispatch(row.kind === "dig-in" ? digInUnits({ unitIds: row.offer.unitIds }) : proposeAction(row.kind));
  };
  const actions = <ActionRows label={t("card.ordersTitle")} rows={offerButtons(rows, press)} />;
  const production = { contested, scenario, session };
  // Sent orders are the host's: the place can be looked at, with no order controls, and one quiet line says how to give new ones.
  if (session.game.ready.includes(factionId)) return <SentPlace canChange={canChange} contested={contested} facts={facts} roles={roles} scenario={scenario} session={session} territoryId={territoryId} />;
  return (
    <div className="place-card">
      <FeedbackLine scenario={scenario} session={session} />
      {roles === undefined ? null : <StandingBanner roles={roles} scenario={scenario} />}
      <HolderLine facts={facts} scenario={scenario} />
      {contested ? <p className="card-contested">{facts.contested}</p> : null}
      <FactsGrid facts={factGrid(scenario, state, factionId, territoryId)} />
      <EnemyForces roles={roles} scenario={scenario} session={session} territoryId={territoryId} />
      {mine.length === 0 ? (rows.length === 0 && given.length === 0 ? null : (
        <Fold icon={<OrderIcon kind="orders" />} section="orders" title={t("card.ordersTitle")}>
          {actions}
          <OrdersHere rows={given} />
        </Fold>
      )) : (
        <UnitsSection
          orders={actions}
          onOpenChange={onUnitsOpenChange}
          open={unitsOpen}
          others={<OrdersHere rows={given} />}
          scenario={scenario}
          session={session}
          {...(standing === undefined ? {} : { standing })}
          territoryId={territoryId}
          units={mine}
        />
      )}
      <ProductionFold {...production} kind="recruit" offer={offerOf("recruit")} />
      <ProductionFold {...production} kind="build" offer={offerOf("build")} />
      {invading ? <InvadeSection scenario={scenario} session={session} territoryId={territoryId} /> : null}
    </div>
  );
}

/** The place after Send: its facts and the other sides' forces to read, and the way to change the orders (when the host would allow it). */
function SentPlace({ canChange, contested, facts, roles, scenario, session, territoryId }: CardProps & { readonly canChange: boolean; readonly contested: boolean; readonly facts: PlaceFacts; readonly roles: StandingSides | undefined; readonly territoryId: TerritoryId }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const { factionId, game: { state } } = session;
  return (
    <div className="place-card" data-sent="true">
      <p className="card-note" role="status">{t("orders.sentPlace")}</p>
      {canChange ? <ActionRows rows={[{ icon: "send", id: "change", label: t("orders.change"), main: true, onPress: () => { dispatch(reopenOrders()); } }]} /> : null}
      {roles === undefined ? null : <StandingBanner roles={roles} scenario={scenario} />}
      <HolderLine facts={facts} scenario={scenario} />
      {contested ? <p className="card-contested">{facts.contested}</p> : null}
      <FactsGrid facts={factGrid(scenario, state, factionId, territoryId)} />
      <EnemyForces roles={roles} scenario={scenario} session={session} territoryId={territoryId} />
    </div>
  );
}

/**
 * U2, U5: a unit's own card: what it is, its details (Revision 3, item 14: tables of its figures
 * and its effects on the die), its order with Remove, then its own order rows. Another side's
 * unit (opened from the enemy forces) shows its details only.
 */
export function UnitCard({ scenario, session, territoryId, unitId }: CardProps & { readonly territoryId: TerritoryId; readonly unitId: UnitId }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const { draft, factionId, game: { state } } = session;
  const own = state.units[unitId]?.factionId === factionId;
  const order = own ? unitOrderOf(draft.plan, unitId) : undefined;
  const rows = own ? unitOrderRows(scenario, state, unitId, offersHere(scenario, session)) : [];
  const said = unitOrderText(scenario, order);
  return (
    <div className="place-card">
      <FeedbackLine scenario={scenario} session={session} />
      <p className="card-facts">{pieceFacts(scenario, state, unitId, territoryId)}</p>
      <UnitDetails scenario={scenario} session={session} unitId={unitId} />
      {said === undefined ? null : (
        <PickList
          label={t("card.ordersHere")}
          rows={[{
            actions: <RemoveButton label={t("card.remove")} name={t("card.removeNamed", { name: unitName(scenario, unitId) })} onRemove={() => dispatch(removeFromPlan([`unit:${unitId}`]))} />,
            id: unitId,
            title: said
          }]}
        />
      )}
      <ActionRows label={t("card.ordersTitle")} rows={offerButtons(rows, (row) => dispatch(proposeAction(row.kind)))} />
    </div>
  );
}
