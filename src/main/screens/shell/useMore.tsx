import { useState } from "react";
import { useNavigate } from "react-router";
import type { Scenario } from "../../engine/types";
import { SoundControls } from "../../components/SoundControls";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { useOnline } from "../online/OnlineContext";
import { pushSender, signOutOf } from "../online/push";
import { PushButton } from "../../pwa/PushButton";
import { exitGame } from "../../state/gameActions";
import "../../i18n/en/shell";
import "../../i18n/en/online";
import { useT } from "../../i18n/useT";
import { paths } from "../../state/routing";
import { ShellIcon } from "../../components/header/ShellIcon";
import { DisplaySettings } from "./DisplaySettings";
import { LayerSwitches } from "./LayerSwitches";
import type { MenuPage } from "./MenuDialog";
import { MoreList, type MoreRow } from "./MoreList";

/** The pages of Menu (what More was): its list, and each card a row opens. */
export type MorePage = "list" | "settings";

export interface MoreOptions {
  /** Rows a screen adds after Settings (the planning screen's Recruitment and Building). */
  readonly extra?: readonly MoreRow[];
  readonly scenario: Scenario;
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
 * Menu (the top bar's, once called More): Settings and Exit, each a row of the same list. Each row opens its own page in Menu's dialog
 * (not the card host), whose back link returns to the list.
 */
export function useMore({ extra = [], scenario }: MoreOptions): More {
  const t = useT();
  const navigate = useNavigate();
  const [page, setPage] = useState<MorePage>("list");
  const [open, setOpen] = useState(false);
  const dispatch = useAppDispatch();
  const online = useOnline();
  const minutes = useAppSelector((state) => state.timer.minutes);
  const played = useAppSelector((state) => state.game.view);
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
      icon: "gear",
      label: t("shell.more.settings"),
      onPress: () => {
        setPage("settings");
      }
    },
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
    settings: () => ({
      back,
      body: (
        <>
          <DisplaySettings />
          <LayerSwitches scenario={scenario} />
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
