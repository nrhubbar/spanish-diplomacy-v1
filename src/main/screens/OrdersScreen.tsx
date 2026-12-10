import {
  type JSX,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useState
} from "react";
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
import { flavorKey } from "../presentation/battle/text";
import type { TodoOpen } from "../presentation/orders/orderList";
import { turnPrompt } from "../presentation/orders/turnPrompt";
import { type BarCard, type HostCard, hostModel, hostReducer, initialHost } from "../presentation/screens/orders/host";
import { clickMapTerritory, openSubject, toggleUnitChoice } from "../state/gameActions";
import { placeOf, placeUnitIds, planOrders, type PlanningSession } from "../state/planning";
import { canGuide } from "../tutorial/eligibility";
import { TutorialLoader } from "../tutorial/Loader";
import { guideHolds, tutorialWanted } from "../state/tutorialSlice";
import { BriefingView } from "./BriefingView";
import { DragLayer } from "./DragLayer";
import { ordersCard } from "./cards/OrdersCard";
import { productionCard } from "./cards/ProductionCard";
import { choosingTarget, mapPins, targetRowsOf } from "./cards/proposalViews";
import { useOrderCard } from "./cards/useOrderCard";
import { MapScreenFrame } from "./MapScreenFrame";
import { BottomBar, type BarItem } from "./shell/BottomBar";
import type { CardContent } from "./shell/CardHost";
import { useMore } from "./shell/useMore";
import { useReportCard } from "./report/useReportCard";
import { openSide, openTalk } from "./diplomacy/nav";
import { builderOpened, manifestItemOpened, promptPutAway, worldTabChosen } from "../state/uiSlice";
import { accessBuild } from "../presentation/screens/diplomacy/starts";
import { CrisisBanner } from "./CrisisBanner";
import { TopBar } from "./shell/TopBar";
import { turnCard, worldCard } from "./shell/TopCards";
import { MenuDialog } from "./shell/MenuDialog";
import { useEscape } from "./shell/useEscape";

// The warning before an order that would break a promise: fetched the first time one is held back.
const BreachDialog = lazy(() => import("./diplomacy/BreachDialog"));

export function OrdersScreen(): JSX.Element {
  const session = useSessionIn("planning");
  const registry = useRegistry();
  return <Orders scenario={registry.require(session.game.scenarioId).scenario} session={session} />;
}

function Orders({
  scenario,
  session
}: {
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}): JSX.Element {
  const dispatch = useAppDispatch();
  const t = useT();
  const { draft, factionId, game } = session;
  const faction = requireFaction(scenario, factionId);
  const subjectOpen = draft.cursor.subject !== undefined;
  const [{ card }, host] = useReducer(hostReducer, subjectOpen, initialHost);
  const setCard = useCallback((next: HostCard) => {
    host({ card: next, kind: "opened" });
  }, []);
  // A refusal from the host while no card is open opens the card that says it. Before paint, so the map never shows without it.
  useLayoutEffect(() => {
    if (draft.feedback !== undefined) host({ kind: "refused", subjectOpen });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new refusal opens the card, not a later change of place.
  }, [draft.feedback]);
  // Online: once this side's orders are sent the Orders list closes and the map shows; they can be reopened and changed until the turn is played.
  const sent = game.ready.includes(factionId);
  useLayoutEffect(() => {
    if (sent) host({ kind: "sent" });
  }, [sent]);
  // The first prompt: turn 1 only, until the player does anything else.
  const dugIn = useAppSelector((state) => state.standing.dugIn);
  const promptKey = `${game.gameId}:${factionId}`;
  // The guided first turn (tutorial), when it runs, takes this prompt's place.
  const guided = useAppSelector((state) => guideHolds(state, game.gameId));
  const [tutorialGuide, setTutorialGuide] = useState<GuideView | undefined>(undefined);
  const promptClosed = useAppSelector((state) => state.ui.putAway.includes(promptKey));
  const planned = useMemo(() => planOrders(draft.plan), [draft.plan]);
  const step = useMemo(
    () => turnPrompt(scenario, game.state, factionId, planned, new Set(dugIn), promptClosed || guided),
    [dugIn, factionId, game.state, guided, planned, promptClosed, scenario]
  );
  const model = hostModel(card, draft.plan.entries.length, step);
  const closePrompt = useCallback(() => {
    dispatch(promptPutAway(promptKey));
  }, [dispatch, promptKey]);
  // Done by what the player did: put away for good (it is already hidden).
  useLayoutEffect(() => {
    if (model.promptDone) closePrompt();
  }, [closePrompt, model.promptDone]);
  const rows = useMemo(
    () => (choosingTarget(scenario, session) ? targetRowsOf(scenario, session) : []),
    [scenario, session]
  );
  const pins = useMemo(() => mapPins(scenario, session, rows), [rows, scenario, session]);
  const placeCard = useOrderCard(scenario, session, rows);
  const opened = card === "place" ? placeOf(session) : undefined;
  const ticked = placeUnitIds(session).length;
  const choosing = choosingTarget(scenario, session);
  // What the guide reads of the screen. World's tab is the one it shows (a tab the game lacks falls to Standing, as World does).
  const storedTab = useAppSelector((state) => state.ui.view.worldTab);
  const worldTab =
    storedTab === "manifest" && scenario.manifest === undefined
      ? "standing"
      : storedTab === "diplomacy" && scenario.diplomacy === undefined
        ? "standing"
        : storedTab;
  const observation = useMemo(
    () => ({
      battles: 0,
      card: model.observed,
      choosing,
      ...(opened === undefined ? {} : { opened }),
      plan: planned,
      scene: "planning" as const,
      ticked,
      ...(card === "world" ? { world: worldTab } : {})
    }),
    [card, choosing, model.observed, opened, planned, ticked, worldTab]
  );
  const close = useCallback(() => {
    if (draft.cursor.subject !== undefined) dispatch(openSubject(undefined));
    host({ kind: "closed" });
  }, [dispatch, draft.cursor.subject]);
  useEscape(card !== "none", close);
  const { prompt } = model;
  const promptWords = useMemo(
    () =>
      prompt === undefined
        ? undefined
        : {
            closeLabel: t("guide.close"),
            detail: t(prompt.words.detail, prompt.words.values),
            onClose: closePrompt,
            territoryId: prompt.target.territoryId,
            title: t(prompt.words.title, prompt.words.values)
          },
    [closePrompt, prompt, t]
  );
  const guideWords = tutorialGuide ?? promptWords;
  const view = useMemo<MapView>(
    () => ({
      ...planningMapView(scenario, session, card === "place" ? pins : new Map()),
      ...(guideWords === undefined ? {} : { guide: guideWords }),
      // A tap opens the place's card, or picks a target or force of the open list; a tap on the sea closes the card.
      onSelectNothing: () => {
        if (draft.cursor.proposal === undefined) close();
      },
      onSelectTerritory: (territoryId) => {
        dispatch(clickMapTerritory(territoryId));
        setCard("place");
      },
      // A unit of the opened stack ticks or unticks on the map as its row does in the card.
      onToggleUnit: (unitId) => {
        dispatch(toggleUnitChoice(unitId));
      }
    }),
    [card, close, dispatch, draft.cursor.proposal, guideWords, pins, scenario, session, setCard]
  );
  const openFromList = (open: TodoOpen): void => {
    dispatch(openSubject(open));
    setCard("place");
  };
  // A territory row of the Funds detail opens that place, as a row of Still to do does.
  const openPlace = useCallback(
    (territoryId: TerritoryId): void => {
      dispatch(openSubject({ kind: "place", territoryId }));
      setCard("place");
    },
    [dispatch, setCard]
  );
  // The side's Production card, from the Funds detail and the Orders list.
  const openProduction = useCallback((): void => {
    setCard("production");
  }, [setCard]);
  const lastTurn = game.history.at(-1);
  const report = useReportCard({
    onOpenItem: (itemId) => {
      dispatch(manifestItemOpened(itemId));
      setCard("world");
    },
    onOpenSide: (side) => {
      dispatch(openSide(side));
      dispatch(worldTabChosen("diplomacy"));
      setCard("world");
    },
    onOpenTalk: (target) => {
      dispatch(openTalk(target));
      dispatch(worldTabChosen("diplomacy"));
      setCard("world");
    },
    result: lastTurn === undefined ? undefined : { finalState: game.state, outcomes: lastTurn.outcomes },
    scenario,
    scoreState: game.state,
    seed: flavorKey(game.gameId),
    title: t("summary.title"),
    viewer: factionId
  });
  // Menu's Show me how starts the guided turn over, in a local Spain game.
  const asked = useAppSelector((state) => state.tutorial.wanted);
  const guideRows = canGuide(scenario, game)
    ? [
        {
          icon: "book" as const,
          label: t("home.start.guide"),
          onPress: () => {
            dispatch(tutorialWanted());
          }
        }
      ]
    : [];
  const more = useMore({
    briefing: <BriefingView factionId={factionId} scenario={scenario} state={game.state} />,
    extra: guideRows,
    game: game.state,
    scenario,
    view
  });
  // Asked from Menu: Menu steps aside for the guide.
  useEffect(() => {
    if (asked) more.close();
  }, [asked, more]);
  const top = { scenario, state: game.state, viewer: factionId };
  const cards: Readonly<Record<BarCard, () => CardContent>> = {
    orders: () =>
      ordersCard({ onOpen: openFromList, onOpenProduction: openProduction, scenario, session }, t("orders.title")),
    production: () => productionCard({ onOpenPlace: openPlace, scenario, session }, t("buy.productionTitle")),
    report: () => report.card,
    turn: () => turnCard(top),
    world: () => worldCard(top, t("shell.top.world"))
  };
  const shownCard: CardContent | undefined = card === "place" ? placeCard : card === "none" ? undefined : cards[card]();
  /** The bars' buttons open their card at its start, and close it when it shows. */
  const toggle = (next: BarCard): void => {
    if (card !== next) report.closeBattle();
    host({ card: next, kind: "toggled" });
  };
  const items: readonly BarItem[] = [
    { icon: "map", id: "map", label: t("shell.bar.map"), onPress: close, pressed: shownCard === undefined },
    {
      count: planned.length,
      icon: "list",
      id: "orders",
      label: t("shell.bar.orders"),
      onPress: () => {
        toggle("orders");
      },
      pressed: card === "orders"
    },
    {
      icon: "report",
      id: "report",
      label: t("shell.bar.report"),
      onPress: () => {
        toggle("report");
      },
      pressed: card === "report"
    }
  ];

  return (
    <OpenProductionContext value={openProduction}>
      <MapScreenFrame
        banner={
          <CrisisBanner
            onDraw={(notice) => {
              dispatch(builderOpened(accessBuild(scenario, factionId, notice.crisis)));
              dispatch(worldTabChosen("diplomacy"));
              setCard("world");
            }}
            onOpenPlace={openPlace}
            open={game.state.diplomacy?.crises ?? []}
            scenario={scenario}
            viewer={factionId}
          />
        }
        bottomBar={
          <BottomBar
            items={items}
            label={faction.name}
            main={
              <EndTurnButton
                onPress={() => {
                  setCard("orders");
                }}
                pressed={card === "orders"}
                sent={sent}
              />
            }
          />
        }
        card={shownCard}
        frameHome
        game={game.state}
        overlay={
          <>
            <MenuDialog onClose={more.close} open={more.open} page={more.shown} />
            {draft.breach === undefined ? null : (
              <Suspense fallback={null}>
                <BreachDialog scenario={scenario} session={session} />
              </Suspense>
            )}
          </>
        }
        label={t("orders.screenLabel", { side: faction.name })}
        onCloseCard={close}
        scenarioId={game.scenarioId}
        topBar={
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
        }
        view={view}
        viewer={factionId}
      />
      <TutorialLoader
        factionId={factionId}
        game={game}
        observation={observation}
        onGuide={setTutorialGuide}
        scenario={scenario}
      />
      {/* Units dragged onto a place are ordered there. */}
      <DragLayer scenario={scenario} session={session} />
    </OpenProductionContext>
  );
}
