import { type JSX, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Scenario, TerritoryId, UnitState } from "../engine/types";
import { useAppDispatch } from "../hooks";
import "../i18n/en/drag";
import { useT } from "../i18n/useT";
import { currentDrag, setDropHandler, subscribeDrag } from "../map/unitDrag";
import { groupFigures } from "../presentation/card/army";
import { valuesLabel } from "../presentation/card/unitCard";
import { undoDrop } from "../state/gameActions";
import { canUndoDrop, type DropUndo } from "../state/planning/dropUndo";
import type { PlanningSession } from "../state/planning";
import { type DropGroup, type DropResult, type DropVerdict, dropUnits, dropVerdict } from "../state/planning/dragOrder";
import { type MessageKey, t as translate } from "../i18n";
import { territoryName } from "../presentation/words/names";

/** What the status line says a drop did. */
export function resultText(
  scenario: Scenario,
  result: Exclude<DropResult, { readonly kind: "none" }>,
  territoryId: TerritoryId,
  words: typeof translate
): string {
  const place = territoryName(scenario, territoryId);
  if (result.kind === "given") return words("drag.given", { count: result.count, place });
  if (result.rolledBack === undefined) return result.reason ?? words("drag.outOfReach", { place });
  const { ordered, places } = result.rolledBack;
  const head = ordered > 0 ? words("drag.partial", { ordered, place, places }) : words("drag.notGiven", { place });
  return result.reason === undefined ? head : `${head} ${result.reason}`;
}

const relationWords = {
  attack: "drag.attack",
  "join-battle": "drag.join",
  mission: "drag.move",
  rebase: "drag.move",
  reinforce: "drag.move",
  withdraw: "drag.withdraw"
} as const satisfies Readonly<Record<DropGroup["offer"]["relation"], MessageKey>>;

/** What the label on the place under the pointer says: "Attack Toledo · ≈ 2:1 · 65%", or why not. */
export function verdictText(
  scenario: Scenario,
  verdict: Exclude<DropVerdict, { readonly kind: "none" }>,
  words: typeof translate
): string {
  const place = territoryName(scenario, verdict.target);
  if (verdict.kind === "refused") return verdict.reason ?? words("drag.outOfReach", { place });
  const what = words(relationWords[verdict.relation], { place });
  return verdict.odds === undefined ? what : words("drag.withOdds", { odds: verdict.odds.text, what });
}

/** How long what a drop did stays on screen. */
const statusTime = 8000;

/**
 * The planning screen's side of a drag. While units are dragged, a ghost
 * under the pointer says how many and their values ("2 units · 14-19") and what dropping them on
 * the place below would do (the move and its odds, or why not), and that place is outlined. On
 * release the order is given at once, and a status line says so, with Undo.
 */
export function DragLayer({
  scenario,
  session
}: {
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}): JSX.Element {
  const dispatch = useAppDispatch();
  const t = useT();
  const drag = useSyncExternalStore(subscribeDrag, currentDrag);
  const [status, setStatus] = useState<{ readonly text: string; readonly undo?: DropUndo }>();
  useEffect(
    () =>
      setDropHandler((unitIds, territoryId) => {
        const result = dispatch(dropUnits(unitIds, territoryId));
        if (result.kind !== "none")
          setStatus({
            text: resultText(scenario, result, territoryId, t),
            ...(result.kind === "given" ? { undo: result.undo } : {})
          });
      }),
    [dispatch, scenario, t]
  );
  // Undo only while the plan still holds what the drop gave: never over orders given since.
  const undo = status?.undo !== undefined && canUndoDrop(session.draft.plan, status.undo) ? status.undo : undefined;
  useEffect(() => {
    if (status === undefined) return undefined;
    const timer = window.setTimeout(() => {
      setStatus(undefined);
    }, statusTime);
    return () => {
      window.clearTimeout(timer);
    };
  }, [status]);

  const over = drag?.over;
  const unitIds = drag?.unitIds;
  const verdict = useMemo(
    () => (over === undefined || unitIds === undefined ? undefined : dropVerdict(scenario, session, unitIds, over)),
    [over, scenario, session, unitIds]
  );
  // The place under the pointer is outlined: as a target, or as refused.
  useEffect(() => {
    if (verdict === undefined || verdict.kind === "none") return undefined;
    const regions = [...document.querySelectorAll(`.map-region[data-territory-id="${verdict.target}"]`)];
    for (const region of regions) region.setAttribute("data-drop", verdict.kind);
    return () => {
      for (const region of regions) region.removeAttribute("data-drop");
    };
  }, [verdict]);

  const ghost = useMemo(() => {
    if (unitIds === undefined) return undefined;
    const units = unitIds.flatMap((id): UnitState[] => {
      const unit = session.game.state.units[id];
      return unit === undefined ? [] : [unit];
    });
    const figures = groupFigures(scenario, session.game.state, units);
    return t("drag.ghost", { count: units.length, values: valuesLabel(figures.attack, figures.defence) });
  }, [scenario, session.game.state, t, unitIds]);

  return (
    <>
      {drag === undefined || ghost === undefined ? null : (
        <div
          aria-hidden="true"
          className="drag-ghost"
          data-verdict={verdict?.kind}
          style={{ left: drag.x, top: drag.y }}
        >
          <span className="drag-ghost-units">{ghost}</span>
          {verdict === undefined || verdict.kind === "none" ? null : (
            <span className="drag-ghost-label">{verdictText(scenario, verdict, t)}</span>
          )}
        </div>
      )}
      <div className="drag-status" data-shown={status !== undefined} role="status">
        {status === undefined ? null : (
          <>
            <span>{status.text}</span>
            {undo === undefined ? null : (
              <button
                className="drag-undo"
                onClick={() => {
                  dispatch(undoDrop(undo));
                  setStatus({ text: t("drag.undone") });
                }}
                type="button"
              >
                {t("drag.undo")}
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
}
