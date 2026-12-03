import { type JSX, useCallback, useMemo, useState } from "react";
import { planningMapView } from "./planningMapView";
import { requireFaction } from "../engine/lookup";
import type { Scenario, TerritoryId } from "../engine/types";
import { EndTurnButton } from "../components/header/EndTurnButton";
import { OpenProductionContext } from "../components/header/productionLink";
import { useAppDispatch, useRegistry, useSessionIn } from "../hooks";
import type { MapView } from "../map/view";
import "../i18n/en/buy";
import "../i18n/en/orders";
import "../i18n/en/shell";
import "../i18n/en/summary";
import { useT } from "../i18n/useT";
import { flavorKey } from "../presentation/battleText";
import type { TodoOpen } from "../presentation/orderList";
import { clickMapTerritory, openSubject, toggleUnitChoice } from "../state/gameSlice";
import { planOrders, type PlanningSession } from "../state/planning";
import { BriefingView } from "./BriefingView";
import { DragLayer } from "./DragLayer";
import { ordersCard } from "./cards/OrdersCard";
import { productionCard } from "./cards/ProductionCard";
import { choosingTarget, mapPins, targetRowsOf } from "./cards/proposalViews";
import { useOrderCard } from "./cards/useOrderCard";
import { MapScreenFrame } from "./MapScreenFrame";
import { BottomBar, type BarItem } from "./shell/BottomBar";
import type { CardContent } from "./shell/CardHost";
import { ordersCount } from "./shell/layout";
import { useMore } from "./shell/useMore";
import { useReportCard } from "./report/useReportCard";
import { TopBar, type TopBarCard } from "./shell/TopBar";
import { turnCard, worldCard } from "./shell/TopCards";
import { MenuDialog } from "./shell/MenuDialog";
import { useEscape } from "./shell/useEscape";

export function OrdersScreen(): JSX.Element {
  const session = useSessionIn("planning");
  const registry = useRegistry();
  return <Orders scenario={registry.require(session.game.scenarioId).scenario} session={session} />;
}

/** Which card the host shows: none (the map alone), a place's (with its lists), the Orders list, the Report, Production, or a top bar card (the turn's, World). Menu has its own dialog. */
type Card = "none" | "place" | "orders" | "production" | "report" | TopBarCard;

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
    },
    // Revision 2: a unit of the opened stack ticks or unticks on the map as its row does in the card.
    onToggleUnit: (unitId) => { dispatch(toggleUnitChoice(unitId)); }
  }), [card, close, dispatch, draft.cursor.proposal, pins, scenario, session]);
  const openFromList = (open: TodoOpen): void => {
    dispatch(openSubject(open));
    setCard("place");
  };
  // A territory row of the Funds detail opens that place, as a row of Still to do does.
  const openPlace = useCallback((territoryId: TerritoryId): void => {
    dispatch(openSubject({ kind: "place", territoryId }));
    setCard("place");
  }, [dispatch]);
  // Revision 3 (item 12): the side's Production card, from the Funds detail and the Orders list.
  const openProduction = useCallback((): void => { setCard("production"); }, []);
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
  const top = { scenario, state: game.state, viewer: factionId };
  const cards: Readonly<Record<Exclude<Card, "none" | "place">, () => CardContent>> = {
    orders: () => ordersCard({ onOpen: openFromList, onOpenProduction: openProduction, scenario, session }, t("orders.title")),
    production: () => productionCard({ onOpenPlace: openPlace, scenario, session }, t("buy.productionTitle")),
    report: () => report.card,
    turn: () => turnCard(top),
    world: () => worldCard(top, t("shell.top.world"))
  };
  const shownCard: CardContent | undefined = card === "place" ? placeCard : card === "none" ? undefined : cards[card]();
  /** The bars' buttons open their card at its start, and close it when it shows. */
  const toggle = (next: Exclude<Card, "none" | "place">): void => {
    if (card === next) {
      setCard("none");
      return;
    }
    report.closeBattle();
    setCard(next);
  };
  const items: readonly BarItem[] = [
    { icon: "map", id: "map", label: t("shell.bar.map"), onPress: close, pressed: shownCard === undefined },
    { count: ordersCount(planOrders(draft.plan)), icon: "list", id: "orders", label: t("shell.bar.orders"), onPress: () => { toggle("orders"); }, pressed: card === "orders" },
    { icon: "report", id: "report", label: t("shell.bar.report"), onPress: () => { toggle("report"); }, pressed: card === "report" }
  ];

  return (
    <OpenProductionContext value={openProduction}>
    <MapScreenFrame
      bottomBar={<BottomBar items={items} label={faction.name} main={<EndTurnButton onPress={() => { setCard("orders"); }} pressed={card === "orders"} />} />}
      card={shownCard}
      frameHome
      game={game.state}
      overlay={<MenuDialog onClose={more.close} open={more.open} page={more.shown} />}
      label={`${faction.name} orders`}
      onCloseCard={close}
      scenarioId={game.scenarioId}
      topBar={(
        <TopBar
          menuOpen={more.open}
          onMenu={more.openMenu}
          onOpen={toggle}
          onOpenPlace={openPlace}
          scenario={scenario}
          shown={card === "turn" || card === "world" ? card : undefined}
          state={game.state}
          viewer={factionId}
        />
      )}
      view={view}
      viewer={factionId}
    />
    {/* Revision 3 (item 1): units dragged onto a place are ordered there. */}
    <DragLayer scenario={scenario} session={session} />
    </OpenProductionContext>
  );
}
