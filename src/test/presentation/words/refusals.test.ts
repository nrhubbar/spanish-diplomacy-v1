// The engine says why in codes; every code has one sentence, the same the player always read.
import { beforeAll, describe, expect, it } from "vitest";
import "../../../main/presentation/manifest/words";
import { loadDiplomacyWords } from "../../../main/presentation/diplomacy/treatyWords";
import { refusalsText, refusalText } from "../../../main/presentation/words/refusals";
import type {
  BuildingId,
  DevelopmentId,
  Refusal,
  RefusalCode,
  ResourceId,
  Scenario,
  SubTerritoryId,
  UnitTypeId
} from "../../../main/engine/types";
import { faction, said, spainWithAir, territory, tiny } from "../../support/support";
import { initialGameState, resolveTurn } from "../../../main/engine/resolution";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/manifest";
import "../../../main/i18n/en/refusals";

const scenario = spainWithAir();
const sub = (id: string): SubTerritoryId => id as SubTerritoryId;
const type = (id: string): UnitTypeId => id as UnitTypeId;
const barracks = { buildingId: "barracks" as BuildingId, kind: "building" } as const;
const factory = { developmentId: "factory" as DevelopmentId, kind: "development" } as const;

/** One refusal of each code, with its sentence: a code left out does not compile. */
const examples: {
  readonly [Code in RefusalCode]: readonly [Omit<Extract<Refusal, { readonly code: Code }>, "code">, string];
} = {
  "already-built": [{}, "Already built."],
  "already-queued": [{}, "Already being built."],
  "build-contested": [{}, "Contested. No building until it is held whole."],
  "cannot-fight-alone": [{}, "These units can't attack without a unit that can fight."],
  "capital-fell-before-training": [{}, "The capital fell before training began."],
  "capital-fell-in-training": [{}, "The capital fell while the unit was training. Its payment is lost."],
  "demoralized-attack": [{}, "A demoralized unit cannot attack. It can move only into empty or friendly territory."],
  "dig-in-demoralized": [{}, "Demoralized units can't dig in. They rest."],
  "enemy-ground-on-the-way": [
    { factionId: faction("republic") },
    "Only the last step of a move may enter ground that is not friendly to Republican Government."
  ],
  "foot-only": [{}, "Only foot units can cross where there is no road."],
  "full-strength": [{}, "This unit is at full strength and in good order."],
  "full-strength-demoralized": [
    {},
    "This unit is at full strength. It recovers its morale by resting, or with a general's rally."
  ],
  "grounded-by-weather": [{}, "Grounded by the weather."],
  "hostile-fleet-in-zone": [{}, "An enemy fleet holds that sea. Only ships can sail in to fight it."],
  "hostile-fleet-on-the-way": [{}, "An enemy fleet blocks the way across that sea."],
  "ship-needs-port": [{}, "Ships can put in only at a port your faction or an ally holds."],
  "ships-keep-to-the-sea": [{}, "Ships keep to the sea and the ports."],
  "needs-port": [{}, "Needs a port."],
  "excluded-by": [{ buildingId: "barracks" as BuildingId }, "Can't be built beside the Barracks."],
  "lane-port-not-held": [{}, "A unit can sail only from the lane's port, and your faction must hold it."],
  "lane-used": [{}, "One unit a turn can storm the coast along this lane."],
  "link-busy": [{}, "Another work on this link is being built."],
  "link-main-line-already": [{}, "This is a main line already."],
  "link-needs-railway": [{}, "Needs a railway first."],
  "link-not-at-end": [{}, "Order link works from one end of the link."],
  "link-not-bordering": [{}, "Those districts don't border each other."],
  "link-railway-already": [{}, "There is a railway here already."],
  "link-road-serves": [{}, "Trucks can use this road already."],
  "manifest-already-active": [{}, "Already being worked on."],
  "manifest-already-done": [{}, "Already done."],
  "manifest-closed": [{ by: ["revolutionary-columns" as never] }, "Closed by Revolutionary columns."],
  "manifest-in-other-slot": [{ slot: 1 }, "Already being worked on in your other slot. Change that slot to move it."],
  "manifest-rules-out": [
    { by: ["revolutionary-columns" as never] },
    "You are already working on Revolutionary columns, which rules this out."
  ],
  "manifest-locked": [
    { unmet: [{ kind: "turn-at-least", turn: 4 }, { kind: "enemy-next-to-seat" }] },
    "Needs turn 4 or later and hostile units next to your seat."
  ],
  "manifest-no-such-slot": [{ slots: 1 }, "You have 1 Manifest slot."],
  "manifest-not-for-faction": [{}, "This item belongs to another faction."],
  "manifest-short": [{ short: [{ amount: 2, resourceId: "funds" as ResourceId }] }, "Not enough Funds."],
  "manifest-slot-used": [{}, "That slot already has an order this turn."],
  "manifest-taken": [{ by: faction("south") }, "Southern Insurgent Command holds it already."],
  "manifest-unavailable": [{}, "This game has no Manifest tree."],
  "manifest-unknown-item": [{}, "There is no such item."],
  "manifest-unlock-needed": [{ unitTypeId: type("general") }, "General needs a Manifest item first."],
  "march-neighbours-only": [{}, "March reaches only a neighbouring territory."],
  "max-level": [{ level: 2 }, "Max level is 2."],
  "mission-needs-aircraft": [{}, "Only aircraft fly missions."],
  "mission-not-flown": [{ unitTypeId: type("fighter-squadron") }, "A Fighter squadron cannot fly that mission."],
  "motor-contested-ground": [{}, "Motor can't enter contested ground."],
  "motor-needs-road": [{}, "Motor needs a road all the way."],
  "motor-needs-trucks": [{}, "Motor needs trucks for every unit."],
  "motor-pass-closed": [{ link: [sub("guadarrama"), sub("segovia")] }, "Motor can't cross the Somosierra pass."],
  "motor-too-far": [{ territories: 2 }, "Motor reaches at most 2 territories."],
  "move-in-contested-ground": [{}, "Not contested ground. Units here move as usual."],
  "needs-building": [{ buildingId: "airfield" as BuildingId }, "Needs Airfield first."],
  "needs-capital": [{}, "Capital district only."],
  "needs-city": [{}, "Needs a city."],
  "no-airfield": [{}, "The aircraft has no airfield to fly from."],
  "no-border-from-pocket": [{}, "Your ground there does not border it."],
  "no-rail-line": [{}, "No rail line your faction holds reaches it this turn."],
  "no-rail-to-capital": [{}, "No rail line your faction holds reaches that capital this turn."],
  "no-railway": [{}, "No railway runs here."],
  "no-sea-lane": [{}, "No sea lane joins those territories."],
  "not-buildable-here": [{ subTerritoryId: sub("madrid") }, "Can't be built in Madrid."],
  "move-needs-building": [{ buildingId: "airfield" as BuildingId }, "It needs your faction's Airfield there."],
  "rebase-needs-own-ground": [{}, "Aircraft can rebase only where your faction holds ground."],
  "not-connected": [{}, "Destination is not connected to the unit's territory."],
  "no-case-for-war": [
    { against: faction("republic") },
    "There is no case for war against Republican Government yet. Make one on the Diplomacy screen first."
  ],
  "one-order-per-unit": [{}, "A unit can receive only one order per turn."],
  "order-of-another-faction": [{}, "An order belongs to another faction."],
  "order-unavailable": [{}, "This order is not available in this scenario."],
  "port-full": [{}, "The landing port takes no more units this turn."],
  "out-of-reach": [{}, "Out of reach this turn."],
  "payment-short-at-reveal": [{}, "Not enough to pay when the orders were revealed."],
  "project-unavailable": [{}, "Not available in this scenario."],
  "raid-own-ground": [{}, "Raids target ground another faction holds."],
  "rail-full": [
    { boarding: sub("madrid"), left: 1, places: 3 },
    "Rail has only 1 place left at Madrid this turn, and 3 units would board."
  ],
  "recon-own-ground": [{}, "Recon looks at ground another faction holds."],
  "recruit-contested": [
    { territoryId: territory("murcia") },
    "Murcia is contested. No new units can be recruited there."
  ],
  "recruit-locked": [
    { refusals: [{ code: "type-not-raised-by", factionId: faction("republic") }, { code: "needs-city" }] },
    "Not raised by Republican Government. Needs a city."
  ],
  "recruit-not-held": [{ territoryId: territory("murcia") }, "You must hold Murcia to recruit there."],
  "recruit-slots-full": [{ slots: 3 }, "At most 3 new units a turn can be recruited there."],
  "recruiting-unavailable": [{}, "Recruiting is not part of this scenario."],
  "replenish-contested": [
    { territoryId: territory("murcia") },
    "Murcia is contested. Units replenish only in uncontested ground."
  ],
  "replenish-not-held": [{}, "Units replenish only in territory you hold."],
  "replenishing-unavailable": [{}, "Replenishing is not part of this scenario."],
  "requirements-missing": [
    { missing: [barracks, factory], territoryId: territory("asturias") },
    "Needs Barracks in Oviedo and Factory in Asturias."
  ],
  "resources-short": [
    {
      short: [
        { amount: 4, resourceId: "funds" as ResourceId },
        { amount: 1, resourceId: "manpower" as ResourceId }
      ]
    },
    "Needs 4 more Funds and 1 more Manpower."
  ],
  "route-ends-elsewhere": [{}, "The route does not end at the destination."],
  "route-repeats-territory": [{}, "A route may not enter the same territory twice."],
  "route-shape": [{}, "That route can't be ordered."],
  "sack-needs-general": [{}, "Only a general can be sacked."],
  "same-destination": [{}, "Choose a different territory as the destination."],
  "sea-closed": [{}, "The sea is closed by winter storms this turn."],
  "site-captured": [{}, "The district changed hands before work began."],
  "site-not-held": [{ subTerritoryId: sub("segovia") }, "Segovia is not yours."],
  "submission-of-another-faction": [{}, "These orders belong to another faction."],
  "support-full": [{ max: 2 }, "At most 2 aircraft give Air Support to one battle."],
  "target-out-of-range": [{}, "The target is out of range."],
  "type-cannot-disband": [{ unitTypeId: type("general") }, "General units cannot disband."],
  "type-cannot-replenish": [{ unitTypeId: type("fighter-squadron") }, "Fighter squadron units cannot replenish."],
  "type-not-raised-by": [{ factionId: faction("republic") }, "Not raised by Republican Government."],
  "type-not-recruited": [{ unitTypeId: type("general") }, "General cannot be recruited."],
  "unit-cannot-move": [{}, "This unit cannot move."],
  "unit-cannot-withdraw": [{}, "This unit cannot withdraw."],
  "unit-elsewhere": [{}, "Selected unit is no longer in that territory."],
  "unit-fell-back": [{}, "The unit fell back."],
  "unit-fought": [{}, "The unit fought a battle."],
  "unit-lost": [{}, "The unit was lost before the men arrived."],
  "unit-of-another-faction": [{}, "Selected unit belongs to another faction."],
  "unknown-site": [{}, "Unknown district."],
  "unknown-target": [{}, "Unknown target."],
  "unknown-territory": [{}, "Unknown territory."],
  "unknown-unit": [{}, "Unknown unit."],
  "unknown-unit-type": [{}, "Unknown unit type."],
  "upkeep-short": [
    { resourceIds: ["funds" as ResourceId, "manpower" as ResourceId] },
    "Next turn's upkeep would leave you short of Funds and Manpower."
  ],
  "withdraw-no-way-out": [{}, "No way out through your own districts."],
  "withdraw-not-contested": [{}, "Withdraw is only for contested ground. Use Move."],
  "withdraw-target": [{}, "Withdraw to a neighbouring territory you hold whole."],
  "amount-out-of-range": [{}, "That amount is not allowed."],
  "party-committed": [{}, "A faction in this treaty has already ended its turn."],
  "duplicate-clause": [{}, "The same pact is asked for twice in one treaty."],
  "too-many-ultimatums": [{ max: 2 }, "At most 2 ultimatums can be open at once."],
  "ultimatum-open": [{}, "An ultimatum to that faction is already open."],
  "agreement-unknown": [{}, "That pact or treaty is not there, or the faction is not in it."],
  "nothing-to-revoke": [{}, "That treaty gives no Military Access to this faction's ground."],
  "no-consent-rule": [{}, "This game needs no case for war."],
  "case-needed": [
    { against: faction("republic") },
    "This could mean war with Republican Government, and there is no case for war against them yet. Make one on the Diplomacy screen first."
  ],
  "pact-not-joinable": [
    {},
    "That pact cannot be joined: every member must be in the treaty, and an aggression pact is closed."
  ],
  "too-many-pacts": [{ max: 2 }, "A faction can be in at most 2 pacts."],
  "ultimatum-author": [{}, "Only the faction that sent an ultimatum can change or mark it."],
  "ultimatum-too-many-orders": [{ max: 2 }, "An ultimatum can carry at most 2 orders."],
  "ultimatum-order-invalid": [{}, "An order attached to the ultimatum could not be given now."],
  "ultimatum-order-kind": [{}, "An ultimatum carries only moves and air missions."],
  "ultimatum-order-not-yours": [{}, "An ultimatum can carry only the sender's own orders."],
  "ultimatum-unit-twice": [{}, "A unit can have only one order attached to an ultimatum."],
  "unit-already-ordered": [{}, "A unit already has an order this turn, so it cannot be attached to an ultimatum."],
  "draft-changed": [{}, "The treaty was changed after you read it. Read it again before you mark it."],
  "draft-too-large": [{}, "That is more than one faction may keep in drafts."],
  "ground-named-twice": [{}, "The same territory is handed over twice."],
  "side-eliminated": [{}, "A faction that is out of the game cannot be in a treaty."],
  "too-many-drafts-naming": [{ max: 4 }, "That faction is already named in 4 open drafts."],
  "clause-not-allowed": [{}, "That kind of clause is not allowed here."],
  "clause-party-unknown": [{}, "A clause names a faction that is not part of the treaty."],
  "clause-same-side": [{}, "A clause needs two different factions."],
  "draft-locked": [{}, "Another faction has already ended its turn, so the draft can no longer change."],
  "draft-unknown": [{}, "That draft is not there."],
  "draft-without-clauses": [{}, "A treaty needs at least one clause."],
  "duplicate-party": [{}, "A faction is named twice."],
  "gift-cap": [
    { max: 3, resourceId: "funds" as ResourceId },
    "You can give at most 3 Funds this way. A gift may not exceed the giver's income for a turn."
  ],
  "ground-not-held": [{}, "The giver does not hold all of that territory."],
  "item-already-held": [{}, "The receiver already has that item."],
  "item-closed": [{}, "Another item the receiver has finished closes that one to it."],
  "item-not-for-receiver": [{}, "That item is not one the receiver can have."],
  "item-not-held": [{}, "The giver does not have that item."],
  "item-not-tradeable": [{}, "That item cannot be traded."],
  "lifetime-out-of-range": [{ max: 9 }, "A treaty lasts between 1 and 9 turns."],
  "mark-unknown": [{}, "A mark is Signed, Refused or Abandoned."],
  "no-diplomacy": [{}, "This scenario has no treaties."],
  "not-a-party": [{}, "Only a faction in the treaty can do that."],
  "not-author": [{}, "Only the faction that wrote the draft can do that."],
  "pact-unknown": [{}, "That pact is not there, or the faction is not in it."],
  "payment-not-affordable": [{}, "The payer does not have that much."],
  "too-few-parties": [{}, "A treaty needs at least two factions."],
  "too-many-clauses": [{ max: 6 }, "A treaty can have at most 6 clauses."],
  "too-many-drafts": [{ max: 4 }, "At most 4 drafts can be open at once."],
  "too-many-parties": [{ max: 3 }, "A treaty can have at most 3 factions."],
  "too-many-trade-agreements": [{ max: 2 }, "A faction can have at most 2 trade agreements."],
  "trade-not-linked": [{}, "These factions share no border and do not both hold a port."],
  "turn-out-of-range": [{}, "That turn is outside the treaty's turns."],
  "unknown-resource": [{}, "That resource is not in this game."]
};
const all = Object.entries(examples).map(([code, [parameters, text]]): readonly [Refusal, string] => [
  { code, ...parameters } as Refusal,
  text
]);

describe("the words of every refusal", () => {
  beforeAll(async () => {
    await loadDiplomacyWords();
  });

  it.each(all.map(([refusal, text]) => [refusal.code, refusal, text] as const))("%s", (_code, refusal, text) => {
    expect(refusalText(scenario, refusal)).toBe(text);
  });

  it("count the train places, and join the missing buildings by place", () => {
    expect(said(scenario, { boarding: sub("madrid"), code: "rail-full", left: 0, places: 2 })).toBe(
      t("refusals.railFull", { station: "Madrid" })
    );
    expect(said(scenario, { boarding: sub("madrid"), code: "rail-full", left: 2, places: 3 })).toBe(
      t("refusals.railShort", { left: 2, places: "3", station: "Madrid" })
    );
    expect(
      said(scenario, {
        code: "requirements-missing",
        missing: [barracks, { buildingId: "airfield" as BuildingId, kind: "building" }],
        territoryId: territory("asturias")
      })
    ).toBe(t("manifest.refusal.locked", { conditions: "Barracks and Airfield in Oviedo" }));
    expect(
      said(scenario, { code: "requirements-missing", missing: [factory], territoryId: territory("asturias") })
    ).toBe(t("manifest.refusal.locked", { conditions: "Factory in Asturias" }));
    expect(refusalsText(scenario, [])).toBe("");
  });

  it("ask for a main road where the scenario keeps Motor to them", () => {
    const { road } = scenario.linkModifiers;
    if (road === undefined) throw new Error("fixture");
    const mainOnly: Scenario = {
      ...scenario,
      linkModifiers: { ...scenario.linkModifiers, road: { ...road, motorLevel: "main" } }
    };
    expect(said(mainOnly, { code: "motor-needs-road" })).toBe(t("refusals.motorNeedsMainRoad", { mode: "Motor" }));
  });

  it("name a Manifest item from the scenario, and throw where the scenario has no such item", () => {
    const closed: Refusal = { by: ["revolutionary-columns" as never], code: "manifest-closed" };
    expect(refusalText(scenario, closed)).toBe(t("manifest.refusal.closed", { items: "Revolutionary columns" }));
    expect(tiny().manifest).toBeUndefined();
    expect(() => refusalText(tiny(), closed)).toThrow();
  });

  it("trust the scenario to have what a refusal is about", () => {
    expect(() => refusalText(scenario, { code: "motor-pass-closed", link: [sub("madrid"), sub("barcelona")] })).toThrow(
      /unknown pass/u
    );
    expect(() => refusalText(scenario, { code: "site-not-held", subTerritoryId: sub("atlantis") })).toThrow(
      /unknown sub-territory/u
    );
    expect(() => refusalText(scenario, { code: "no-such-code" } as never)).toThrow(/no words for refusal/u);
  });
});

describe("what a game saves", () => {
  it("keeps no sentence in the outcomes of refused orders", () => {
    const republic = faction("republic");
    const state = initialGameState(scenario);
    const recruits = Array.from({ length: 4 }, () => ({
      factionId: republic,
      kind: "recruit" as const,
      territoryId: territory("madrid"),
      unitTypeId: type("militia-column")
    }));
    const { outcomes } = resolveTurn(
      scenario,
      state,
      [
        {
          factionId: republic,
          orders: [
            ...recruits,
            {
              factionId: republic,
              kind: "build",
              project: { buildingId: "barracks" as BuildingId, kind: "building" },
              subTerritoryId: sub("segovia")
            }
          ]
        }
      ],
      3
    );
    const refused = outcomes.filter((outcome) => "refusal" in outcome);
    expect(refused.length).toBeGreaterThan(0);
    expect(JSON.stringify(refused)).not.toMatch(/"[^"]* [^"]*"/u);
  });
});
