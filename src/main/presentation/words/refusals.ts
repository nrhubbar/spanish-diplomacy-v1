import {
  requireBuilding,
  requireDevelopment,
  requireFaction,
  requirePassName,
  requireResource,
  requireSubTerritory,
  requireTerritory,
  requireUnitType
} from "../../engine/lookup";
import type { RailShortage, RecruitRequirement, Refusal, Scenario, TerritoryId } from "../../engine/types";
import { treatyRefusalText } from "../diplomacy/treatyWords";
import { manifestWords } from "../manifest/registry";
import { moveModeName, scenarioFeatures } from "../rules/features";
import { listNames } from "./names";
import { t } from "../../i18n";
import "../../i18n/en/refusals";

/**
 * The engine's refusals in words. The engine says why with a code and ids (`Refusal`); these
 * functions are the only place the sentences are written. Every switch covers every code, so a
 * new one does not compile until it has words.
 */

/** One refusal as a plain sentence. */
export function refusalText(scenario: Scenario, refusal: Refusal): string {
  switch (refusal.code) {
    // Any order.
    case "no-case-for-war":
      return t("refusals.noCaseForWar", { side: requireFaction(scenario, refusal.against).name });
    case "case-needed":
      return t("refusals.caseNeeded", { faction: requireFaction(scenario, refusal.against).name });
    case "one-order-per-unit":
      return t("refusals.oneOrderPerUnit");
    case "order-of-another-faction":
      return t("refusals.orderOfAnotherFaction");
    case "order-unavailable":
      return t("refusals.orderUnavailable");
    case "submission-of-another-faction":
      return t("refusals.submissionOfAnotherFaction");
    case "unit-elsewhere":
      return t("refusals.unitElsewhere");
    case "unit-of-another-faction":
      return t("refusals.unitOfAnotherFaction");
    case "unknown-unit":
      return t("refusals.unknownUnit");
    // Moves and routes.
    case "cannot-fight-alone":
      return t("refusals.cannotFightAlone");
    case "demoralized-attack":
      return t("refusals.demoralizedAttack");
    case "dig-in-demoralized":
      return t("refusals.digInDemoralized");
    case "enemy-ground-on-the-way":
      return t("refusals.enemyGroundOnTheWay", { faction: requireFaction(scenario, refusal.factionId).name });
    case "foot-only":
      return t("refusals.footOnly");
    case "hostile-fleet-in-zone":
      return t("refusals.hostileFleetInZone");
    case "hostile-fleet-on-the-way":
      return t("refusals.hostileFleetOnTheWay");
    case "ship-needs-port":
      return t("refusals.shipNeedsPort");
    case "ships-keep-to-the-sea":
      return t("refusals.shipsKeepToTheSea");
    case "lane-port-not-held":
      return t("refusals.lanePortNotHeld");
    case "lane-used":
      return t("refusals.laneUsed");
    case "march-neighbours-only":
      return t("refusals.marchNeighboursOnly", { mode: moveModeName(scenario, "march") });
    case "motor-contested-ground":
      return t("refusals.motorContestedGround", { mode: moveModeName(scenario, "motor") });
    case "motor-needs-road":
      return t(
        scenario.linkModifiers.road?.motorLevel === "main" ? "refusals.motorNeedsMainRoad" : "refusals.motorNeedsRoad",
        { mode: moveModeName(scenario, "motor") }
      );
    case "motor-needs-trucks":
      // Without trucks in the scenario, only an army that is all mounted goes this way.
      return t(scenarioFeatures(scenario).trucks ? "refusals.motorNeedsTrucks" : "refusals.motorNeedsMounts", {
        mode: moveModeName(scenario, "motor")
      });
    case "motor-pass-closed":
      return t("refusals.motorPass", {
        mode: moveModeName(scenario, "motor"),
        pass: requirePassName(scenario, ...refusal.link)
      });
    case "motor-too-far":
      return t("refusals.motorReach", { count: refusal.territories, mode: moveModeName(scenario, "motor") });
    case "no-border-from-pocket":
      return t("refusals.noBorderFromPocket");
    case "no-rail-line":
      return t("refusals.noRailLine");
    case "no-rail-to-capital":
      return t("refusals.noRailToCapital");
    case "no-sea-lane":
      return t("refusals.noSeaLane");
    case "move-needs-building":
      return t("refusals.moveNeedsBuilding", { building: requireBuilding(scenario, refusal.buildingId).name });
    case "not-connected":
      return t("refusals.notConnected");
    case "out-of-reach":
      return t("refusals.outOfReach");
    case "port-full":
      return t("refusals.portFull");
    case "rebase-needs-own-ground":
      return t("refusals.rebaseNeedsOwnGround");
    case "rail-full":
      return railFullText(scenario, refusal);
    case "route-ends-elsewhere":
      return t("refusals.routeEndsElsewhere");
    case "route-repeats-territory":
      return t("refusals.routeRepeatsTerritory");
    case "route-shape":
      return t("refusals.routeShape");
    case "same-destination":
      return t("refusals.sameDestination");
    case "sea-closed":
      return t("refusals.seaClosed");
    case "unit-cannot-move":
      return t("refusals.unitCannotMove");
    // Contested ground.
    case "move-in-contested-ground":
      return t("refusals.moveInContestedGround");
    case "unit-cannot-withdraw":
      return t("refusals.unitCannotWithdraw");
    case "withdraw-no-way-out":
      return t("refusals.withdrawNoWayOut");
    case "withdraw-not-contested":
      return t("refusals.withdrawNotContested");
    case "withdraw-target":
      return t("refusals.withdrawTarget");
    // Air missions and generals.
    case "grounded-by-weather":
      return t("refusals.groundedByWeather");
    case "mission-needs-aircraft":
      return t("refusals.missionNeedsAircraft");
    case "mission-not-flown":
      return t("refusals.wrongMission", { type: requireUnitType(scenario, refusal.unitTypeId).name });
    case "no-airfield":
      return t("refusals.noAirfield");
    case "raid-own-ground":
      return t("refusals.raidOwnGround");
    case "recon-own-ground":
      return t("refusals.reconOwnGround");
    case "sack-needs-general":
      return t("refusals.sackNeedsGeneral");
    case "support-full":
      return t("refusals.supportFull", { max: refusal.max });
    case "target-out-of-range":
      return t("refusals.targetOutOfRange");
    case "unknown-target":
      return t("refusals.unknownTarget");
    // Building and link works.
    case "already-built":
      return t("refusals.alreadyBuilt");
    case "already-queued":
      return t("refusals.alreadyQueued");
    case "build-contested":
      return t("refusals.buildContested");
    case "link-busy":
      return t("refusals.linkBusy");
    case "link-main-line-already":
      return t("refusals.linkMainLineAlready");
    case "link-needs-railway":
      return t("refusals.linkNeedsRailway");
    case "link-not-at-end":
      return t("refusals.linkNotAtEnd");
    case "link-not-bordering":
      return t("refusals.linkNotBordering");
    case "link-railway-already":
      return t("refusals.linkRailwayAlready");
    case "link-road-serves":
      return t("refusals.linkRoadServes");
    case "max-level":
      return t("refusals.maxLevel", { level: refusal.level });
    case "needs-building":
      return t("refusals.needsBuilding", { building: requireBuilding(scenario, refusal.buildingId).name });
    case "needs-capital":
      return t("refusals.needsCapital");
    case "needs-port":
      return t("refusals.needsPort");
    case "excluded-by":
      return t("refusals.excludedBy", { building: requireBuilding(scenario, refusal.buildingId).name });
    case "needs-city":
      return t("refusals.needsCity");
    case "no-railway":
      return t("refusals.noRailway");
    case "not-buildable-here":
      return t("refusals.notHere", { district: requireSubTerritory(scenario, refusal.subTerritoryId).name });
    case "project-unavailable":
      return t("refusals.projectUnavailable");
    case "resources-short":
      return t("refusals.needsMore", {
        amounts: listNames(
          refusal.short.map(({ amount, resourceId }) =>
            t("refusals.moreOf", { amount, resource: requireResource(scenario, resourceId).name })
          )
        )
      });
    case "site-captured":
      return t("refusals.siteCaptured");
    case "site-not-held":
      return t("refusals.notYours", { place: requireSubTerritory(scenario, refusal.subTerritoryId).name });
    case "unknown-site":
      return t("refusals.unknownSite");
    // Recruiting, replenishing and disbanding.
    case "capital-fell-before-training":
      return t("refusals.capitalFellBeforeTraining");
    case "capital-fell-in-training":
      return t("refusals.capitalFellInTraining");
    case "full-strength":
      return t("refusals.fullStrength");
    case "full-strength-demoralized":
      return t("refusals.fullStrengthDemoralized");
    case "payment-short-at-reveal":
      return t("refusals.paymentShortAtReveal");
    case "recruit-contested":
      return t("refusals.recruitContested", { territory: requireTerritory(scenario, refusal.territoryId).name });
    case "recruit-locked":
      return refusalsText(scenario, refusal.refusals);
    case "recruit-not-held":
      return t("refusals.recruitNotHeld", { territory: requireTerritory(scenario, refusal.territoryId).name });
    case "recruit-slots-full":
      return t("refusals.recruitFull", { slots: refusal.slots });
    case "recruiting-unavailable":
      return t("refusals.recruitingUnavailable");
    case "replenish-contested":
      return t("refusals.replenishContested", { territory: requireTerritory(scenario, refusal.territoryId).name });
    case "replenish-not-held":
      return t("refusals.replenishNotHeld");
    case "replenishing-unavailable":
      return t("refusals.replenishingUnavailable");
    case "requirements-missing":
      return t("refusals.needsMissing", { missing: missingWords(scenario, refusal.territoryId, refusal.missing) });
    case "type-cannot-disband":
      return t("refusals.cannotDisband", { type: requireUnitType(scenario, refusal.unitTypeId).name });
    case "type-cannot-replenish":
      return t("refusals.cannotReplenish", { type: requireUnitType(scenario, refusal.unitTypeId).name });
    case "type-not-raised-by":
      return t("refusals.notRaisedBy", { side: requireFaction(scenario, refusal.factionId).name });
    case "type-not-recruited":
      return t("refusals.cannotRecruit", { type: requireUnitType(scenario, refusal.unitTypeId).name });
    case "unit-fell-back":
      return t("refusals.unitFellBack");
    case "unit-fought":
      return t("refusals.unitFought");
    case "unit-lost":
      return t("refusals.unitLost");
    case "unknown-territory":
      return t("refusals.unknownTerritory");
    case "unknown-unit-type":
      return t("refusals.unknownUnitType");
    case "upkeep-short":
      return t("refusals.upkeepShort", {
        resources: listNames(refusal.resourceIds.map((id) => requireResource(scenario, id).name))
      });
    // Treaties.
    case "clause-not-allowed":
    case "draft-changed":
    case "draft-too-large":
    case "ground-named-twice":
    case "side-eliminated":
    case "too-many-drafts-naming":
    case "clause-party-unknown":
    case "clause-same-side":
    case "draft-locked":
    case "draft-unknown":
    case "draft-without-clauses":
    case "duplicate-party":
    case "ground-not-held":
    case "gift-cap":
    case "item-already-held":
    case "item-closed":
    case "item-not-for-receiver":
    case "item-not-held":
    case "item-not-tradeable":
    case "mark-unknown":
    case "lifetime-out-of-range":
    case "no-diplomacy":
    case "not-author":
    case "not-a-party":
    case "pact-unknown":
    case "payment-not-affordable":
    case "too-many-clauses":
    case "too-many-drafts":
    case "too-many-parties":
    case "too-many-trade-agreements":
    case "too-few-parties":
    case "trade-not-linked":
    case "turn-out-of-range":
    case "unknown-resource":
    case "amount-out-of-range":
    case "party-committed":
    case "duplicate-clause":
    case "too-many-ultimatums":
    case "ultimatum-open":
    case "agreement-unknown":
    case "nothing-to-revoke":
    case "no-consent-rule":
    case "pact-not-joinable":
    case "too-many-pacts":
    case "ultimatum-author":
    case "ultimatum-too-many-orders":
    case "ultimatum-order-invalid":
    case "ultimatum-order-kind":
    case "ultimatum-order-not-yours":
    case "ultimatum-unit-twice":
    case "unit-already-ordered":
      return treatyRefusalText(scenario, refusal);
    case "manifest-unavailable":
    case "manifest-unknown-item":
    case "manifest-not-for-faction":
    case "manifest-no-such-slot":
    case "manifest-already-done":
    case "manifest-already-active":
    case "manifest-in-other-slot":
    case "manifest-rules-out":
    case "manifest-slot-used":
    case "manifest-unlock-needed":
    case "manifest-closed":
    case "manifest-taken":
    case "manifest-locked":
    case "manifest-short":
      return manifestWords()?.refusal(scenario, refusal) ?? "";
    default:
      return unwritten(refusal);
  }
}

/** Several refusals as one line. */
export function refusalsText(scenario: Scenario, refusals: readonly Refusal[]): string {
  return refusals.map((refusal) => refusalText(scenario, refusal)).join(" ");
}

/** The building's or the track's name. */
export function requirementName(scenario: Scenario, requirement: RecruitRequirement): string {
  return requirement.kind === "building"
    ? requireBuilding(scenario, requirement.buildingId).name
    : requireDevelopment(scenario, requirement.developmentId).name;
}

/** "Barracks in Valladolid and Factory in Castilla y Leon": buildings belong in the capital, tracks anywhere in the territory. */
function missingWords(scenario: Scenario, territoryId: TerritoryId, missing: readonly RecruitRequirement[]): string {
  const territory = requireTerritory(scenario, territoryId);
  const capital = territory.capitalSubTerritoryId;
  const places = {
    building: capital === undefined ? territory.name : requireSubTerritory(scenario, capital).name,
    development: territory.name
  };
  return listNames(
    (["building", "development"] as const).flatMap((kind) => {
      const names = missing
        .filter((requirement) => requirement.kind === kind)
        .map((requirement) => requirementName(scenario, requirement));
      return names.length === 0 ? [] : [t("refusals.namesIn", { names: listNames(names), place: places[kind] })];
    })
  );
}

/** The refusal of an army its trains can't take whole, with the places left. */
function railFullText(scenario: Scenario, { boarding, left, places }: RailShortage): string {
  const station = requireSubTerritory(scenario, boarding).name;
  return left === 0 ? t("refusals.railFull", { station }) : t("refusals.railShort", { left, places, station });
}

/** A code no sentence covers: the compiler rules it out, so only data from another version reaches this. */
function unwritten(refusal: never): never {
  throw new Error(`Invariant violated: no words for refusal ${JSON.stringify(refusal)}.`);
}
