// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import {
  addMessages,
  currentLocale,
  currentTranslator,
  formatList,
  formatNumber,
  type Locale,
  type MessageKey,
  messageArguments,
  setLocale,
  subscribe,
  t
} from "../../main/i18n";
import { argumentNames, formatMessage } from "../../main/i18n/format";
import "../../main/i18n/en/report";
import "../../main/i18n/en/rules";
import { useT } from "../../main/i18n/useT";
import { outcomeLine } from "../../main/presentation/report/outcomeText";

// The only other language is a test one, loaded through a real dynamic import as a shipped one would be.
vi.mock("../../main/i18n/locales", () => ({ localeLoaders: { de: () => import("../fixtures/i18n/de") } }));

const german = "de" as Locale;
const english: { number: (value: number) => string; plural: (value: number) => string } = {
  number: (value) => new Intl.NumberFormat("en-GB").format(value),
  plural: (value) => new Intl.PluralRules("en-GB").select(value)
};
const format = (message: string, params: Readonly<Record<string, string | number>> = {}) =>
  formatMessage(message, params, english);

afterEach(async () => {
  await setLocale("en");
});

describe("message format", () => {
  it("fills placeholders once, so values that look like placeholders stay literal", () => {
    expect(format("{unit} held {territory}.", { territory: "Madrid", unit: "{territory}" })).toBe(
      "{territory} held Madrid."
    );
    expect(format("Lost {men} men.", { men: 1480 })).toBe("Lost 1,480 men.");
    expect(format("No names here.")).toBe("No names here.");
  });

  it("leaves a missing value, or a brace that never closes, as written", () => {
    expect(format("{unit} held {territory}.", { unit: "Column" })).toBe("Column held {territory}.");
    expect(format("Open {brace", { brace: "x" })).toBe("Open {brace");
  });

  it("chooses plural branches by the language's rules, exact matches first", () => {
    const units = "{count, plural, =0 {No units} one {# unit} other {# units}} in {place}";
    expect([0, 1, 2, 1200].map((count) => format(units, { count, place: "León" }))).toEqual([
      "No units in León",
      "1 unit in León",
      "2 units in León",
      "1,200 units in León"
    ]);
    expect(format("{count, plural, other {# men at {place}}}", { count: 1, place: "Teruel" })).toBe("1 men at Teruel");
    expect(
      format("{count, plural, one {it} other {them}} and {count, plural, one {# left} other {# left}}", { count: 3 })
    ).toBe("them and 3 left");
  });

  it("keeps a plural whose count is missing or not a number, or that has no branch for it", () => {
    expect(format("{count, plural, one {# unit} other {# units}}", {})).toBe(
      "{count, plural, one {# unit} other {# units}}"
    );
    expect(format("{count, plural, one {# unit} other {# units}}", { count: "two" })).toBe(
      "{count, plural, one {# unit} other {# units}}"
    );
    expect(format("{count, plural, one {# unit}}", { count: 2 })).toBe("{count, plural, one {# unit}}");
    expect(format("{count, plural, one {# unit} other {# units", { count: 2 })).toBe(
      "{count, plural, one {# unit} other {# units"
    );
  });

  it("names the values a message uses", () => {
    expect(argumentNames("{unit} and {count, plural, one {# {place}} other {#}} at {city}")).toEqual([
      "unit",
      "count",
      "city"
    ]);
    expect(argumentNames("None.")).toEqual([]);
  });
});

describe("t", () => {
  it("reads the English catalog and fills it", () => {
    expect(t("report.held", { unit: "Durruti Column" })).toBe("Durruti Column held.");
    expect(t("rules.noOrder")).toBe("A unit with no order digs in.");
    expect(messageArguments("report.recovered")).toEqual(["unit", "territory"]);
  });

  it("reads a key no loaded catalog has as itself", () => {
    expect(t("missing.key" as MessageKey)).toBe("missing.key");
    expect(messageArguments("missing.key" as MessageKey)).toEqual([]);
  });

  it("adds an area's messages when its catalog loads", () => {
    const area = addMessages({ "probe.line": "Probe {n}." } as const);
    expect(area["probe.line"]).toBe("Probe {n}.");
    expect(t("probe.line" as MessageKey, { n: 2 })).toBe("Probe 2.");
  });

  it("formats numbers and lists in British English", () => {
    expect(formatNumber(1480)).toBe("1,480");
    expect(formatNumber(0.5, { style: "percent" })).toBe("50%");
    expect(formatNumber(0.5, { style: "percent" })).toBe("50%");
    expect([[], ["A"], ["A", "B"], ["A", "B", "C"]].map(formatList)).toEqual(["", "A", "A and B", "A, B and C"]);
  });
});

describe("setLocale", () => {
  it("loads another language when chosen, falling back to English for what it lacks", async () => {
    const heard = vi.fn();
    const stop = subscribe(heard);
    const before = currentTranslator();
    await setLocale(german);
    expect(currentLocale()).toBe("de");
    expect(t("rules.title")).toBe("Regeln");
    expect(t("report.held", { unit: "Kolonne" })).toBe("Kolonne hielt.");
    expect(t("rules.noOrder")).toBe("A unit with no order digs in.");
    expect(formatNumber(1480)).toBe("1.480");
    expect(currentTranslator()).not.toBe(before);
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    await setLocale("en");
    expect(heard).toHaveBeenCalledTimes(1);
    expect(t("rules.title")).toBe("Rules");
  });

  it("lets the last of two overlapping calls win", async () => {
    const first = setLocale(german);
    const second = setLocale("en");
    await Promise.all([first, second]);
    expect(currentLocale()).toBe("en");
    expect(t("rules.title")).toBe("Rules");
  });

  it("does not let a refused language cancel one still loading", async () => {
    const loading = setLocale(german);
    await expect(setLocale("xx" as Locale)).rejects.toThrow("No catalog");
    await loading;
    expect(currentLocale()).toBe("de");
  });

  it("picks the same dispatch for a battle in every language", async () => {
    const seeds = [0, 1, 2, 3, 4, 5, 6, 7];
    const lines = (): readonly string[] => seeds.map((seed) => outcomeLine("dug-in", { territory: "Teruel" }, seed));
    const english = lines();
    await setLocale(german);
    const translated = lines();
    expect(translated).not.toContain("Barrikaden sperren die Zugänge.");
    expect(translated).toEqual(english);
  });

  it("refuses a language with no catalog", async () => {
    await expect(setLocale("xx" as Locale)).rejects.toThrow('No catalog for the language "xx".');
    expect(currentLocale()).toBe("en");
  });
});

describe("useT", () => {
  function Title(): React.JSX.Element {
    const translate = useT();
    return createElement("h1", null, translate("rules.title"));
  }

  it("renders again when the language changes", async () => {
    render(createElement(Title));
    expect(screen.getByRole("heading").textContent).toBe("Rules");
    await act(async () => {
      await setLocale(german);
    });
    expect(screen.getByRole("heading").textContent).toBe("Regeln");
  });
});
