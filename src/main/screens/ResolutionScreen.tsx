import { type JSX, useState } from "react";
import type { TerritoryId } from "../engine/types";
import { useAppDispatch, useAppSelector, useRegistry, useSessionIn } from "../hooks";
import type { MapView } from "../map/view";
import { listNames, factionName } from "../presentation/text";
import { openSetup, startNextTurn } from "../state/gameSlice";
import { selectRevealedOrders } from "../state/selectors";
import type { Session } from "../state/session";
import { sessionViewer } from "../state/viewer";
import { MapScreenFrame } from "./MapScreenFrame";
import { BottomBar, type BarItem } from "./shell/BottomBar";
import type { CardContent } from "./shell/CardHost";
import { useMore } from "./shell/useMore";
import { TopBar } from "./shell/TopBar";
import { RevealedOrdersPanel } from "./ResultPanels";
import { SubTerritoryChanges } from "./report/SubTerritoryChanges";
import { TurnConditions } from "./report/TurnConditions";
import { Treasury } from "./report/Treasury";
import { useReportCard } from "./report/useReportCard";
import { flavorKey } from "../presentation/battleText";
import "../i18n/en/shell";
import "../i18n/en/summary";
import { useT } from "../i18n/useT";

type ResultSession = Extract<Session, { readonly phase: "resolution" | "game-over" }>;

/** Shared by the resolution and game-over routes. */
export function ResultsScreen(): JSX.Element {
  return <Results session={useSessionIn("resolution", "game-over")} />;
}


/** Which card the host shows: the report opens first, as the turn's news. */
type Card = "none" | "report" | "orders" | "more";

function Results({ session }: { readonly session: ResultSession }): JSX.Element {
  const dispatch = useAppDispatch();
  const t = useT();
  const { scenario } = useRegistry().require(session.game.scenarioId);
  const { game, result } = session;
  const seed = useAppSelector((state) => state.game.view?.seed);
  const [card, setCard] = useState<Card>("report");
  // F1: local UI state, never game state. Choosing the focused place again, or the sea, clears it.
  const [focused, setFocused] = useState<TerritoryId | undefined>(undefined);
  const victory = result.victory;
  const winners = victory === undefined ? "" : listNames(victory.factionIds.map((id) => factionName(scenario, id)));
  const over = session.phase === "game-over";
  const shared = victory !== undefined && victory.factionIds.length > 1;
  const title = over && victory !== undefined
    ? t(shared ? "summary.shareVictory" : "summary.wins", { winners })
    : t("summary.resolution");
  const victoryLine = victory === undefined ? "" : {
    cities: t(shared ? "summary.sharedCities" : "summary.wonCities", { winners }),
    shared: t("summary.sharedClaims", { winners }),
    territories: t(shared ? "summary.sharedTerritories" : "summary.wonTerritories", { winners })
  }[victory.condition];
  const viewer = sessionViewer(session);
  const report = useReportCard({
    controlChanges: result.controlChanges,
    extra: (
      <>
        <SubTerritoryChanges result={result} scenario={scenario} />
        <TurnConditions result={result} scenario={scenario} />
        <Treasury result={result} scenario={scenario} viewer={viewer} />
      </>
    ),
    focusedTerritoryId: focused,
    ...(over && victory !== undefined
      ? {
          lead: (
            <section className="pane-section victory-callout">
              <p>{victoryLine}</p>
              {seed === undefined ? null : <p className="game-seed">{t("summary.seed", { seed })}</p>}
            </section>
          )
        }
      : {}),
    result,
    scenario,
    scoreState: result.finalState,
    seed: flavorKey(game.gameId),
    onBack: () => { setFocused(undefined); },
    title: t(over ? "summary.result" : "summary.turnReport"),
    viewer
  });
  // U-23: a place with a battle opens its battle card; any other place, what happened there.
  const focus = (territoryId: TerritoryId): void => {
    const again = focused === territoryId;
    setFocused(again ? undefined : territoryId);
    setCard("report");
    if (again || !report.openBattleAt(territoryId)) report.closeBattle();
  };
  const clearFocus = (): void => { setFocused(undefined); };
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
  const more = useMore({ game: game.state, scenario, view });
  const shownCard: CardContent | undefined = card === "report"
    ? report.card
    : card === "orders"
      ? { body: <RevealedOrdersPanel revealed={selectRevealedOrders(session)} scenario={scenario} />, title: t("shell.bar.orders") }
      : card === "more"
        ? more.card
        : undefined;
  const toggle = (next: Card) => () => {
    report.closeBattle();
    more.reset();
    setCard(card === next ? "none" : next);
  };
  const items: readonly BarItem[] = [
    { icon: "map", id: "map", label: t("shell.bar.map"), onPress: () => { setCard("none"); }, pressed: card === "none" },
    { icon: "list", id: "orders", label: t("shell.bar.orders"), onPress: toggle("orders"), pressed: card === "orders" },
    { icon: "report", id: "report", label: t("shell.bar.report"), onPress: toggle("report"), pressed: card === "report" },
    { icon: "more", id: "more", label: t("shell.bar.more"), onPress: toggle("more"), pressed: card === "more" }
  ];
  const main = over
    ? <button className="main-button" onClick={() => dispatch(openSetup())} type="button">{t("shell.bar.newCampaign")}</button>
    : <button className="main-button" onClick={() => dispatch(startNextTurn())} type="button">{t("shell.bar.planTurn", { turn: result.finalState.turnNumber + 1 })}</button>;

  return (
    <MapScreenFrame
      bottomBar={<BottomBar items={items} label={title} main={main} />}
      card={shownCard}
      game={game.state}
      label={title}
      onCloseCard={() => { setCard("none"); }}
      scenarioId={game.scenarioId}
      topBar={<TopBar scenario={scenario} state={result.finalState} {...(viewer === undefined ? {} : { viewer })} />}
      view={view}
      {...(viewer === undefined ? {} : { viewer })}
    />
  );
}
