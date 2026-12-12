import { type JSX, lazy, Suspense, useCallback, useMemo, useState } from "react";
import type { ItemId } from "../../engine/types";
import { useAppDispatch, useAppSelector, useSession } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/manifestScreen";
import { planOrders } from "../../state/planning";
import type { WorldSlotProps } from "../shell/WorldTabs";
import type { ManifestContext } from "./context";
import { DetailPanel } from "./DetailPanel";
import { ManifestList } from "./ManifestList";
import { manifestModel } from "../../presentation/screens/manifest/model";
import { type ManifestViewMode, manifestItemSelected, manifestViewChosen } from "../../state/uiSlice";
import { SlotChips } from "./SlotChips";
import { LoadingText } from "../../components/LoadingText";

// The drawing library is a chunk of its own, fetched only when the tree is first shown.
const ManifestTree = lazy(() => import("./ManifestTree"));

/** Whether the pane is too small for the tree and the whole panel together: a narrow phone, or Large text. */
const constrained = (): boolean =>
  (typeof window.matchMedia === "function" && window.matchMedia("(max-width: 339px)").matches) ||
  document.documentElement.dataset["size"] === "large";

/**
 * The view chosen, kept on this device; until the player chooses, the list for someone who has asked
 * their device for less motion and the tree for everyone else.
 */
function useManifestViewMode(): ManifestViewMode {
  const chosen = useAppSelector((root) => root.ui.prefs.manifestView);
  if (chosen !== undefined) return chosen;
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "list"
    : "tree";
}

const views = [
  { label: "manifestScreen.viewTree", view: "tree" },
  { label: "manifestScreen.viewList", view: "list" }
] as const;

/**
 * The Manifest tab: the slots, then the items as a tree to pan and zoom or as a list, and under
 * them the details of the item open. Orders are given only while this side's turn is planned.
 */
export default function ManifestScreen({ scenario, state, viewer }: WorldSlotProps): JSX.Element {
  const t = useT();
  const session = useSession();
  const dispatch = useAppDispatch();
  const mode = useManifestViewMode();
  const { asked, itemId } = useAppSelector((root) => root.ui.view.manifest);
  const planning = session.phase === "planning" && session.factionId === viewer ? session : undefined;
  const planned = useMemo(() => (planning === undefined ? [] : planOrders(planning.draft.plan)), [planning]);
  // A report shows the board after the turn, whose number is still the turn just played.
  const shown = useMemo(
    () =>
      session.phase === "resolution" || session.phase === "game-over"
        ? { ...state, turnNumber: state.turnNumber + 1 }
        : state,
    [session.phase, state]
  );
  const model = useMemo(
    () =>
      viewer === undefined
        ? undefined
        : manifestModel(
            scenario,
            shown,
            viewer,
            planned.flatMap((order) => (order.kind === "manifest" ? [order] : []))
          ),
    [planned, scenario, shown, viewer]
  );
  // Where the pane is small the panel opens as one row (the item, its state, its action) and unfolds on Details; each item opens folded.
  const [unfolded, setUnfolded] = useState<ItemId | undefined>(undefined);
  const select = useCallback(
    (next: ItemId | undefined): void => {
      dispatch(manifestItemSelected(next));
    },
    [dispatch]
  );
  if (viewer === undefined || model === undefined)
    return <p className="pane-hint world-slot-note">{t("manifestScreen.noSide")}</p>;
  if (model.nodes.length === 0) return <p className="pane-hint world-slot-note">{t("manifestScreen.nothing")}</p>;
  const context: ManifestContext = {
    act: planning !== undefined,
    factionId: viewer,
    model,
    planned,
    scenario,
    select,
    selected: itemId,
    state: shown
  };
  const open = itemId === undefined ? undefined : model.byId.get(itemId);
  const small = constrained();
  const folded = small && open !== undefined && unfolded !== open.id;
  return (
    <div className="manifest" data-open={open === undefined ? false : folded ? "compact" : true} data-view={mode}>
      <SlotChips
        aside={
          <div aria-label={t("manifestScreen.viewLabel")} className="manifest-views" role="group">
            {views.map(({ label, view }) => (
              <button
                aria-pressed={mode === view}
                key={view}
                onClick={() => {
                  dispatch(manifestViewChosen(view));
                }}
                type="button"
              >
                {t(label)}
              </button>
            ))}
          </div>
        }
        context={context}
      />
      {mode === "list" ? (
        <ManifestList asked={asked} context={context} />
      ) : (
        <>
          <Suspense
            fallback={
              <p className="pane-hint world-slot-note" role="status">
                <LoadingText text={t("manifestScreen.loading")} />
              </p>
            }
          >
            <ManifestTree asked={asked} context={context} />
          </Suspense>
          {open === undefined ? (
            <p className="manifest-hint">{t("manifestScreen.hint")}</p>
          ) : (
            <DetailPanel
              compact={folded}
              context={context}
              node={open}
              {...(small
                ? {
                    onCompact: (fold: boolean) => {
                      setUnfolded(fold ? undefined : open.id);
                    }
                  }
                : {})}
            />
          )}
        </>
      )}
    </div>
  );
}
