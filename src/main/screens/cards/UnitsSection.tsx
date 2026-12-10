import { type JSX, type ReactNode, useEffect, useId, useRef, useSyncExternalStore } from "react";
import type { Scenario, TerritoryId, UnitId, UnitState } from "../../engine/types";
import { NatoMarker } from "../../components/NatoMarker";
import { OrderIcon } from "../../components/icons/orderIcons";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/card";
import { currentDrag, subscribeDrag } from "../../map/unitDrag";
import { glyphs } from "../../presentation/words/glyphs";
import { type StandingKind, standingShort } from "../../presentation/card/orderRows";
import { unitRows } from "../../presentation/card/unitRows";
import { type BlockView, blockView } from "../../presentation/card/unitBlock";
import { type UnitGroup, unitGroups } from "../../presentation/card/unitGroups";
import { chooseAllUnitChoices, removeFromPlan, takeBackUnitOrders, toggleUnitChoice } from "../../state/gameActions";
import { type PlanningSession, placeUnitIds, tickableUnitIds, unitBlockReason } from "../../state/planning";
import { giveGroupOrder } from "../../state/planning/groupOrder";
import { UnitDetails } from "./UnitDetails";
import { UnitList } from "./UnitList";

interface UnitsProps {
  /** The order rows under No order yet, for the ticked units (Move or attack, Withdraw, Dig in…). */
  readonly orders: ReactNode;
  /** Whether the section is open, and what to do when it opens or closes: kept by the card's owner, so it outlives a proposal's card. */
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Orders that touch the place from elsewhere, after the groups. */
  readonly others?: ReactNode;
  readonly scenario: Scenario;
  readonly session: PlanningSession;
  /** What units with no order do: said beside No order yet ("they dig in"). */
  readonly standing?: StandingKind;
  readonly territoryId: TerritoryId;
  readonly units: readonly UnitState[];
}

/** The order group under a screen point, by its `data-order-group`. */
function groupAt(x: number, y: number): string | undefined {
  if (typeof document.elementFromPoint !== "function") return undefined;
  return document.elementFromPoint(x, y)?.closest("[data-order-group]")?.getAttribute("data-order-group") ?? undefined;
}

/** One group: a slim heading (its icon, words, count and odds, then Tick all or Remove), then its unit rows. */
function Group({
  children,
  group,
  over,
  scenario,
  session,
  onRelease,
  standing,
  ticked
}: {
  readonly children?: ReactNode;
  readonly standing?: StandingKind;
  readonly group: UnitGroup;
  readonly onRelease: (unitIds: readonly UnitId[], x: number, y: number) => void;
  readonly over: boolean;
  readonly scenario: Scenario;
  readonly session: PlanningSession;
  readonly ticked: ReadonlySet<UnitId>;
}): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const headingId = useId();
  const { state } = session.game;
  const none = group.sample === undefined;
  const tickable = none ? tickableUnitIds(scenario, session) : [];
  const allTicked = tickable.length > 0 && tickable.every((id) => ticked.has(id));
  const count = group.units.length;
  // A unit whose type takes no Move order can't join a group move.
  const blocked = new Map(
    group.units.flatMap((unit) => {
      const reason = unitBlockReason(scenario, session, unit.id);
      return reason === undefined ? [] : [[unit.id, blockView(scenario, reason)] as const];
    })
  );
  const tickedHere = group.units.filter((unit) => ticked.has(unit.id)).length;
  // No order yet says how many are ticked only once one is.
  const figure = none
    ? tickedHere === 0
      ? t("card.groupWaiting", { count })
      : t("card.groupTicked", { count, ticked: tickedHere })
    : [
        t("card.groupCount", { count }),
        ...(group.how === undefined ? [] : [group.how]),
        ...(group.odds === undefined ? [] : [group.odds.text])
      ].join(` ${glyphs.dot} `);
  return (
    <section
      aria-labelledby={headingId}
      className="order-group"
      data-drop-over={over ? true : undefined}
      data-order-group={group.id}
    >
      <div className="group-heading">
        {/* Compact pass: Tick all is a tick box in the rows' own tick column, at the heading's left. */}
        {none && tickable.length > 0 ? (
          <button
            aria-label={t("card.tickAllCount", { count: tickable.length })}
            aria-pressed={allTicked}
            className="group-tick tick-all"
            onClick={() => dispatch(chooseAllUnitChoices(!allTicked))}
            title={t("card.tickAll")}
            type="button"
          >
            <span aria-hidden="true" className="unit-tick" />
          </button>
        ) : null}
        <h4 className="group-title" id={headingId}>
          {none && tickable.length > 0 ? null : <OrderIcon kind={group.icon} />}
          <span>{group.title}</span>
          {standing === undefined ? null : (
            <span className="group-standing">{` ${glyphs.dot} ${standingShort(standing)}`}</span>
          )}
          <span className="group-count" {...(group.odds === undefined ? {} : { "data-tone": group.odds.tone })}>
            {figure}
          </span>
        </h4>
        {none ? null : (
          <button
            aria-label={t("card.removeGroup", { name: group.title })}
            className="row-button group-button"
            onClick={() => dispatch(removeFromPlan(group.keys))}
            type="button"
          >
            <OrderIcon kind="remove" />
            <span>{t("card.remove")}</span>
          </button>
        )}
      </div>
      {count === 0 ? null : (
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
          draggable
          label={group.title}
          onRelease={onRelease}
          {...(none
            ? { onTick: (unitId: UnitId) => dispatch(toggleUnitChoice(unitId)) }
            : { onSwap: (unitId: UnitId) => dispatch(takeBackUnitOrders([unitId])) })}
          rows={unitRows(scenario, state, group.units, () => undefined)}
          ticked={ticked}
        />
      )}
      {children}
    </section>
  );
}

/**
 * The place's one Units section. Its units grouped by the
 * order each has: No order yet first, with Tick all and, under its units, the order rows for the
 * ticked ones; then a group per order ("Attack Aragón · 2 · ≈ 1:1 · 42%", "Replenish · 1"), each
 * with Remove. Each ordered unit has Change order, which takes its order back and ticks it in No
 * order yet; dragging a unit onto another group gives it that group's order. Every unit has its
 * details. All of it sits in one collapsible section headed by the
 * infantry marker and "Units", closed when a place's card opens. Its owner (`useOrderCard`) keeps
 * whether it is open, so it stays as the player left it while the same place is open, and opens by itself when the map ticks a unit here or drags one
 * (otherwise the player would tick or drop something they cannot see). The section is there only
 * when the place has units of the side.
 */
export function UnitsSection({
  orders,
  others,
  onOpenChange,
  open,
  scenario,
  session,
  standing,
  territoryId,
  units
}: UnitsProps): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const groups = unitGroups(scenario, session.game.state, session.factionId, units, session.draft.plan.entries);
  const ticked = new Set(placeUnitIds(session));
  const drag = useSyncExternalStore(subscribeDrag, currentDrag);
  const over = drag === undefined || drag.over !== undefined ? undefined : groupAt(drag.x, drag.y);
  // Opens by itself when a unit here is ticked, or a drag of one starts, from the map.
  const dragHere = drag !== undefined && drag.unitIds.some((id) => units.some((unit) => unit.id === id));
  const seen = useRef({ dragging: dragHere, ticked: ticked.size });
  useEffect(() => {
    const before = seen.current;
    seen.current = { dragging: dragHere, ticked: ticked.size };
    if (ticked.size > before.ticked || (dragHere && !before.dragging)) onOpenChange(true);
  }, [dragHere, onOpenChange, ticked.size]);
  const onRelease = (unitIds: readonly UnitId[], x: number, y: number): void => {
    const group = groups.find((each) => each.id === groupAt(x, y));
    if (group === undefined || unitIds.every((id) => group.units.some((unit) => unit.id === id))) return;
    dispatch(giveGroupOrder(unitIds, group.sample));
  };
  const [none, ...given] = groups as [UnitGroup, ...UnitGroup[]];
  const shared = { onRelease, scenario, session, ticked };
  return (
    <details
      className="fold units-fold"
      data-place={territoryId}
      data-section="units"
      onToggle={(event) => {
        if (event.currentTarget.open !== open) onOpenChange(event.currentTarget.open);
      }}
      open={open}
    >
      <summary className="fold-summary">
        <NatoMarker symbol="infantry" />
        <span className="fold-title">{t("card.unitsTitle")}</span>
      </summary>
      <div className="fold-body units-section">
        <div aria-label={t("card.groupsLabel")} className="order-groups" role="group">
          <Group
            {...shared}
            group={none}
            over={over === none.id}
            {...(standing === undefined || none.units.length === 0 ? {} : { standing })}
          >
            {none.units.length > 0 && ticked.size === 0 ? <p className="card-note">{t("card.tickUnits")}</p> : null}
            {orders}
          </Group>
          {given.map((group) => (
            <Group {...shared} group={group} key={group.id} over={over === group.id} />
          ))}
        </div>
        {others}
      </div>
    </details>
  );
}
