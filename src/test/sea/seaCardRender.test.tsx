// @vitest-environment jsdom
// The sea zone card as drawn: its title, and the Units and Ships rows of another side's table.
import { cleanup, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it } from "vitest";
import { t } from "../../main/i18n";
import "../../main/i18n/en/card";
import { offersHere, openSubject, type PlanningSession } from "../../main/state/planning";
import { PlaceCard } from "../../main/screens/cards/PlaceCard";
import { emptyDraft } from "../../main/state/session";
import type { Json } from "../support/modularFixture";
import { seaBoard, seaDocument, seaWorld, side, zone } from "../support/seaFixture";
import { testGame, testStore } from "../support/support";

afterEach(cleanup);

const document0 = seaDocument();
const ship = (id: string): Json => ({
  factionId: "red",
  formationKind: "other",
  fullStrength: 100,
  id,
  name: id,
  sources: [{ sourceId: "fixture" }],
  strength: 100,
  territoryId: "westfold",
  type: "frigate"
});
const scenario = seaWorld({
  ...document0,
  units: [...(document0["units"] as Json[]), ship("frigate-r"), ship("frigate-r2")]
});
const state = seaBoard(scenario, [
  ["red-guard", "red", "west-sea", "foot"],
  ["frigate-r", "red", "west-sea", "frigate"],
  ["frigate-r2", "red", "mid-sea", "frigate"],
  ["red-rangers", "red", "westfold", "foot"]
]);

function show(place: string): void {
  const session: PlanningSession = openSubject(
    {
      draft: { ...emptyDraft },
      factionId: side("blue"),
      game: { assignments: {}, gameId: testGame, history: [], ready: [], scenarioId: "sea" as never, state },
      phase: "planning"
    },
    { kind: "place", territoryId: zone(place) }
  );
  render(
    <Provider store={testStore()}>
      <PlaceCard
        offers={offersHere(scenario, session)}
        onUnitsOpenChange={() => undefined}
        scenario={scenario}
        session={session}
        territoryId={zone(place)}
        unitsOpen={false}
      />
    </Provider>
  );
}

const rowsOf = (): string[] => [...document.querySelectorAll(".side-table th")].map((cell) => cell.textContent);

describe("another side's forces in a zone card", () => {
  it("is titled Enemy forces at sea, and has Units and Ships rows for a mixed side", () => {
    show("west-sea");
    expect(screen.getByText(t("card.enemyTitleSea"))).toBeDefined();
    document.querySelector<HTMLElement>('[data-section="enemy"] summary, [data-section="enemy"] button')?.click();
    expect(rowsOf()).toEqual(expect.arrayContaining([t("card.unitsColumn"), t("card.shipsColumn")]));
  });

  it("has a Ships row and no Units row for a fleet alone", () => {
    show("mid-sea");
    document.querySelector<HTMLElement>('[data-section="enemy"] summary, [data-section="enemy"] button')?.click();
    expect(rowsOf()).toContain(t("card.shipsColumn"));
    expect(rowsOf()).not.toContain(t("card.unitsColumn"));
  });

  it("keeps the land title on land and no Ships row for soldiers", () => {
    show("westfold");
    expect(screen.getByText(t("card.enemyTitle"))).toBeDefined();
    document.querySelector<HTMLElement>('[data-section="enemy"] summary, [data-section="enemy"] button')?.click();
    expect(rowsOf()).not.toContain(t("card.shipsColumn"));
    expect(within(document.body).queryByText(t("card.enemyTitleSea"))).toBeNull();
  });
});
