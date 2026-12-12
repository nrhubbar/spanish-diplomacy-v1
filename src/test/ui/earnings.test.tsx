// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { Ledger } from "../../main/components/header/Ledger";
import { requireSubTerritory } from "../../main/engine/lookup";
import type { Scenario, SubTerritoryId } from "../../main/engine/types";
import { tradeBreakdown } from "../../main/engine/diplomacy/income";
import { ledgersFor } from "../../main/presentation/economy/ledger";
import { t } from "../../main/i18n";
import "../../main/i18n/en/app";
import { funds, manpower, north, republic, south, start, withDiplomacy, world } from "../diplomacy/fixture";

afterEach(cleanup);

const scenario = world();
const traded = withDiplomacy(start(scenario), {
  drafts: [],
  next: { [republic]: 10 },
  treaties: [
    {
      author: republic,
      clauses: [{ a: republic, b: north, type: "trade-agreement" }],
      endTurn: 4,
      id: "republic-t9",
      parties: [republic, north],
      signedTurn: 1
    }
  ]
});

function show(state = traded, scene: Scenario = scenario, resource = funds) {
  const ledger = ledgersFor(scene, state, republic, []).find((entry) => entry.resourceId === resource);
  if (ledger === undefined) throw new Error("no ledger");
  render(<Ledger ledger={ledger} scenario={scene} />);
  return { ledger, user: userEvent.setup() };
}

describe("the Earnings view", () => {
  it("has Territories, Trade and Spending, and a folded section shows its sum on its heading", async () => {
    const { ledger, user } = show();
    expect(screen.getByText(t("app.ledger.title"))).toBeInTheDocument();
    const territories = screen.getByRole("button", { name: t("app.ledger.territories") });
    const trade = screen.getByRole("button", { name: t("app.ledger.trade") });
    expect(screen.getByText(t("app.ledger.spending"))).toBeInTheDocument();
    const tradeSum = ledger.rows.filter((row) => row.kind === "trade").reduce((sum, row) => sum + row.value, 0);
    expect(tradeSum).toBeGreaterThan(0);
    expect(trade.closest("tr")).toHaveTextContent(String(tradeSum));
    expect(territories).toHaveAttribute("aria-expanded", "true");
    await user.click(territories);
    expect(territories).toHaveAttribute("aria-expanded", "false");
    expect(territories.closest("tr")?.querySelector(".ledger-value")?.textContent).not.toBe("");
    expect(ledger.total).toBeGreaterThanOrEqual(tradeSum);
  });

  it("opens a trade partner into its sum, its end and what connects it", async () => {
    const { ledger, user } = show();
    await user.click(screen.getByRole("button", { name: t("app.ledger.trade") }));
    const partner = screen.getByRole("button", { name: /North/iu });
    await user.click(partner);
    const row = ledger.rows.find((entry) => entry.kind === "trade");
    expect(row?.details).toHaveLength(3);
    const list = within(partner.closest("tbody") as HTMLElement).getByRole("list");
    // Each side's share is of its partner's income.
    const share = tradeBreakdown(scenario, traded, republic)[0];
    expect(share?.basisOf).not.toBe(republic);
    expect(list).toHaveTextContent(
      t("app.ledger.tradeLine", {
        gain: share?.gain ?? 0,
        name: scenario.factions.find((f) => f.id === share?.basisOf)?.name ?? "",
        percent: share?.percent ?? 0
      })
    );
    expect(list).toHaveTextContent(t("app.ledger.tradeExpires", { turns: 4 }));
  });

  it("says when there are no partners, and shows no Trade where the resource is not traded", async () => {
    const { user } = show(start(scenario));
    await user.click(screen.getByRole("button", { name: t("app.ledger.trade") }));
    expect(screen.getByText(t("app.ledger.tradeNone"))).toBeInTheDocument();
    cleanup();
    show(traded, scenario, manpower);
    expect(screen.queryByRole("button", { name: t("app.ledger.trade") })).toBeNull();
  });
});

describe("the trade lines of a partner", () => {
  const detailsOf = (state: typeof traded, scene: Scenario = scenario) =>
    ledgersFor(scene, state, republic, [])
      .find((entry) => entry.resourceId === funds)
      ?.rows.filter((row) => row.kind === "trade");

  it("joins treaties with one partner into one row, with a set of lines for each", () => {
    const [first] = traded.diplomacy?.treaties ?? [];
    if (first === undefined) throw new Error("no treaty");
    const twice = withDiplomacy(start(scenario), {
      drafts: [],
      next: { [republic]: 10 },
      treaties: [first, { ...first, id: "republic-t10" }]
    });
    const rows = detailsOf(twice) ?? [];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.details).toHaveLength(6);
    expect(rows[0]?.value).toBe(2 * (tradeBreakdown(scenario, twice, republic)[0]?.gain ?? 0));
  });

  it("says a treaty with no end has none, and prints no link line where the rule links everyone", () => {
    const [first] = traded.diplomacy?.treaties ?? [];
    if (first === undefined) throw new Error("no treaty");
    const anyScene = {
      ...scenario,
      diplomacy: { ...scenario.diplomacy, trade: { ...scenario.diplomacy?.trade, link: "any" } }
    } as Scenario;
    const forever = withDiplomacy(start(scenario), {
      drafts: [],
      next: { [republic]: 10 },
      treaties: [{ ...first, endTurn: Infinity }]
    });
    const [row] = detailsOf(forever, anyScene) ?? [];
    expect(row?.details).toHaveLength(2);
    expect(row?.details).toContain(t("app.ledger.tradeNoEnd"));
  });

  it("names the port when only ports join the sides", () => {
    const [first] = traded.diplomacy?.treaties ?? [];
    if (first === undefined) throw new Error("no treaty");
    const board = start(scenario);
    const ports = Object.entries(board.subTerritories).filter(([, site]) => site.port > 0);
    const [mine, theirs] = [ports[0], ports[1]];
    if (mine === undefined || theirs === undefined) throw new Error("fewer than two ports");
    const seaborne = withDiplomacy(
      {
        ...board,
        subTerritories: Object.fromEntries(
          Object.entries(board.subTerritories).map(([key, site]) => [
            key,
            { ...site, holder: key === mine[0] ? republic : key === theirs[0] ? north : south }
          ])
        )
      },
      { drafts: [], next: { [republic]: 10 }, treaties: [first] }
    );
    const [row] = detailsOf(seaborne) ?? [];
    const port = requireSubTerritory(scenario, mine[0] as SubTerritoryId).name;
    expect(row?.details).toContain(t("app.ledger.tradeSea", { port }));
  });
});
