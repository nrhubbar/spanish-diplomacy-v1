import { type ReactNode, useState } from "react";
import { useNavigate } from "react-router";
import type { GameState, Scenario } from "../../engine/types";
import { SoundControls } from "../../components/SoundControls";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { useOnline } from "../online/OnlineContext";
import { pushSender, signOutOf } from "../online/push";
import { PushButton } from "../../pwa/PushButton";
import { exitGame } from "../../state/gameActions";
import "../../i18n/en/shell";
import "../../i18n/en/online";
import { useT } from "../../i18n/useT";
import { shownLayers } from "../../map/layers/layerChoice";
import { MapLegend } from "../../map/MapLegend";
import type { MapView } from "../../map/view";
import { rulesLines } from "../../presentation/rules/rulesPage";
import { paths } from "../../state/routing";
import { ShellIcon } from "../../components/header/ShellIcon";
import { DisplaySettings } from "./DisplaySettings";
import { LayerSwitches } from "./LayerSwitches";
import type { MenuPage } from "./MenuDialog";
import { MoreList, type MoreRow } from "./MoreList";

/** The pages of Menu (what More was): its list, and each card a row opens. */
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
  /** Closes Menu (its Close, Escape) and goes back to its list for next time. */
  readonly close: () => void;
  readonly open: boolean;
  /** Opens Menu at its list (the top bar's Menu button). */
  readonly openMenu: () => void;
  readonly page: MorePage;
  /** What Menu's dialog shows: the list or the page a row opened. */
  readonly shown: MenuPage;
}

/**
 * Menu (the top bar's, once called More): Rules, Legend, Map layers, Settings, the
 * Briefing and Exit, each a row of the same list. Each row opens its own page in Menu's dialog
 * (not the card host), whose back link returns to the list.
 */
export function useMore({ briefing, extra = [], game, scenario, view }: MoreOptions): More {
  const t = useT();
  const navigate = useNavigate();
  const [page, setPage] = useState<MorePage>("list");
  const [open, setOpen] = useState(false);
  const dispatch = useAppDispatch();
  const online = useOnline();
  const minutes = useAppSelector((state) => state.timer.minutes);
  const played = useAppSelector((state) => state.game.view);
  const layers = useAppSelector((state) => state.mapLayers.chosen);
  const reset = (): void => {
    setPage("list");
  };
  const back = { label: t("shell.more.title"), onBack: reset };
  const pauseAs =
    online.remote !== undefined && online.game?.status === "PLAYING" && played?.pausable === true
      ? played.viewer
      : undefined;
  const rows: readonly MoreRow[] = [
    {
      icon: "list",
      label: t("shell.more.rules"),
      onPress: () => {
        setPage("rules");
      }
    },
    {
      icon: "flag",
      label: t("shell.more.legend"),
      onPress: () => {
        setPage("legend");
      }
    },
    {
      icon: "map",
      label: t("shell.more.layers"),
      onPress: () => {
        setPage("layers");
      }
    },
    {
      icon: "gear",
      label: t("shell.more.settings"),
      onPress: () => {
        setPage("settings");
      }
    },
    ...(briefing === undefined
      ? []
      : [
          {
            icon: "history" as const,
            label: t("shell.more.briefing"),
            onPress: () => {
              setPage("briefing");
            }
          }
        ]),
    // Online, for the host while one person holds every human seat (the server would allow it): stops the game until they resume it.
    ...(pauseAs === undefined || played === undefined
      ? []
      : [
          {
            icon: "hourglass" as const,
            label: t("online.pause"),
            onPress: () => {
              online.remote?.client.send({
                command: { factionId: pauseAs, kind: "pause", turnNumber: played.state.turnNumber },
                gameId: played.gameId,
                kind: "game"
              });
              setOpen(false);
            }
          }
        ]),
    // Online: the way to sign out. The game is left first, so the sign-out never strands a screen.
    ...(online.remote === undefined
      ? []
      : [
          {
            icon: "back" as const,
            label: t("online.signOut"),
            onPress: () => {
              const { remote } = online;
              dispatch(exitGame());
              online.release();
              if (remote !== undefined) void signOutOf(remote);
            }
          }
        ]),
    ...extra
  ];
  const pages: Readonly<Record<MorePage, () => MenuPage>> = {
    briefing: () => ({ back, body: briefing, bodyFocusable: true, title: t("shell.more.briefing") }),
    layers: () => ({ back, body: <LayerSwitches scenario={scenario} />, title: t("shell.more.layers") }),
    legend: () => ({
      back,
      body: <MapLegend game={game} inCard layers={shownLayers(layers, view)} scenario={scenario} view={view} />,
      bodyFocusable: true,
      title: t("shell.more.legend")
    }),
    list: () => ({
      body: (
        <MoreList
          online={
            online.remote === undefined ? undefined : (
              <PushButton saysIfUnavailable sender={pushSender(online.remote)} />
            )
          }
          rows={rows}
        />
      ),
      title: t("shell.more.title")
    }),
    rules: () => ({
      back,
      body: (
        <ol className="rules-list">
          {rulesLines(scenario).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      ),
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
          <button
            className="action-row"
            onClick={() => {
              void navigate(paths.settings);
            }}
            type="button"
          >
            <ShellIcon name="book" />
            {t("shell.settings.allSettings")}
          </button>
        </>
      ),
      title: t("shell.more.settings")
    })
  };
  return {
    close: () => {
      setOpen(false);
      reset();
    },
    open,
    openMenu: () => {
      reset();
      setOpen(true);
    },
    page,
    shown: pages[page]()
  };
}
