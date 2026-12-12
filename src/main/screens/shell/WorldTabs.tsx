import { type JSX, type KeyboardEvent, lazy, Suspense, useRef } from "react";
import type { FactionId, GameState, Scenario } from "../../engine/types";
import { ShellIcon, type ShellIconName } from "../../components/header/ShellIcon";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import { Scores } from "../report/useReportCard";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { WORLD_TABS, type WorldTab, worldTabChosen } from "../../state/uiSlice";
import { LoadingText } from "../../components/LoadingText";

/** What World is given: the game, as its Standing tab reads it. A slot that needs it takes these props (pass them where the slot is drawn below). */
export interface WorldSlotProps {
  readonly scenario: Scenario;
  readonly state: GameState;
  readonly viewer: FactionId | undefined;
}

// Each slot is a dynamic import boundary, so a card's screen costs nothing until its tab opens.
const ManifestSlot = lazy(() => import("./world/ManifestSlot"));
const DiplomacySlot = lazy(() => import("./world/DiplomacySlot"));

const icons: Readonly<Record<WorldTab, ShellIconName>> = {
  diplomacy: "diplomacy",
  manifest: "manifest",
  standing: "standing"
};

/**
 * World's tabs (Manifest, Diplomacy, Standing): one row of icon over word, as high as one button.
 * Arrow keys move and select, Home and End jump; only the selected tab is a tab stop.
 */
export function WorldTabs(props: WorldSlotProps): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const stored = useAppSelector((root) => root.ui.view.worldTab);
  // A game with no Manifest block has no Manifest tab, and one with no diplomacy block no Diplomacy tab; Standing opens instead.
  const tabs: readonly WorldTab[] = WORLD_TABS.filter((tab) =>
    tab === "manifest"
      ? props.scenario.manifest !== undefined
      : tab === "diplomacy"
        ? props.scenario.diplomacy !== undefined
        : true
  );
  const selected = tabs.includes(stored) ? stored : "standing";
  const strip = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent): void => {
    const at = tabs.indexOf(selected);
    const target =
      event.key === "ArrowRight"
        ? at + 1
        : event.key === "ArrowLeft"
          ? at - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? tabs.length - 1
              : undefined;
    if (target === undefined) return;
    event.preventDefault();
    const next = tabs[(target + tabs.length) % tabs.length] ?? selected;
    dispatch(worldTabChosen(next));
    strip.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus();
  };
  return (
    <div className="world-tabs">
      <div
        aria-label={t("shell.world.tabs")}
        className="world-tab-strip"
        onKeyDown={onKeyDown}
        ref={strip}
        role="tablist"
      >
        {tabs.map((tab) => (
          <button
            aria-controls="world-panel"
            aria-selected={tab === selected}
            className="world-tab"
            data-tab={tab}
            id={`world-tab-${tab}`}
            key={tab}
            onClick={() => {
              dispatch(worldTabChosen(tab));
            }}
            role="tab"
            tabIndex={tab === selected ? 0 : -1}
            type="button"
          >
            <ShellIcon name={icons[tab]} />
            <span>{t(`shell.world.${tab}`)}</span>
          </button>
        ))}
      </div>
      <div aria-labelledby={`world-tab-${selected}`} id="world-panel" role="tabpanel">
        {selected === "standing" ? (
          <Scores scenario={props.scenario} state={props.state} viewer={props.viewer} />
        ) : (
          <Suspense
            fallback={
              <p className="pane-hint world-slot-note" role="status">
                <LoadingText text={t("shell.world.loading")} />
              </p>
            }
          >
            {selected === "manifest" ? <ManifestSlot {...props} /> : <DiplomacySlot {...props} />}
          </Suspense>
        )}
      </div>
    </div>
  );
}
