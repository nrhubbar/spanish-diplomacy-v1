import { type JSX, lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import type { ItemId } from "../../engine/types";
import { useSession } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/manifestScreen";
import { planOrders } from "../../state/planning";
import type { WorldSlotProps } from "../shell/WorldTabs";
import type { ManifestContext } from "./context";
import { DetailPanel } from "./DetailPanel";
import { ManifestList } from "./ManifestList";
import { manifestModel } from "./model";
import { selectManifestItem, useSelection } from "./selection";
import { SlotChips } from "./SlotChips";
import { chooseViewMode, useViewMode } from "./viewMode";

// The drawing library is a chunk of its own, fetched only when the tree is first shown.
const ManifestTree = lazy(() => import("./ManifestTree"));

/** Whether the pane is too small for the tree and the whole panel together: a narrow phone, or Large text. */
const constrained = (): boolean => (typeof window.matchMedia === "function" && window.matchMedia("(max-width: 339px)").matches) || document.documentElement.dataset["size"] === "large";

/** The turn the screen last showed. */
let lastTurn: number | undefined;

const views = [{ label: "manifestScreen.viewTree", view: "tree" }, { label: "manifestScreen.viewList", view: "list" }] as const;

/**
 * The Manifest tab: the slots, then the items as a tree to pan and zoom or as a list, and under
 * them the details of the item open. Orders are given only while this side's turn is planned.
 */
export default function ManifestScreen({ scenario, state, viewer }: WorldSlotProps): JSX.Element {
  const t = useT();
  const session = useSession();
  const mode = useViewMode();
  const { asked, itemId } = useSelection();
  const planning = session.phase === "planning" && session.factionId === viewer ? session : undefined;
  const planned = useMemo(() => (planning === undefined ? [] : planOrders(planning.draft.plan)), [planning]);
  // A report shows the board after the turn, whose number is still the turn just played.
  const shown = useMemo(() => (session.phase === "resolution" || session.phase === "game-over" ? { ...state, turnNumber: state.turnNumber + 1 } : state), [session.phase, state]);
  const model = useMemo(
    () => (viewer === undefined ? undefined : manifestModel(scenario, shown, viewer, planned.flatMap((order) => (order.kind === "manifest" ? [order] : [])))),
    [planned, scenario, shown, viewer]
  );
  // A new turn starts with nothing open.
  const turn = state.turnNumber;
  useEffect(() => {
    if (lastTurn !== undefined && lastTurn !== turn) selectManifestItem(undefined);
    lastTurn = turn;
  }, [turn]);
  // Where the pane is small the panel opens as one row (the item, its state, its action) and unfolds on Details; each item opens folded.
  const [unfolded, setUnfolded] = useState<ItemId | undefined>(undefined);
  const select = useCallback((next: ItemId | undefined): void => { selectManifestItem(next); }, []);
  if (viewer === undefined || model === undefined) return <p className="pane-hint world-slot-note">{t("manifestScreen.noSide")}</p>;
  if (model.nodes.length === 0) return <p className="pane-hint world-slot-note">{t("manifestScreen.nothing")}</p>;
  const context: ManifestContext = { act: planning !== undefined, factionId: viewer, model, planned, scenario, select, selected: itemId, state: shown };
  const open = itemId === undefined ? undefined : model.byId.get(itemId);
  const small = constrained();
  const folded = small && open !== undefined && unfolded !== open.id;
  return (
    <div className="manifest" data-open={open === undefined ? false : folded ? "compact" : true} data-view={mode}>
      <SlotChips
        aside={(
          <div aria-label={t("manifestScreen.viewLabel")} className="manifest-views" role="group">
            {views.map(({ label, view }) => (
              <button aria-pressed={mode === view} key={view} onClick={() => { chooseViewMode(view); }} type="button">{t(label)}</button>
            ))}
          </div>
        )}
        context={context}
      />
      {mode === "list" ? <ManifestList asked={asked} context={context} /> : (
        <>
          <Suspense fallback={<p className="pane-hint world-slot-note" role="status">{t("manifestScreen.loading")}</p>}>
            <ManifestTree asked={asked} context={context} />
          </Suspense>
          {open === undefined ? <p className="manifest-hint">{t("manifestScreen.hint")}</p> : <DetailPanel compact={folded} context={context} node={open} {...(small ? { onCompact: (fold: boolean) => { setUnfolded(fold ? undefined : open.id); } } : {})} />}
        </>
      )}
    </div>
  );
}
