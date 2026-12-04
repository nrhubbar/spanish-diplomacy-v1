import { type JSX, lazy, Suspense, useEffect, useMemo } from "react";
import type { FactionId } from "../../engine/types";
import { useSession } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import "../../i18n/en/chatScreen";
import "../../i18n/en/shell";
import { useOnline, useOnlineGame } from "../online/OnlineContext";
import { onlinePort } from "./chat/onlinePort";
import { ChatPortProvider } from "./chat/port";
import type { WorldSlotProps } from "../shell/WorldTabs";
import { Builder } from "./Builder";
import { DiplomacyProvider, type DiplomacyContext } from "./context";
import { DraftCard } from "./DraftCard";
import { openList, useDiplomacyPlace } from "./nav";
import { listenForTreatyRefusals } from "./refusals";
import { SideCard } from "./SideCard";
import { SideList } from "./SideList";

// The talk views (conversation, groups, new group) and their words load when one is first opened.
const ChatPlace = lazy(() => import("./chat/ChatPlace"));


/**
 * The Diplomacy tab: the other sides and the treaties waiting, a side's card, the builder and a
 * waiting treaty. Treaties are sent while this side's turn is planned; an online game says they
 * are not there yet, and nothing else changes.
 */
/** The turn the screen last showed: a new turn starts at the list. */
let lastTurn: number | undefined;
/** The side the screen last showed: another person at the same device starts at the list. */
let lastViewer: FactionId | undefined;

export default function DiplomacyScreen({ scenario, state, viewer }: WorldSlotProps): JSX.Element {
  const t = useT();
  const session = useSession();
  const online = useOnlineGame();
  const place = useDiplomacyPlace();
  const { remote } = useOnline();
  const { turnNumber } = state;
  const port = useMemo(() => (online === undefined || remote === undefined || viewer === undefined ? undefined : onlinePort(remote.client, viewer, () => turnNumber, online.host)), [online, remote, turnNumber, viewer]);
  useEffect(() => { listenForTreatyRefusals(); }, []);
  const turn = turnNumber;
  useEffect(() => {
    if (lastTurn !== undefined && lastTurn !== turn) openList();
    lastTurn = turn;
  }, [turn]);
  useEffect(() => {
    if (lastViewer !== undefined && lastViewer !== viewer) openList();
    lastViewer = viewer;
  }, [viewer]);
  // Another person at the same device never reads the page the last one left open, not even for a moment.
  const stale = lastViewer !== undefined && lastViewer !== viewer;
  const planning = session.phase === "planning" && session.factionId === viewer ? session : undefined;
  const sent = planning?.game.ready.includes(planning.factionId) === true;
  const context = useMemo<DiplomacyContext | undefined>(() => {
    if (viewer === undefined) return undefined;
    const assignments = planning?.game.assignments ?? (session.phase === "resolution" || session.phase === "game-over" ? session.game.assignments : {});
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
      {place.view === "list" && place.note === "sent" ? <p className="dip-note dip-sent" role="status">{t("diplomacyScreen.sent")}</p> : null}
      {stale ? <SideList /> : place.view === "side" ? <SideCard id={place.id} /> : place.view === "build" ? <Builder /> : place.view === "draft" ? <DraftCard id={place.id} /> : place.view === "list" ? <SideList /> : (
        <Suspense fallback={<p className="pane-hint world-slot-note" role="status">{t("shell.world.loading")}</p>}><ChatPlace place={place} /></Suspense>
      )}
    </DiplomacyProvider>
    </ChatPortProvider>
  );
}
