import { type JSX, useEffect, useMemo, useState } from "react";
import type { TerritoryId } from "../engine/types";
import { useAppDispatch, useRegistry, useSessionIn } from "../hooks";
import { record } from "../telemetry";
import type { MapView } from "../map/view";
import { victoryText } from "../presentation/turn/goals";
import { openSetup, startNextTurn } from "../state/gameActions";
import { selectRevealedOrders } from "../state/selectors";
import type { Session } from "../state/session";
import { sessionViewer } from "../state/viewer";
import { MapScreenFrame } from "./MapScreenFrame";
import { BottomBar, type BarItem } from "./shell/BottomBar";
import type { CardContent } from "./shell/CardHost";
import { useMore } from "./shell/useMore";
import { TopBar, type TopBarCard } from "./shell/TopBar";
import { turnCard, worldCard } from "./shell/TopCards";
import { MenuDialog } from "./shell/MenuDialog";
import { RevealedOrdersPanel } from "./ResultPanels";
import { SubTerritoryChanges } from "./report/SubTerritoryChanges";
import { TurnConditions } from "./report/TurnConditions";
import { Treasury } from "./report/Treasury";
import { useReportCard } from "./report/useReportCard";
import { openSide, openTalk } from "./diplomacy/nav";
import { manifestItemOpened, worldTabChosen } from "../state/uiSlice";
import { CrisisBanner } from "./CrisisBanner";
import { endedCrises } from "../presentation/diplomacy/crisis";
import { TutorialLoader } from "../tutorial/Loader";
import { battlesWorstFirst } from "../presentation/report/summary";
import { flavorKey } from "../presentation/battle/text";
import "../i18n/en/shell";
import "../i18n/en/summary";
import { useT } from "../i18n/useT";
import { LucideIcon } from "../components/icons/lucide";

type ResultSession = Extract<Session, { readonly phase: "resolution" | "game-over" }>;

/** Shared by the resolution and game-over routes. */
export function ResultsScreen(): JSX.Element {
  return <Results session={useSessionIn("resolution", "game-over")} />;
}

/** Which card the host shows: the report opens first, as the turn's news; the top bar opens its own. */
type Card = "none" | "report" | "orders" | TopBarCard;

function Results({ session }: { readonly session: ResultSession }): JSX.Element {
  const dispatch = useAppDispatch();
  useEffect(() => {
    record("report-opened", { turn: session.result.turnNumber });
  }, [session.result.turnNumber]);
  const t = useT();
  const { scenario } = useRegistry().require(session.game.scenarioId);
  const { game, result } = session;
  const [card, setCard] = useState<Card>("report");
  // Local UI state, never game state. Choosing the focused place again, or the sea, clears it.
  const [focused, setFocused] = useState<TerritoryId | undefined>(undefined);
  const victory = result.victory;
  const over = session.phase === "game-over";
  const ending = over && victory !== undefined ? victoryText(scenario, victory) : undefined;
  const title = ending?.title ?? t("summary.resolution");
  const viewer = sessionViewer(session);
  const report = useReportCard({
    controlChanges: result.controlChanges,
    extra: (
      <>
        <SubTerritoryChanges result={result} scenario={scenario} />
        <TurnConditions result={result} scenario={scenario} viewer={viewer} />
        <Treasury result={result} scenario={scenario} viewer={viewer} />
      </>
    ),
    focusedTerritoryId: focused,
    ...(ending === undefined
      ? {}
      : {
          lead: (
            <section className="pane-section victory-callout">
              <p>{ending.line}</p>
            </section>
          )
        }),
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
    result,
    scenario,
    scoreState: result.finalState,
    seed: flavorKey(game.gameId),
    title: t(over ? "summary.result" : "summary.turnReport"),
    viewer
  });
  // A place with a battle folds open its battle in the report (any other place, what
  // happened there); the focused place again folds its own battle shut, the others staying open.
  const focusOn = (territoryId: TerritoryId, again: boolean): void => {
    setFocused(again ? undefined : territoryId);
    setCard("report");
    if (again) report.closeBattleAt(territoryId);
    else report.openBattleAt(territoryId);
  };
  // A tap on the focused place again lets it go; a row of the Funds detail always opens its place.
  const focus = (territoryId: TerritoryId): void => {
    focusOn(territoryId, focused === territoryId);
  };
  const openPlace = (territoryId: TerritoryId): void => {
    focusOn(territoryId, false);
  };
  const clearFocus = (): void => {
    setFocused(undefined);
  };
  const view: MapView = {
    changedTerritoryIds: result.controlChanges.map((change) => change.territoryId),
    destinationIds: [],
    ...(focused === undefined ? {} : { focusedTerritoryId: focused }),
    onSelectNothing: clearFocus,
    onSelectTerritory: focus,
    orderedUnitIds: new Set(),
    outcomes: result.outcomes,
    plannedOrders: [],
    selectedUnitIds: new Set()
  };
  const more = useMore({ scenario });
  const top = { scenario, state: result.finalState, viewer };
  const cards: Readonly<Record<Exclude<Card, "none">, () => CardContent>> = {
    orders: () => ({
      body: <RevealedOrdersPanel revealed={selectRevealedOrders(session)} scenario={scenario} />,
      title: t("shell.bar.orders")
    }),
    report: () => report.card,
    turn: () => turnCard(top),
    world: () => worldCard(top, t("shell.top.world"))
  };
  const shownCard: CardContent | undefined = card === "none" ? undefined : cards[card]();
  const toggle = (next: Exclude<Card, "none">): void => {
    report.closeBattle();
    setCard(card === next ? "none" : next);
  };
  const items: readonly BarItem[] = [
    {
      icon: "map",
      id: "map",
      label: t("shell.bar.map"),
      onPress: () => {
        setCard("none");
      },
      pressed: card === "none"
    },
    {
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
  const main = over ? (
    <button className="main-button with-icon" onClick={() => dispatch(openSetup())} type="button">
      <LucideIcon name="plus" />
      {t("shell.bar.newCampaign")}
    </button>
  ) : (
    <button className="main-button with-icon" onClick={() => dispatch(startNextTurn())} type="button">
      <LucideIcon name="play" />
      {t("shell.bar.planTurn")}
    </button>
  );

  // The guided turn's last step: a battle of this report (tutorial).
  const battles = useMemo(() => battlesWorstFirst(result.outcomes, viewer).length, [result.outcomes, viewer]);
  const observation = useMemo(
    () => ({
      battles,
      card: card === "report" ? ("report" as const) : ("other" as const),
      choosing: false,
      // The game is over: whether the viewer is among the winners (the guide's last line).
      ...(over
        ? { over: { won: viewer !== undefined && (result.victory?.factionIds.includes(viewer) ?? false) } }
        : {}),
      plan: [],
      scene: "results" as const,
      ticked: 0
    }),
    [battles, card, over, result.victory, viewer]
  );
  // A crisis the viewer is in: its place opens on the map, and the other side's card on Diplomacy (treaties are drawn up while a turn is planned).
  const banner = (
    <CrisisBanner
      ended={endedCrises(result.outcomes)}
      onDraw={(notice) => {
        dispatch(openSide(notice.counterpart));
        dispatch(worldTabChosen("diplomacy"));
        setCard("world");
      }}
      onOpenPlace={openPlace}
      open={result.finalState.diplomacy?.crises ?? []}
      prefill={false}
      scenario={scenario}
      viewer={viewer}
    />
  );
  return (
    <>
      {viewer === undefined ? null : (
        <TutorialLoader factionId={viewer} game={game} observation={observation} scenario={scenario} />
      )}
      <MapScreenFrame
        banner={banner}
        bottomBar={<BottomBar items={items} label={title} main={main} />}
        card={shownCard}
        game={game.state}
        overlay={<MenuDialog onClose={more.close} open={more.open} page={more.shown} />}
        label={title}
        onCloseCard={() => {
          setCard("none");
        }}
        scenarioId={game.scenarioId}
        topBar={
          <TopBar
            menuOpen={more.open}
            onMenu={more.openMenu}
            onOpen={toggle}
            onOpenPlace={openPlace}
            scenario={scenario}
            shown={card === "turn" || card === "world" ? card : undefined}
            state={result.finalState}
            {...(viewer === undefined ? {} : { viewer })}
          />
        }
        view={view}
        {...(viewer === undefined ? {} : { viewer })}
      />
    </>
  );
}
