import { type JSX, lazy, Suspense, useMemo } from "react";
import type { FactionId } from "../../engine/types";
import { useAppSelector, useGameClient, useSession } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import "../../i18n/en/chatScreen";
import "../../i18n/en/shell";
import { useOnlineGame } from "../online/OnlineContext";
import { onlinePort } from "./chat/onlinePort";
import { ChatPortProvider } from "./chat/port";
import type { WorldSlotProps } from "../shell/WorldTabs";
import { LoadingText } from "../../components/LoadingText";
import { Builder } from "./Builder";
import { DiplomacyProvider, type DiplomacyContext } from "./context";
import { DraftCard } from "./DraftCard";
import { SideCard } from "./SideCard";
import { SideList } from "./SideList";

// The talk views (conversation, groups, new group) and their words load when one is first opened.
const ChatPlace = lazy(() => import("./chat/ChatPlace"));

/**
 * The Diplomacy tab: the other sides and the treaties waiting, a side's card, the builder and a
 * waiting treaty. Treaties are sent while this side's turn is planned; an online game says they
 * are not there yet, and nothing else changes. Where the tab is lives in the `ui` slice, which goes
 * back to the list on a new turn and starts over for another side at the same device.
 */

export default function DiplomacyScreen({ scenario, state, viewer }: WorldSlotProps): JSX.Element {
  const t = useT();
  const session = useSession();
  const online = useOnlineGame();
  const place = useAppSelector((root) => root.ui.view.diplomacy);
  const client = useGameClient();
  const { turnNumber } = state;
  const port = useMemo(
    () =>
      online === undefined || client === undefined || viewer === undefined
        ? undefined
        : onlinePort(client, viewer, () => turnNumber, online.host),
    [client, online, turnNumber, viewer]
  );
  const planning = session.phase === "planning" && session.factionId === viewer ? session : undefined;
  const sent = planning?.game.ready.includes(planning.factionId) === true;
  const context = useMemo<DiplomacyContext | undefined>(() => {
    if (viewer === undefined) return undefined;
    const assignments =
      planning?.game.assignments ??
      (session.phase === "resolution" || session.phase === "game-over" ? session.game.assignments : {});
    const ready = planning?.game.ready ?? [];
    const game = "game" in session ? session.game : undefined;
    return {
      act: planning !== undefined && !sent,
      assignments,
      gameId: online?.gameId ?? game?.gameId ?? "",
      history: game?.history ?? [],
      committed: new Set<FactionId>(ready.filter((id) => id !== viewer && assignments[id] !== "computer")),
      plan: planning?.draft.plan.entries ?? [],
      scenario,
      state,
      viewer
    };
  }, [online, planning, scenario, sent, session, state, viewer]);
  if (context === undefined) return <p className="pane-hint world-slot-note">{t("diplomacyScreen.noSide")}</p>;
  return (
    <ChatPortProvider value={port}>
      <DiplomacyProvider value={context}>
        {place.view === "list" && place.note === "sent" ? (
          <p className="dip-note dip-sent" role="status">
            {t("diplomacyScreen.sent")}
          </p>
        ) : null}
        {place.view === "side" ? (
          <SideCard id={place.id} />
        ) : place.view === "build" ? (
          <Builder />
        ) : place.view === "draft" ? (
          <DraftCard id={place.id} />
        ) : place.view === "list" ? (
          <SideList />
        ) : (
          <Suspense
            fallback={
              <p className="pane-hint world-slot-note" role="status">
                <LoadingText text={t("shell.world.loading")} />
              </p>
            }
          >
            <ChatPlace place={place} />
          </Suspense>
        )}
      </DiplomacyProvider>
    </ChatPortProvider>
  );
}
