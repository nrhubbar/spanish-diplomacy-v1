import { type ReactNode, useState } from "react";
import { useNavigate } from "react-router";
import type { GameState, Scenario } from "../../engine/types";
import { SoundControls } from "../../components/SoundControls";
import { useAppSelector } from "../../hooks";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import { shownLayers } from "../../map/layers/layerChoice";
import { MapLegend } from "../../map/MapLegend";
import type { MapView } from "../../map/view";
import { rulesLines } from "../../presentation/rulesPage";
import { paths } from "../../state/routing";
import type { CardContent } from "./CardHost";
import { DisplaySettings } from "./DisplaySettings";
import { LayerSwitches } from "./LayerSwitches";
import { MoreList, type MoreRow } from "./MoreList";

/** The pages of More: its list, and each card a row opens. */
export type MorePage = "list" | "rules" | "legend" | "layers" | "settings" | "briefing";

export interface MoreOptions {
  /** The planning screen's Briefing; the results screen has none. */
  readonly briefing?: ReactNode;
  /** Rows a screen adds after the Briefing (the planning screen's Recruitment and Building). */
  readonly extra?: readonly MoreRow[];
  /** The board the legend describes. */
  readonly game: GameState;
  readonly scenario: Scenario;
  /** What the map shows, for the legend. */
  readonly view: MapView;
}

export interface More {
  readonly card: CardContent;
  readonly page: MorePage;
  /** Back to the list, as the More button opens it. */
  readonly reset: () => void;
}

/**
 * More (U-6, U-27): Rules, Legend, Map layers, Settings, the Briefing and Exit, each a row of the
 * same list. Each row opens its own card, whose back link returns to the list.
 */
export function useMore({ briefing, extra = [], game, scenario, view }: MoreOptions): More {
  const t = useT();
  const navigate = useNavigate();
  const [page, setPage] = useState<MorePage>("list");
  const minutes = useAppSelector((state) => state.timer.minutes);
  const layers = useAppSelector((state) => state.mapLayers.chosen);
  const reset = (): void => { setPage("list"); };
  const back = { label: t("shell.more.title"), onBack: reset };
  const rows: readonly MoreRow[] = [
    { icon: "list", label: t("shell.more.rules"), onPress: () => { setPage("rules"); } },
    { icon: "map", label: t("shell.more.legend"), onPress: () => { setPage("legend"); } },
    { icon: "flag", label: t("shell.more.layers"), onPress: () => { setPage("layers"); } },
    { icon: "gear", label: t("shell.more.settings"), onPress: () => { setPage("settings"); } },
    ...(briefing === undefined ? [] : [{ icon: "history" as const, label: t("shell.more.briefing"), onPress: () => { setPage("briefing"); } }]),
    ...extra
  ];
  const cards: Readonly<Record<MorePage, () => CardContent>> = {
    briefing: () => ({ back, body: briefing, bodyFocusable: true, title: t("shell.more.briefing") }),
    layers: () => ({ back, body: <LayerSwitches scenario={scenario} />, title: t("shell.more.layers") }),
    legend: () => ({ back, body: <MapLegend game={game} inCard layers={shownLayers(layers, view)} scenario={scenario} view={view} />, bodyFocusable: true, title: t("shell.more.legend") }),
    list: () => ({ body: <MoreList rows={rows} />, title: t("shell.more.title") }),
    rules: () => ({
      back,
      body: <ol className="rules-list">{rulesLines(scenario).map((line) => <li key={line}>{line}</li>)}</ol>,
      bodyFocusable: true,
      title: t("shell.more.rules")
    }),
    settings: () => ({
      back,
      body: (
        <>
          <DisplaySettings />
          <section aria-label={t("shell.settings.sound")} className="settings-section">
            <h3>{t("shell.settings.sound")}</h3>
            <SoundControls />
          </section>
          {minutes === 0 ? null : <p className="pane-hint">{t("shell.settings.timer", { minutes })}</p>}
          <button className="more-row" onClick={() => { void navigate(paths.settings); }} type="button">{t("shell.settings.allSettings")}</button>
        </>
      ),
      title: t("shell.more.settings")
    })
  };
  return { card: cards[page](), page, reset };
}
