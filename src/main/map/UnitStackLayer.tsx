import { type JSX, useId } from "react";
import type { TerritoryId, UnitId } from "../engine/types";
import type { MapPoint } from "../scenarios/loader";
import { UnitCard } from "../components/UnitCard";
import { cardWords, type UnitCardView } from "../presentation/card/unitCard";
import type { ScreenRect } from "./placement";
import type { OpenStack, StackUnit } from "./stacks";
import { pressUnits } from "./unitDrag";

/** An opened stack's column on screen, and its leader line from the place. */
export interface ColumnOnScreen {
  readonly box: ScreenRect;
  readonly leader: { readonly from: MapPoint; readonly to: MapPoint };
}

interface UnitStackLayerProps {
  /** Where each opened stack's column sits on screen (`stackColumns`). */
  readonly columns: ReadonlyMap<TerritoryId, ColumnOnScreen>;
  /** What each unit's card prints. */
  readonly card: (unitId: UnitId) => UnitCardView | undefined;
  /** The group's spoken name: "Units in Madrid". */
  readonly describe: (territoryId: TerritoryId) => string;
  /** How a card that can be dragged is used, spoken with it. */
  readonly hint: string;
  /** A unit's spoken name. */
  readonly name: (unitId: UnitId) => string;
  readonly stacks: readonly OpenStack[];
}

/**
 * A tapped stack opens on the map into one column of small unit cards
 * beside its place, joined to it by a leader line, the viewer's side first. The units selected for
 * the next order glow. The viewer's own are buttons that tick or untick them as their rows in the
 * card do (the map's click reads `data-unit-id`), and can be dragged onto a place: a
 * ticked one takes every ticked unit with it. The others are pictures, part of their place.
 */
export function UnitStackLayer({
  card,
  columns,
  describe,
  hint,
  name,
  stacks
}: UnitStackLayerProps): JSX.Element | null {
  const hintId = useId();
  if (stacks.length === 0) return null;
  const ticked = (): readonly UnitId[] =>
    stacks.flatMap((stack) =>
      stack.sides.flatMap((side) =>
        side.units.filter((unit) => unit.selected && unit.toggleable).map((unit) => unit.unitId)
      )
    );
  const drawn = stacks.flatMap((stack) => {
    const column = columns.get(stack.territoryId);
    return column === undefined ? [] : [{ column, stack }];
  });
  // A unit's spoken name starts with what its card prints, so a voice can name it by what it sees.
  const spoken = (unitId: UnitId): string => {
    const view = card(unitId);
    return view === undefined ? name(unitId) : `${cardWords(view)}, ${name(unitId)}`;
  };
  const face = (unit: StackUnit): JSX.Element | null => {
    const view = card(unit.unitId);
    return view === undefined ? null : <UnitCard ticked={unit.selected} view={view} />;
  };
  return (
    <div className="unit-stack-layer">
      <span className="visually-hidden" id={hintId}>
        {hint}
      </span>
      <svg aria-hidden="true" className="unit-stack-leaders">
        {drawn.map(({ column, stack }) => (
          <g key={stack.territoryId}>
            <circle cx={column.leader.from.x} cy={column.leader.from.y} r={3} />
            <line x1={column.leader.from.x} x2={column.leader.to.x} y1={column.leader.from.y} y2={column.leader.to.y} />
          </g>
        ))}
      </svg>
      {drawn.map(({ column, stack }) => (
        <div
          aria-label={describe(stack.territoryId)}
          className="unit-stack"
          data-territory-id={stack.territoryId}
          key={stack.territoryId}
          role="group"
          style={{ left: column.box.x, top: column.box.y, width: column.box.width }}
        >
          {stack.sides.flatMap((side) =>
            side.units.map((unit) =>
              unit.toggleable ? (
                <button
                  aria-describedby={hintId}
                  aria-label={spoken(unit.unitId)}
                  aria-pressed={unit.selected}
                  className="unit-stack-unit"
                  data-faction-id={side.factionId}
                  data-selected={unit.selected}
                  data-unit-id={unit.unitId}
                  key={unit.unitId}
                  onPointerDown={(event) => {
                    pressUnits(event, () => (unit.selected ? ticked() : [unit.unitId]));
                  }}
                  type="button"
                >
                  {face(unit)}
                </button>
              ) : (
                <span
                  aria-label={spoken(unit.unitId)}
                  className="unit-stack-unit"
                  data-faction-id={side.factionId}
                  data-selected={unit.selected}
                  key={unit.unitId}
                  role="img"
                >
                  {face(unit)}
                </span>
              )
            )
          )}
        </div>
      ))}
    </div>
  );
}
