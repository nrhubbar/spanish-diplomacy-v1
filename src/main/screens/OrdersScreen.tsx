import { type JSX, lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { planningMapView } from "./planningMapView";
import { requireFaction } from "../engine/lookup";
import type { Scenario, TerritoryId } from "../engine/types";
import { EndTurnButton } from "../components/header/EndTurnButton";
import { OpenProductionContext } from "../components/header/productionLink";
import { useAppDispatch, useAppSelector, useRegistry, useSessionIn } from "../hooks";
import type { GuideView } from "../map/GuideRing";
import type { MapView } from "../map/view";
import "../i18n/en/home";
import "../i18n/en/buy";
import "../i18n/en/guide";
import "../i18n/en/orders";
import "../i18n/en/shell";
import "../i18n/en/summary";
import { useT } from "../i18n/useT";
import { flavorKey } from "../presentation/battleText";
import type { TodoOpen } from "../presentation/orderList";
import { type GuideDone, stepDone, turnPrompt } from "../presentation/turnPrompt";
import { clickMapTerritory, openSubject, toggleUnitChoice } from "../state/gameSlice";
import { placeOf, placeUnitIds, planOrders, type PlanningSession } from "../state/planning";
import { canGuide } from "../tutorial/eligibility";
import { TutorialLoader } from "../tutorial/Loader";
import { guideHolds, tutorialWanted } from "../tutorial/slice";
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
import { openManifestItem } from "./manifest/selection";
import { openSide, openTalk } from "./diplomacy/nav";
import { startAccess } from "./diplomacy/start";
import { CrisisBanner } from "./CrisisBanner";
import { selectWorldTab } from "./shell/worldTab";
import { TopBar, type TopBarCard } from "./shell/TopBar";
import { turnCard, worldCard } from "./shell/TopCards";
import { MenuDialog } from "./shell/MenuDialog";
import { useEscape } from "./shell/useEscape";

// The warning before an order that would break a promise: fetched the first time one is held back.
const BreachDialog = lazy(() => import("./diplomacy/BreachDialog"));

/** The first prompts the players put away, by game and side: it shows once, on turn 1. */
const putAway = new Set<string>();
/** For tests: forget every put-away prompt. */
export function forgetPutAwayPrompts(): void { putAway.clear(); }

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
  // Online: once this side's orders are sent the Orders list closes and the map shows; they can be reopened and changed until the turn is played.
  const sent = game.ready.includes(factionId);
  const [wasSent, setWasSent] = useState(sent);
  if (sent !== wasSent) {
    setWasSent(sent);
    if (sent && card === "orders") setCard("none");
  }
  // The first prompt: turn 1 only, until the player does anything else.
  const dugIn = useAppSelector((state) => state.standing.dugIn);
  const promptKey = `${game.gameId}:${factionId}`;
  // The guided first turn (Milestone 5, tutorial), when it runs, takes this prompt's place.
  const guided = useAppSelector((state) => guideHolds(state, game.gameId));
  const [tutorialGuide, setTutorialGuide] = useState<GuideView | undefined>(undefined);
  const [promptClosed, setPromptClosed] = useState(() => putAway.has(promptKey));
  const happened = new Set<GuideDone>();
  if (card !== "none") { happened.add("target-opened"); happened.add("any-card-opened"); }
  if (draft.plan.entries.length > 0) happened.add("order-given");
  const step = useMemo(
    () => turnPrompt(scenario, game.state, factionId, planOrders(draft.plan), new Set(dugIn), promptClosed || guided),
    [draft.plan, dugIn, factionId, game.state, guided, promptClosed, scenario]
  );
  const closePrompt = useCallback(() => { putAway.add(promptKey); setPromptClosed(true); }, [promptKey]);
  if (step !== undefined && stepDone(step, happened)) closePrompt();
  const rows = useMemo(() => (choosingTarget(scenario, session) ? targetRowsOf(scenario, session) : []), [scenario, session]);
  const pins = useMemo(() => mapPins(scenario, session, rows), [rows, scenario, session]);
  const placeCard = useOrderCard(scenario, session, rows);
  const planned = useMemo(() => planOrders(draft.plan), [draft.plan]);
  const opened = card === "place" ? placeOf(session) : undefined;
  const ticked = placeUnitIds(session).length;
  const choosing = choosingTarget(scenario, session);
  // What the guided turn reads of the screen.
  const observation = useMemo(() => ({
    battles: 0,
    card: card === "place" || card === "orders" || card === "none" || card === "report" ? card : "other" as const,
    choosing,
    ...(opened === undefined ? {} : { opened }),
    plan: planned,
    scene: "planning" as const,
    ticked
  }), [card, choosing, opened, planned, ticked]);
  const close = useCallback(() => {
    if (draft.cursor.subject !== undefined) dispatch(openSubject(undefined));
    setCard("none");
  }, [dispatch, draft.cursor.subject]);
  useEscape(card !== "none", close);
  const promptWords = useMemo(() => (step === undefined ? undefined : {
    closeLabel: t("guide.close"),
    detail: t(step.words.detail, step.words.values),
    onClose: closePrompt,
    territoryId: step.target.territoryId,
    title: t(step.words.title, step.words.values)
  }), [closePrompt, step, t]);
  const guideWords = tutorialGuide ?? promptWords;
  const view = useMemo<MapView>(() => ({
    ...planningMapView(scenario, session, card === "place" ? pins : new Map()),
    ...(guideWords === undefined ? {} : { guide: guideWords }),
    // U-10: a tap opens the place's card, or picks a target or force of the open list; a tap on the sea closes the card.
    onSelectNothing: () => { if (draft.cursor.proposal === undefined) close(); },
    onSelectTerritory: (territoryId) => {
      dispatch(clickMapTerritory(territoryId));
      setCard("place");
    },
    // Revision 2: a unit of the opened stack ticks or unticks on the map as its row does in the card.
    onToggleUnit: (unitId) => { dispatch(toggleUnitChoice(unitId)); }
  }), [card, close, dispatch, draft.cursor.proposal, guideWords, pins, scenario, session]);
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
    onOpenItem: (itemId) => { openManifestItem(itemId); setCard("world"); },
    onOpenSide: (side) => { openSide(side); selectWorldTab("diplomacy"); setCard("world"); },
    onOpenTalk: (target) => { openTalk(target); selectWorldTab("diplomacy"); setCard("world"); },
    result: lastTurn === undefined ? undefined : { finalState: game.state, outcomes: lastTurn.outcomes },
    scenario,
    scoreState: game.state,
    seed: flavorKey(game.gameId),
    title: t("summary.title"),
    viewer: factionId
  });
  // Menu's Show me how starts the guided turn over, in a local Spain game.
  const asked = useAppSelector((state) => state.tutorial.wanted);
  const guideRows = canGuide(scenario, game) ? [{ icon: "book" as const, label: t("home.start.guide"), onPress: () => { dispatch(tutorialWanted()); } }] : [];
  const more = useMore({
    briefing: <BriefingView factionId={factionId} scenario={scenario} state={game.state} />,
    extra: guideRows,
    game: game.state,
    scenario,
    view
  });
  // Asked from Menu: Menu steps aside for the guide.
  useEffect(() => { if (asked) more.close(); }, [asked, more]);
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
      banner={(
        <CrisisBanner
          onDraw={(notice) => { startAccess(scenario, factionId, notice.crisis); selectWorldTab("diplomacy"); setCard("world"); }}
          onOpenPlace={openPlace}
          open={game.state.diplomacy?.crises ?? []}
          scenario={scenario}
          viewer={factionId}
        />
      )}
      bottomBar={<BottomBar items={items} label={faction.name} main={<EndTurnButton onPress={() => { setCard("orders"); }} pressed={card === "orders"} sent={sent} />} />}
      card={shownCard}
      frameHome
      game={game.state}
      overlay={(
        <>
          <MenuDialog onClose={more.close} open={more.open} page={more.shown} />
          {draft.breach === undefined ? null : <Suspense fallback={null}><BreachDialog scenario={scenario} session={session} /></Suspense>}
        </>
      )}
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
    <TutorialLoader factionId={factionId} game={game} observation={observation} onGuide={setTutorialGuide} scenario={scenario} />
    {/* Revision 3 (item 1): units dragged onto a place are ordered there. */}
    <DragLayer scenario={scenario} session={session} />
    </OpenProductionContext>
  );
}
