import { type JSX, useEffect, useMemo } from "react";
import type { FactionId } from "../../engine/types";
import { useSession } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import { useOnlineGame } from "../online/OnlineContext";
import type { WorldSlotProps } from "../shell/WorldTabs";
import { Builder } from "./Builder";
import { DiplomacyProvider, type DiplomacyContext } from "./context";
import { DraftCard } from "./DraftCard";
import { openList, useDiplomacyPlace } from "./nav";
import { listenForTreatyRefusals } from "./refusals";
import { SideCard } from "./SideCard";
import { SideList } from "./SideList";


/**
 * The Diplomacy tab: the other sides and the treaties waiting, a side's card, the builder and a
 * waiting treaty. Treaties are sent while this side's turn is planned; an online game says they
 * are not there yet, and nothing else changes.
 */
/** The turn the screen last showed: a new turn starts at the list. */
let lastTurn: number | undefined;

export default function DiplomacyScreen({ scenario, state, viewer }: WorldSlotProps): JSX.Element {
  const t = useT();
  const session = useSession();
  const online = useOnlineGame();
  const place = useDiplomacyPlace();
  useEffect(() => { listenForTreatyRefusals(); }, []);
  const turn = state.turnNumber;
  useEffect(() => {
    if (lastTurn !== undefined && lastTurn !== turn) openList();
    lastTurn = turn;
  }, [turn]);
  const planning = session.phase === "planning" && session.factionId === viewer ? session : undefined;
  const sent = planning?.game.ready.includes(planning.factionId) === true;
  const context = useMemo<DiplomacyContext | undefined>(() => {
    if (viewer === undefined) return undefined;
    const assignments = planning?.game.assignments ?? (session.phase === "resolution" || session.phase === "game-over" ? session.game.assignments : {});
    const ready = planning?.game.ready ?? [];
    return {
      act: planning !== undefined && !sent,
      assignments,
      committed: new Set<FactionId>(ready.filter((id) => id !== viewer && assignments[id] !== "computer")),
      plan: planning?.draft.plan.entries ?? [],
      scenario,
      state,
      viewer
    };
  }, [planning, scenario, sent, session, state, viewer]);
  if (online !== undefined) return <p className="pane-hint world-slot-note">{t("diplomacyScreen.online")}</p>;
  if (context === undefined) return <p className="pane-hint world-slot-note">{t("diplomacyScreen.noSide")}</p>;
  return (
    <DiplomacyProvider value={context}>
      {place.view === "list" && place.note === "sent" ? <p className="dip-note dip-sent" role="status">{t("diplomacyScreen.sent")}</p> : null}
      {place.view === "side" ? <SideCard id={place.id} /> : place.view === "build" ? <Builder /> : place.view === "draft" ? <DraftCard id={place.id} /> : <SideList />}
    </DiplomacyProvider>
  );
}
