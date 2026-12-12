// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { FactionId } from "../../../main/engine/types";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/online";
import { playerOf } from "../../../main/presentation/screens/online/names";
import { OnlineContext, type OnlineAccess } from "../../../main/screens/online/OnlineContext";
import { PlayedBy } from "../../../main/screens/report/PlayedBy";
import { testRegistry, spainId } from "../../support/support";

afterEach(cleanup);

const seat = (factionId: string, holder: "COMPUTER" | "OPEN" | "PERSON", extra: object = {}) => ({
  factionId: factionId as FactionId,
  holder,
  host: false,
  mine: false,
  planning: false,
  ready: false,
  ...extra
});
const seats = [
  seat("republic", "PERSON", { mine: true }),
  seat("north", "PERSON", { name: "Ana Lopez" }),
  seat("south", "COMPUTER")
];

describe("who played each faction", () => {
  it("names a person by their chosen name, you as you, and a computer's faction as a computer", () => {
    const { scenario } = testRegistry().require(spainId);
    const online = { game: { seats, status: "PLAYING" } } as unknown as OnlineAccess;
    render(
      <OnlineContext value={online}>
        <PlayedBy scenario={scenario} />
      </OnlineContext>
    );
    expect(screen.getByText(t("online.report.playedBy"))).toBeInTheDocument();
    expect(screen.getByText("Ana Lopez")).toBeInTheDocument();
    expect(screen.getByText(t("online.game.you"))).toBeInTheDocument();
    const south = scenario.factions.find((faction) => faction.id === "south");
    expect(screen.getByText(t("online.name.computer", { faction: south?.name ?? "" }))).toBeInTheDocument();
  });

  it("shows nothing for a game on this device", () => {
    const { scenario } = testRegistry().require(spainId);
    const { container } = render(<PlayedBy scenario={scenario} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("tells a named person, a computer and an unknown faction apart", () => {
    expect(playerOf({ seats }, "north" as FactionId)).toEqual({ kind: "person", name: "Ana Lopez" });
    expect(playerOf({ seats }, "south" as FactionId)).toEqual({ kind: "computer" });
    expect(playerOf({ seats }, "republic" as FactionId)).toEqual({ kind: "unknown" });
    expect(playerOf(undefined, "north" as FactionId)).toEqual({ kind: "unknown" });
  });
});
