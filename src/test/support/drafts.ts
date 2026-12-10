import type {
  AirMissionOrder,
  BuildOrder,
  DisbandOrder,
  MoveOrder,
  RecruitOrder,
  ReplenishOrder,
  SackOrder,
  SubTerritoryId,
  TerritoryId,
  UnitId,
  WithdrawOrder
} from "../../main/engine/types";
import type { Feedback } from "../../main/presentation/orders/feedback";
import {
  type Cursor,
  type Draft,
  type OrderStage,
  ordersOfKind,
  planFromOrders,
  type PlanningSession,
  type Proposal,
  selectedAircraftOf,
  selectedTerritoryOf,
  selectedUnitIdsOf,
  stageOf
} from "../../main/state/planning";

/**
 * A draft described by the fields it had before the plan and cursor were split (orders by kind, a selection and an
 * order stage), for tests that build or read one that way. `draftOf` builds the plan and cursor;
 * `shapeOf` reads them back.
 */
export interface DraftShape {
  readonly airOrders?: readonly (AirMissionOrder | SackOrder)[] | undefined;
  readonly builds?: readonly BuildOrder[] | undefined;
  /** A draft already in the new shape is not a shape: pass it whole. */
  readonly cursor?: never;
  readonly disbands?: readonly DisbandOrder[] | undefined;
  readonly feedback?: Feedback | undefined;
  readonly focusedSubTerritoryId?: SubTerritoryId | undefined;
  readonly orders?: readonly (MoveOrder | WithdrawOrder)[] | undefined;
  readonly plan?: never;
  readonly recruits?: readonly RecruitOrder[] | undefined;
  readonly replenishments?: readonly ReplenishOrder[] | undefined;
  readonly selectedAircraftId?: UnitId | undefined;
  readonly selectedTerritoryId?: TerritoryId | undefined;
  readonly selectedUnitIds?: readonly UnitId[] | undefined;
  readonly stage?: OrderStage | undefined;
}

function proposalOf({
  selectedAircraftId,
  selectedTerritoryId,
  selectedUnitIds = [],
  stage
}: DraftShape): Proposal | undefined {
  if (stage === undefined) return undefined;
  if (stage.step === "choose-target") {
    const target =
      stage.territoryId === undefined ? {} : { target: { kind: "territory", territoryId: stage.territoryId } as const };
    return {
      action: stage.mission,
      subject: { kind: "unit", unitId: selectedAircraftId ?? ("" as UnitId) },
      unitIds: selectedAircraftId === undefined ? [] : [selectedAircraftId],
      ...target
    };
  }
  return {
    action: stage.orderKind,
    subject: { kind: "place", territoryId: selectedTerritoryId ?? ("" as TerritoryId) },
    unitIds: selectedUnitIds
  };
}

/** The draft with these orders (in the order a save sent them before) and this selection. */
export function draftOf(shape: DraftShape = {}): Draft {
  const {
    airOrders = [],
    builds = [],
    disbands = [],
    feedback,
    focusedSubTerritoryId,
    orders = [],
    recruits = [],
    replenishments = [],
    selectedAircraftId,
    selectedTerritoryId,
    selectedUnitIds
  } = shape;
  const proposal = proposalOf(shape);
  const subject =
    selectedAircraftId !== undefined
      ? ({ kind: "unit", unitId: selectedAircraftId } as const)
      : selectedTerritoryId === undefined
        ? undefined
        : ({ kind: "place", territoryId: selectedTerritoryId } as const);
  const cursor: Cursor = {
    ...(subject === undefined ? {} : { subject }),
    ...(selectedUnitIds === undefined ? {} : { chosenUnitIds: selectedUnitIds }),
    ...(focusedSubTerritoryId === undefined ? {} : { districtId: focusedSubTerritoryId }),
    ...(proposal === undefined ? {} : { proposal })
  };
  return {
    cursor,
    ...(feedback === undefined ? {} : { feedback }),
    plan: planFromOrders([...orders, ...disbands, ...replenishments, ...recruits, ...builds, ...airOrders])
  };
}

/**
 * The draft read back as a draft before the plan and cursor held it: its orders and selection always,
 * anything else only when there is something in it.
 */
export function compactShapeOf(session: PlanningSession): Partial<ReturnType<typeof shapeOf>> {
  const shape = shapeOf(session);
  return Object.fromEntries(
    Object.entries(shape).filter(
      ([key, value]) =>
        key === "orders" ||
        key === "selectedUnitIds" ||
        (value !== undefined && !(Array.isArray(value) && value.length === 0))
    )
  );
}

/** A draft as it is, or built from its shape. */
export function toDraft(value: Draft | DraftShape): Draft {
  return value.plan === undefined ? draftOf(value) : value;
}

/** The draft read back by the fields it had before the split. Every list is there, empty or not. */
export function shapeOf(session: PlanningSession) {
  const { draft } = session;
  const { plan } = draft;
  return {
    airOrders: ordersOfKind(plan, "air-mission", "sack"),
    builds: ordersOfKind(plan, "build"),
    disbands: ordersOfKind(plan, "disband"),
    feedback: draft.feedback,
    focusedSubTerritoryId: draft.cursor.districtId,
    orders: ordersOfKind(plan, "move", "withdraw"),
    recruits: ordersOfKind(plan, "recruit"),
    replenishments: ordersOfKind(plan, "replenish"),
    selectedAircraftId: selectedAircraftOf(draft),
    selectedTerritoryId: selectedTerritoryOf(session),
    selectedUnitIds: selectedUnitIdsOf(session),
    stage: stageOf(draft)
  };
}
