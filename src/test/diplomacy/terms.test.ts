import { beforeAll, describe, expect, it } from "vitest";
import { loadDiplomacyWords } from "../../main/presentation/diplomacy/treatyWords";
import { termRow } from "../../main/presentation/diplomacy/treaties";
import type { Clause } from "../../main/engine/types";
import { territory } from "../support/support";
import { funds, north, republic, south, transfer, world } from "./fixture";
import { t } from "../../main/i18n";
import "../../main/i18n/en/diplomacy";

const scenario = world();
const place = territory("madrid");
const name = (id: typeof north): string => scenario.index.factions.get(id)?.name ?? "";

beforeAll(async () => {
  await loadDiplomacyWords();
});

describe("a clause as a row of the terms table: From, Gives, To", () => {
  it("names the giver, what is given and the receiver for the one-way clauses", () => {
    expect(termRow(scenario, transfer(republic, north, 5))).toMatchObject({ from: name(republic), to: name(north) });
    const hand = termRow(scenario, { from: north, territoryId: place, to: republic, type: "hand-ground" });
    expect(hand).toEqual({ from: name(north), gives: scenario.index.territories.get(place)?.name, to: name(republic) });
    expect(termRow(scenario, { from: north, to: republic, type: "passage" }).gives).toBe(t("diplomacy.termAccess"));
    expect(
      termRow(scenario, { amount: 2, from: north, resourceId: funds, to: republic, type: "subsidy" }).gives
    ).toContain("2");
    expect(termRow(scenario, { shown: north, type: "open-books", viewer: republic })).toMatchObject({
      from: name(north),
      gives: t("diplomacy.termBooks"),
      to: name(republic)
    });
    expect(termRow(scenario, { a: north, b: south, type: "trade-agreement" })).toMatchObject({
      from: name(north),
      to: name(south)
    });
  });

  it("puts the sides of a pact or a joint act From, and Each other To", () => {
    const rows = (clause: Clause) => termRow(scenario, clause);
    const each = t("diplomacy.termEach");
    expect(rows({ members: [north, south], type: "non-aggression" })).toMatchObject({
      gives: t("diplomacy.termPeace"),
      to: each
    });
    expect(rows({ members: [north, south], pact: "coalition", type: "non-aggression" }).gives).toBe(
      t("diplomacy.termCoalition")
    );
    expect(rows({ members: [north, south], pact: "defensive", type: "non-aggression" }).gives).toBe(
      t("diplomacy.termDefence")
    );
    expect(rows({ members: [north, south], pactId: "p1", type: "non-aggression" }).gives).toBe(t("diplomacy.termJoin"));
    expect(rows({ attackers: [north, south], territoryId: place, turn: 3, type: "joint-attack" }).to).toBe(each);
    expect(rows({ pactId: "p1", party: north, type: "leave-pact" }).to).toBe(t("diplomacy.termPact"));
  });

  it("says a paid action from the payer to the actor, and marks a secret clause", () => {
    for (const kind of ["attack", "raid", "stay-out"] as const) {
      const row = termRow(scenario, {
        action: { kind, territoryId: place },
        actor: north,
        amount: 1,
        payer: south,
        resourceId: funds,
        turn: 2,
        type: "act-for-me"
      });
      expect(row).toMatchObject({ from: name(south), to: name(north) });
    }
    const secret = termRow(scenario, { from: north, secret: true, to: republic, type: "passage" });
    expect(secret.gives).toBe(t("diplomacy.termSecret", { gives: t("diplomacy.termAccess") }));
  });
});
