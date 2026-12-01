import type { Scenario } from "../../engine/types";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/card";
import { actionLabel } from "../../presentation/placeCard";
import { missionName, type TargetRow } from "../../presentation/forecast";
import { territoryName, unitName } from "../../presentation/text";
import { cancelProposal, openSubject } from "../../state/gameSlice";
import { placeOf, type PlanningSession, targetTerritory } from "../../state/planning";
import type { CardContent } from "../shell/CardHost";
import { PlaceCard, UnitCard } from "./PlaceCard";
import { BuildList, Forecast, ForecastFooter, ForcesList, MissionList, RecruitList, TargetList } from "./ProposalCards";
import { choosingTarget, forecastOf } from "./proposalViews";

/**
 * The card the cursor calls for (patterns 1 and 2): a place's or a unit's card, an action's list,
 * or its forecast. Back goes one step, as `cancelProposal` does; from a unit's card, to its place.
 * `rows` is the open target list, worked out once for the card and the map's pins.
 */
export function useOrderCard(scenario: Scenario, session: PlanningSession, rows: readonly TargetRow[]): CardContent | undefined {
  const t = useT();
  const dispatch = useAppDispatch();
  const { cursor } = session.draft;
  const { proposal, subject } = cursor;
  const territoryId = placeOf(session);
  if (subject === undefined || territoryId === undefined) return undefined;
  const place = territoryName(scenario, territoryId);
  const props = { scenario, session };
  const toPlace = { label: place, onBack: () => dispatch(openSubject({ kind: "place", territoryId })) };
  if (proposal === undefined) {
    return subject.kind === "place"
      ? { body: <PlaceCard {...props} territoryId={territoryId} />, title: place }
      : { back: toPlace, body: <UnitCard {...props} unitId={subject.unitId} />, title: unitName(scenario, subject.unitId) };
  }
  const opener = subject.kind === "place" ? place : unitName(scenario, subject.unitId);
  const back = (label: string) => ({ label, onBack: () => dispatch(cancelProposal()) });
  const [unitId] = proposal.unitIds;
  switch (proposal.action) {
    case "recruit":
      return { back: back(opener), body: <RecruitList {...props} />, tall: true, title: t("card.recruitTitle", { place }) };
    case "build":
      return { back: back(opener), body: <BuildList {...props} />, tall: true, title: t("card.buildTitle", { place }) };
    case "invade":
    case "reinforce": {
      const view = forecastOf(scenario, session);
      return {
        back: back(opener),
        body: view === undefined ? null : <ForcesList {...props} view={view} />,
        footer: <ForecastFooter elsewhere={false} ready={proposal.unitIds.length > 0} />,
        tall: true,
        title: view?.title ?? actionLabel(proposal.action)
      };
    }
    case "fly":
      if (proposal.mission === undefined && unitId !== undefined) {
        return { back: back(opener), body: <MissionList {...props} unitId={unitId} />, title: t("card.missions", { unit: opener }) };
      }
      break;
    default:
      break;
  }
  if (choosingTarget(scenario, session)) {
    const raid = proposal.mission === "raid" && proposal.target !== undefined ? targetTerritory(scenario, proposal.target) : undefined;
    const title = raid !== undefined ? t("card.districtsOf")
      : proposal.action === "fly" && proposal.mission !== undefined ? t("card.targetsFly", { mission: missionName(proposal.mission) })
        : proposal.action === "withdraw" ? t("card.targetsWithdraw", { place }) : t("card.targetsMove", { place });
    return { back: back(raid === undefined ? opener : t("card.back")), body: <TargetList {...props} label={title} rows={rows} />, title };
  }
  const view = forecastOf(scenario, session);
  if (view === undefined) return { back: back(opener), body: null, title: actionLabel(proposal.action) };
  const fromList = proposal.action === "move" || proposal.action === "withdraw" || proposal.action === "fly";
  return {
    back: back(fromList ? t("card.back") : opener),
    body: <Forecast {...props} view={view} />,
    footer: <ForecastFooter elsewhere={fromList} />,
    title: view.title
  };
}
