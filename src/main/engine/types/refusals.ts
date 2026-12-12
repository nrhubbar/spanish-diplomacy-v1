import type { BuildingId, FactionId, ResourceId, SubTerritoryId, TerritoryId, UnitTypeId } from "../ids";
import type { RecruitRequirement } from "./economy";
import type { ManifestRefusal } from "./manifest";

/**
 * Why the rules refuse something, as data: a code and the ids and numbers it is about, never
 * words. `presentation/refusals.ts` writes each one as a sentence; code that only needs to tell
 * refusals apart switches on the code. Outcomes keep refusals, so a saved game holds no English.
 */

/** A boarding capital whose trains have too few places left for an army. */
export interface RailShortage {
  readonly boarding: SubTerritoryId;
  /** Places left, fewer than the army needs. */
  readonly left: number;
  /** Places the army needs. */
  readonly places: number;
}

/** A refusal that says all there is to say with its code alone. */
interface Plain<Code extends string> {
  readonly code: Code;
}

/** A refusal about one unit type. */
interface OfType<Code extends string> extends Plain<Code> {
  readonly unitTypeId: UnitTypeId;
}

/** A refusal about one territory. */
interface InTerritory<Code extends string> extends Plain<Code> {
  readonly territoryId: TerritoryId;
}

/** A refusal about one sub-territory. */
interface AtSite<Code extends string> extends Plain<Code> {
  readonly subTerritoryId: SubTerritoryId;
}

/** Any order, whichever module owns it. */
export type OrderRefusal =
  /** The consent rule: ground held by a side the mover has no case for war against. */
  | (Plain<"no-case-for-war"> & { readonly against: FactionId })
  | Plain<"one-order-per-unit">
  | Plain<"order-of-another-faction">
  | Plain<"order-unavailable">
  | Plain<"submission-of-another-faction">
  | Plain<"unit-elsewhere">
  | Plain<"unit-of-another-faction">
  | Plain<"unknown-unit">;

/** Moves, the routes they take, and staying. */
export type MovementRefusal =
  | Plain<"cannot-fight-alone">
  | Plain<"demoralized-attack">
  | Plain<"dig-in-demoralized">
  | (Plain<"enemy-ground-on-the-way"> & { readonly factionId: FactionId })
  | Plain<"foot-only">
  | Plain<"hostile-fleet-in-zone">
  | Plain<"hostile-fleet-on-the-way">
  | Plain<"lane-port-not-held">
  | Plain<"lane-used">
  | Plain<"march-neighbours-only">
  | Plain<"motor-contested-ground">
  | Plain<"motor-needs-road">
  | Plain<"motor-needs-trucks">
  | (Plain<"motor-pass-closed"> & {
      /** The two ends of the link that crosses the pass. */ readonly link: readonly [SubTerritoryId, SubTerritoryId];
    })
  | (Plain<"motor-too-far"> & { readonly territories: number })
  | (Plain<"move-needs-building"> & {
      /** A building the destination lacks for this unit's type (`moveRequires`). */ readonly buildingId: BuildingId;
    })
  | Plain<"not-connected">
  | Plain<"no-border-from-pocket">
  | Plain<"no-rail-line">
  | Plain<"no-rail-to-capital">
  | Plain<"no-sea-lane">
  | Plain<"out-of-reach">
  | Plain<"port-full">
  | Plain<"rebase-needs-own-ground">
  | (Plain<"rail-full"> & RailShortage)
  | Plain<"route-ends-elsewhere">
  | Plain<"route-repeats-territory">
  | Plain<"route-shape">
  | Plain<"same-destination">
  | Plain<"sea-closed">
  | Plain<"ship-needs-port">
  | Plain<"ships-keep-to-the-sea">
  | Plain<"unit-cannot-move">;

/** Contested ground. */
export type ContestedRefusal =
  | Plain<"move-in-contested-ground">
  | Plain<"unit-cannot-withdraw">
  | Plain<"withdraw-no-way-out">
  | Plain<"withdraw-not-contested">
  | Plain<"withdraw-target">;

/** Air missions and generals. */
export type AirRefusal =
  | Plain<"grounded-by-weather">
  | Plain<"mission-needs-aircraft">
  | OfType<"mission-not-flown">
  | Plain<"no-airfield">
  | Plain<"raid-own-ground">
  | Plain<"recon-own-ground">
  | Plain<"sack-needs-general">
  | (Plain<"support-full"> & { /** The most aircraft whose Air Support counts in one battle. */ readonly max: number })
  | Plain<"target-out-of-range">
  | Plain<"unknown-target">;

/** Build orders and link works. */
export type BuildRefusal =
  | Plain<"already-built">
  | Plain<"already-queued">
  | Plain<"build-contested">
  | (Plain<"needs-building"> & { readonly buildingId: BuildingId })
  | (Plain<"excluded-by"> & {
      /** A building of the site this one cannot stand beside. */ readonly buildingId: BuildingId;
    })
  | Plain<"needs-port">
  | Plain<"needs-capital">
  | Plain<"needs-city">
  | Plain<"link-busy">
  | Plain<"link-main-line-already">
  | Plain<"link-needs-railway">
  | Plain<"link-not-at-end">
  | Plain<"link-not-bordering">
  | Plain<"link-railway-already">
  | Plain<"link-road-serves">
  | (Plain<"max-level"> & { readonly level: number })
  | Plain<"no-railway">
  | AtSite<"not-buildable-here">
  | Plain<"project-unavailable">
  | (Plain<"resources-short"> & {
      readonly short: readonly { readonly amount: number; readonly resourceId: ResourceId }[];
    })
  | Plain<"site-captured">
  | AtSite<"site-not-held">
  | Plain<"unknown-site">;

/** Recruit, Replenish and Disband orders, and why one that was paid for came to nothing. */
export type RecruitmentRefusal =
  | Plain<"capital-fell-before-training">
  | Plain<"capital-fell-in-training">
  | Plain<"full-strength">
  | Plain<"full-strength-demoralized">
  | Plain<"payment-short-at-reveal">
  | (Plain<"recruit-locked"> & {
      /** Everything that locks the type there, in order. */ readonly refusals: readonly Refusal[];
    })
  | InTerritory<"recruit-contested">
  | InTerritory<"recruit-not-held">
  | Plain<"recruiting-unavailable">
  | (Plain<"recruit-slots-full"> & { readonly slots: number })
  | InTerritory<"replenish-contested">
  | Plain<"replenish-not-held">
  | Plain<"replenishing-unavailable">
  | (InTerritory<"requirements-missing"> & { readonly missing: readonly RecruitRequirement[] })
  | OfType<"type-cannot-disband">
  | OfType<"type-cannot-replenish">
  | (Plain<"type-not-raised-by"> & { readonly factionId: FactionId })
  | OfType<"type-not-recruited">
  | Plain<"unit-fell-back">
  | Plain<"unit-fought">
  | Plain<"unit-lost">
  | Plain<"unknown-territory">
  | Plain<"unknown-unit-type">
  | (Plain<"upkeep-short"> & { readonly resourceIds: readonly ResourceId[] });

/** Treaty drafts and marks. */
export type DiplomacyRefusal =
  | Plain<"clause-not-allowed">
  | Plain<"clause-party-unknown">
  | Plain<"clause-same-side">
  | Plain<"draft-changed">
  | Plain<"draft-locked">
  | Plain<"draft-too-large">
  | Plain<"ground-named-twice">
  | Plain<"side-eliminated">
  | (Plain<"too-many-drafts-naming"> & { readonly max: number })
  | Plain<"draft-unknown">
  | Plain<"draft-without-clauses">
  | Plain<"duplicate-party">
  | Plain<"ground-not-held">
  | (Plain<"gift-cap"> & {
      /** Most the giver may give, in this resource, net of what it gets back. */ readonly max: number;
      readonly resourceId: ResourceId;
    })
  | Plain<"item-already-held">
  | Plain<"item-closed">
  | Plain<"item-not-for-receiver">
  | Plain<"item-not-held">
  | Plain<"item-not-tradeable">
  | Plain<"mark-unknown">
  | (Plain<"lifetime-out-of-range"> & { readonly max: number })
  | Plain<"no-diplomacy">
  | Plain<"not-author">
  | Plain<"not-a-party">
  | Plain<"pact-unknown">
  | Plain<"payment-not-affordable">
  | (Plain<"too-many-clauses"> & { readonly max: number })
  | (Plain<"too-many-drafts"> & { readonly max: number })
  | (Plain<"too-many-parties"> & { readonly max: number })
  | (Plain<"too-many-trade-agreements"> & { readonly max: number })
  | Plain<"too-few-parties">
  | Plain<"trade-not-linked">
  | Plain<"turn-out-of-range">
  | Plain<"unknown-resource">
  | Plain<"unknown-territory">
  | Plain<"amount-out-of-range">
  | Plain<"agreement-unknown">
  | (Plain<"too-many-pacts"> & { readonly max: number })
  | Plain<"duplicate-clause">
  | Plain<"nothing-to-revoke">
  | Plain<"no-consent-rule">
  /** The consent rule: a promise to attack, or an ultimatum, against a side the sender has no case for war against. */
  | (Plain<"case-needed"> & { readonly against: FactionId })
  | Plain<"party-committed">
  | Plain<"pact-not-joinable">
  | Plain<"ultimatum-author">
  | (Plain<"too-many-ultimatums"> & { readonly max: number })
  | Plain<"ultimatum-open">
  | (Plain<"ultimatum-too-many-orders"> & { readonly max: number })
  | Plain<"ultimatum-order-invalid">
  | Plain<"ultimatum-order-kind">
  | Plain<"ultimatum-order-not-yours">
  | Plain<"ultimatum-unit-twice">
  | Plain<"unit-already-ordered">;

export type Refusal =
  | ManifestRefusal
  | AirRefusal
  | BuildRefusal
  | ContestedRefusal
  | DiplomacyRefusal
  | MovementRefusal
  | OrderRefusal
  | RecruitmentRefusal;

export type RefusalCode = Refusal["code"];
