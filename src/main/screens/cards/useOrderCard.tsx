import { useCallback, useState } from "react";
import type { Scenario, TerritoryId } from "../../engine/types";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/card";
import { actionLabel } from "../../presentation/card/orderRows";
import { placeCardTall } from "../../presentation/card/unitRows";
import { missionName, type TargetRow } from "../../presentation/orders/forecast";
import { territoryName, unitName } from "../../presentation/words/names";
import { cancelProposal, openSubject } from "../../state/gameActions";
import { offersHere, placeOf, type PlanningSession, proposalMission, targetTerritory } from "../../state/planning";
import type { CardContent } from "../shell/CardHost";
import { PlaceCard, UnitCard } from "./PlaceCard";
import { Forecast, ForcesList, GiveButton, TargetList } from "./ProposalCards";
import { choosingTarget, forecastOf } from "./proposalViews";

/**
 * The card the cursor calls for (patterns 1 and 2): a place's or a unit's card, an action's list,
 * or its forecast (Disband, Sack) with Give the order at the end of its scroll. Back goes one step, as `cancelProposal` does; from a unit's card, to its place.
 * `rows` is the open target list, worked out once for the card and the map's pins.
 */
export function useOrderCard(
  scenario: Scenario,
  session: PlanningSession,
  rows: readonly TargetRow[]
): CardContent | undefined {
  const t = useT();
  const dispatch = useAppDispatch();
  const { cursor } = session.draft;
  const { proposal, subject } = cursor;
  const territoryId = placeOf(session);
  // The place whose Units section is open (units-fold): it starts closed with each place's card and
  // outlives the cards of a proposal there; another place, or none, closes it.
  const [unitsOpenAt, setUnitsOpenAt] = useState<TerritoryId | undefined>(undefined);
  if (unitsOpenAt !== undefined && unitsOpenAt !== territoryId) setUnitsOpenAt(undefined);
  const onUnitsOpenChange = useCallback(
    (open: boolean) => {
      setUnitsOpenAt(open ? territoryId : undefined);
    },
    [territoryId]
  );
  if (subject === undefined || territoryId === undefined) return undefined;
  const place = territoryName(scenario, territoryId);
  const props = { scenario, session };
  const toPlace = { label: place, onBack: () => dispatch(openSubject({ kind: "place", territoryId })) };
  // An enemy or contested place's card holds its invasion, so an invasion open there keeps the card.
  if (proposal === undefined || proposal.action === "invade") {
    if (subject.kind === "unit")
      return {
        back: toPlace,
        body: <UnitCard {...props} territoryId={territoryId} unitId={subject.unitId} />,
        title: unitName(scenario, subject.unitId)
      };
    const offers = offersHere(scenario, session);
    return {
      body: (
        <PlaceCard
          {...props}
          offers={offers}
          onUnitsOpenChange={onUnitsOpenChange}
          territoryId={territoryId}
          unitsOpen={unitsOpenAt === territoryId}
        />
      ),
      tall: placeCardTall(session.game.state, session.factionId, territoryId, offers),
      title: place
    };
  }
  const opener = subject.kind === "place" ? place : unitName(scenario, subject.unitId);
  const back = (label: string) => ({ label, onBack: () => dispatch(cancelProposal()) });
  if (proposal.action === "reinforce") {
    const view = forecastOf(scenario, session);
    return {
      back: back(opener),
      body: view === undefined ? null : <ForcesList {...props} picked={proposal.unitIds} view={view} />,
      tall: true,
      title: view?.title ?? actionLabel(proposal.action)
    };
  }
  const mission = proposalMission(proposal);
  if (choosingTarget(scenario, session)) {
    const raid =
      proposal.action === "raid" && proposal.target !== undefined
        ? targetTerritory(scenario, proposal.target)
        : undefined;
    const title =
      raid !== undefined
        ? t("card.districtsOf")
        : mission !== undefined
          ? t("card.targetsFly", { mission: missionName(mission) })
          : proposal.action === "withdraw"
            ? t("card.targetsWithdraw", { place })
            : t("card.targetsMove", { place });
    return {
      back: back(raid === undefined ? opener : t("card.back")),
      body: <TargetList {...props} label={title} rows={rows} />,
      title
    };
  }
  const view = forecastOf(scenario, session);
  if (view === undefined) return { back: back(opener), body: null, title: actionLabel(proposal.action) };
  const fromList = proposal.action === "move" || proposal.action === "withdraw" || mission !== undefined;
  return {
    back: back(fromList ? t("card.back") : opener),
    body: (
      <>
        <Forecast {...props} view={view} />
        <GiveButton />
      </>
    ),
    title: view.title
  };
}
