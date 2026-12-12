import { describe, expect, it } from "vitest";
import { type Feedback, feedbackText } from "../../../main/presentation/orders/feedback";
import { t } from "../../../main/i18n";
import { noticeText } from "../../../main/notifications/notices";
import { unitName } from "../../../main/presentation/words/names";
import { faction, spain, territory, unit } from "../../support/support";

const scenario = spain();
const madrid = territory("madrid");
const galicia = territory("galicia");
const wadRas = unit("rep-wad-ras-1");

const cases: readonly (readonly [Feedback, string])[] = [
  [{ code: "refused", refusals: [{ code: "unknown-unit" }] }, "Unknown unit."],
  [
    { code: "refused", refusals: [{ code: "unknown-unit" }, { code: "order-of-another-faction" }] },
    "Unknown unit. An order belongs to another faction."
  ],
  [
    { cause: { reason: "cannot-fight" }, code: "held-back", from: madrid, to: galicia },
    "A general moves with a fighting unit."
  ],
  [
    { cause: { reason: "allowance" }, code: "held-back", from: madrid, to: galicia },
    "Galicia is too far for these units this turn."
  ],
  [
    { cause: { reason: "port-landings" }, code: "held-back", from: madrid, to: galicia },
    "The port at Galicia has no room for another landing this turn."
  ],
  [
    { cause: { reason: "amphibious-lane" }, code: "held-back", from: madrid, to: galicia },
    "The sea lane to Galicia already carries a landing this turn."
  ],
  [{ code: "disband-planned", unitIds: [wadRas] }, "1 unit disbands at the end of the turn."],
  [
    { code: "disband-planned", unitIds: [wadRas, unit("rep-madrid-militia")] },
    "2 units disband at the end of the turn."
  ],
  [{ code: "order-given", order: "move", territoryId: galicia, unitIds: [wadRas] }, "1 unit ordered to Galicia."],
  [
    { code: "order-given", order: "withdraw", territoryId: galicia, unitIds: [wadRas, wadRas] },
    "2 units fall back to Galicia."
  ],
  [
    { code: "order-given", order: "air-mission", territoryId: madrid, unitIds: [wadRas] },
    `${unitName(scenario, wadRas)} flies over Madrid.`
  ],
  [{ code: "order-given", order: "air-mission", unitIds: [wadRas] }, `${unitName(scenario, wadRas)} flies this turn.`],
  [
    { code: "order-given", order: "sack", unitIds: [wadRas] },
    `${unitName(scenario, wadRas)} goes at the end of the turn.`
  ],
  [
    { code: "player-needed", factionId: faction("republic") },
    `Choose a local or computer player for ${String(scenario.factions.find((each) => each.id === "republic")?.name)}. Online play is coming later.`
  ],
  [{ code: "recruit-slots", slots: 4 }, "At most 4 new units a turn here."],
  [{ code: "replenish-planned", units: 1 }, "1 unit replenishes."],
  [{ code: "replenish-planned", units: 2 }, "2 units replenish."],
  [{ code: "stay-planned", order: "entrench", units: 3 }, "3 units dig in."],
  [{ code: "stay-planned", order: "rest", units: 1 }, "1 unit rests."],
  [
    { code: "support-cancelled", territoryIds: [madrid, galicia] },
    "Air Support over Madrid and Galicia is cancelled too. None of your units go there now."
  ],
  [
    { before: { code: "build-queued" }, code: "support-cancelled", territoryIds: [madrid] },
    "Ordered. Paid when orders are revealed. Air Support over Madrid is cancelled too. None of your units go there now."
  ],
  [{ code: "build-queued" }, "Ordered. Paid when orders are revealed."]
];

describe("what the player is told", () => {
  it.each(cases)("%j", (feedback, text) => {
    expect(feedbackText(scenario, feedback)).toBe(text);
  });

  it("says a full train in the rail refusal's own words", () => {
    const rail = { boarding: "madrid" as never, left: 0, places: 3 };
    expect(
      feedbackText(scenario, { cause: { rail, reason: "rail-full" }, code: "held-back", from: madrid, to: galicia })
    ).toMatch(/^Rail has no places left at /u);
  });

  it("has words for a failed action that has none", () => {
    expect(noticeText({ code: "action-failed" }, undefined)).toBe(t("home.notice.actionFailed"));
    expect(noticeText({ code: "action-failed", detail: "Disk full." }, undefined)).toBe("Disk full.");
  });
});
