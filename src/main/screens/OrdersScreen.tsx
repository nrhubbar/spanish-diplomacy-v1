import { type JSX, useCallback, useMemo, useState } from "react";
import { planningMapView } from "./planningMapView";
import { requireFaction } from "../engine/lookup";
import type { Scenario } from "../engine/types";
import { EndTurnButton } from "../components/header/EndTurnButton";
import { useAppDispatch, useRegistry, useSessionIn } from "../hooks";
import type { MapView } from "../map/view";
import "../i18n/en/orders";
import "../i18n/en/shell";
import "../i18n/en/summary";
import { useT } from "../i18n/useT";
import { flavorKey } from "../presentation/battleText";
import type { TodoOpen } from "../presentation/orderList";
import { clickMapTerritory, openSubject } from "../state/gameSlice";
import { planOrders, type PlanningSession } from "../state/planning";
import { BriefingView } from "./BriefingView";
import { ordersCard } from "./cards/OrdersCard";
import { choosingTarget, mapPins, targetRowsOf } from "./cards/proposalViews";
import { useOrderCard } from "./cards/useOrderCard";
import { MapScreenFrame } from "./MapScreenFrame";
import { BottomBar, type BarItem } from "./shell/BottomBar";
import type { CardContent } from "./shell/CardHost";
import { ordersCount } from "./shell/layout";
import { useMore } from "./shell/useMore";
import { useReportCard } from "./report/useReportCard";
import { TopBar } from "./shell/TopBar";
import { useEscape } from "./shell/useEscape";

export function OrdersScreen(): JSX.Element {
  const session = useSessionIn("planning");
  const registry = useRegistry();
  return <Orders scenario={registry.require(session.game.scenarioId).scenario} session={session} />;
}

/** Which card the host shows: none (the map alone), a place's (with its lists), the Orders list, the Report, or More. */
type Card = "none" | "place" | "orders" | "report" | "more";

function Orders({ scenario, session }: { readonly scenario: Scenario; readonly session: PlanningSession }): JSX.Element {
  const dispatch = useAppDispatch();
  const t = useT();
  const { draft, factionId, game } = session;
  const faction = requireFaction(scenario, factionId);
  // U-7: the map alone at rest; a tap opens a place's card.
  const [card, setCard] = useState<Card>(() => (draft.cursor.subject === undefined ? "none" : "place"));
  // A refusal from the host while no card is open opens the card that says it.
  const [seenFeedback, setSeenFeedback] = useState(draft.feedback);
  if (draft.feedback !== seenFeedback) {
    setSeenFeedback(draft.feedback);
    if (draft.feedback !== undefined && card === "none" && draft.cursor.subject !== undefined) setCard("place");
  }
  const rows = useMemo(() => (choosingTarget(scenario, session) ? targetRowsOf(scenario, session) : []), [scenario, session]);
  const pins = useMemo(() => mapPins(scenario, session, rows), [rows, scenario, session]);
  const placeCard = useOrderCard(scenario, session, rows);
  const close = useCallback(() => {
    if (draft.cursor.subject !== undefined) dispatch(openSubject(undefined));
    setCard("none");
  }, [dispatch, draft.cursor.subject]);
  useEscape(card !== "none", close);
  const view = useMemo<MapView>(() => ({
    ...planningMapView(scenario, session, card === "place" ? pins : new Map()),
    // U-10: a tap opens the place's card, or picks a target or force of the open list; a tap on the sea closes the card.
    onSelectNothing: () => { if (draft.cursor.proposal === undefined) close(); },
    onSelectTerritory: (territoryId) => {
      dispatch(clickMapTerritory(territoryId));
      setCard("place");
    }
  }), [card, close, dispatch, draft.cursor.proposal, pins, scenario, session]);
  const openFromList = (open: TodoOpen): void => {
    dispatch(openSubject(open));
    setCard("place");
  };
  const lastTurn = game.history.at(-1);
  const report = useReportCard({
    result: lastTurn === undefined ? undefined : { finalState: game.state, outcomes: lastTurn.outcomes },
    scenario,
    scoreState: game.state,
    seed: flavorKey(game.gameId),
    title: t("summary.title"),
    viewer: factionId
  });
  const more = useMore({
    briefing: <BriefingView factionId={factionId} scenario={scenario} state={game.state} />,
    game: game.state,
    scenario,
    view
  });
  const shownCard: CardContent | undefined = card === "place"
    ? placeCard
    : card === "orders"
      ? ordersCard({ onOpen: openFromList, scenario, session }, t("orders.title"))
      : card === "report" ? report.card : card === "more" ? more.card : undefined;
  /** The bar's buttons open their card at its start, and close it when it shows. */
  const toggle = (next: "orders" | "report" | "more"): void => {
    if (card === next) {
      setCard("none");
      return;
    }
    report.closeBattle();
    more.reset();
    setCard(next);
  };
  const items: readonly BarItem[] = [
    { icon: "map", id: "map", label: t("shell.bar.map"), onPress: close, pressed: shownCard === undefined },
    { count: ordersCount(planOrders(draft.plan)), icon: "list", id: "orders", label: t("shell.bar.orders"), onPress: () => { toggle("orders"); }, pressed: card === "orders" },
    { icon: "report", id: "report", label: t("shell.bar.report"), onPress: () => { toggle("report"); }, pressed: card === "report" },
    { icon: "more", id: "more", label: t("shell.bar.more"), onPress: () => { toggle("more"); }, pressed: card === "more" }
  ];

  return (
    <MapScreenFrame
      bottomBar={<BottomBar items={items} label={faction.name} main={<EndTurnButton onPress={() => { setCard("orders"); }} pressed={card === "orders"} />} />}
      card={shownCard}
      game={game.state}
      label={`${faction.name} orders`}
      onCloseCard={close}
      scenarioId={game.scenarioId}
      topBar={<TopBar scenario={scenario} state={game.state} viewer={factionId} />}
      view={view}
      viewer={factionId}
    />
  );
}
