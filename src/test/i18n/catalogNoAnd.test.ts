// No "and" in a heading, a title, a column, a group's name or a button; a
// conjunction belongs in a sentence, not in a label a player scans.
import { describe, expect, it } from "vitest";
import { air } from "../../main/i18n/en/air";
import { app } from "../../main/i18n/en/app";
import { battle } from "../../main/i18n/en/battle";
import { battleStory } from "../../main/i18n/en/battleStory";
import { buy } from "../../main/i18n/en/buy";
import { calendar } from "../../main/i18n/en/calendar";
import { card } from "../../main/i18n/en/card";
import { common } from "../../main/i18n/en/common";
import { crisis } from "../../main/i18n/en/crisis";
import { dispatch } from "../../main/i18n/en/dispatch";
import { feedback } from "../../main/i18n/en/feedback";
import { orders } from "../../main/i18n/en/orders";
import { pwa } from "../../main/i18n/en/pwa";
import { refusals } from "../../main/i18n/en/refusals";
import { report } from "../../main/i18n/en/report";
import { rules } from "../../main/i18n/en/rules";
import { shell } from "../../main/i18n/en/shell";
import { summary } from "../../main/i18n/en/summary";

const catalogs: readonly Readonly<Record<string, string>>[] = [
  air,
  app,
  battle,
  battleStory,
  buy,
  calendar,
  card,
  common,
  crisis,
  dispatch,
  feedback,
  orders,
  pwa,
  refusals,
  report,
  rules,
  shell,
  summary
];

/** A key read as a label: its last part ends in Title, Heading, Button or Column, or names a group; or one of the settings' section names. */
function isLabelKey(key: string): boolean {
  const last = key.split(".").at(-1) ?? key;
  return (
    /(title|heading|button|column)$/iu.test(last) ||
    /^group/u.test(last) ||
    ["shell.settings.size", "shell.settings.allSettings"].includes(key)
  );
}

describe("labels", () => {
  const labels = catalogs.flatMap((catalog) => Object.entries(catalog)).filter(([key]) => isLabelKey(key));

  it("are found by their keys", () => {
    expect(isLabelKey("buy.trainingTitle")).toBe(true);
    expect(isLabelKey("orders.groupMoves")).toBe(true);
    expect(isLabelKey("battle.unitColumn")).toBe(true);
    expect(isLabelKey("card.note.passes")).toBe(false);
    expect(labels.length).toBeGreaterThan(20);
  });

  it('never say "and"', () => {
    expect(labels.filter(([, value]) => /\band\b/iu.test(value))).toEqual([]);
  });
});
