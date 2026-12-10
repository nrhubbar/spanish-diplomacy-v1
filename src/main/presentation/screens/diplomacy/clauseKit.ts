import { diplomacyOf } from "../../../engine/diplomacy/state";
import { appliesTo, entryOf, itemsOf } from "../../../engine/manifest/items";
import { holdsWhole, holderOf, isPartitioned } from "../../../engine/partition/holders";
import { requestedActions } from "../../../engine/types/diplomacy";
import type {
  Clause,
  ClauseType,
  DiplomacyRules,
  FactionId,
  GameState,
  PactRecord,
  ResourceId,
  Scenario,
  SubTerritoryId,
  TerritoryId
} from "../../../engine/types";

/**
 * What a treaty is built from: the clauses a player can add, where they sit ("You ask", "You
 * offer"), the clause each choice starts as, and what may be edited in it. Pure: the screen draws
 * it, and the engine's own checks (`checkDraftBody`) judge the result.
 */

/** What a paid request may ask for. */
export const actionKinds = requestedActions;

/** A treaty has two sections: what you ask of the others, and what you offer them. */
export type Section = "ask" | "offer";

/** A choice in the menu: one of the engine's clause types, or a pact variant of the peace clause. */
export type Choice = ClauseType | "coalition" | "defensive" | "join-pact";

/** Everything a clause is made from. `others` are the parties besides you. */
export interface Kit {
  readonly me: FactionId;
  readonly others: readonly FactionId[];
  readonly rules: DiplomacyRules;
  readonly scenario: Scenario;
  readonly state: GameState;
}

/** A piece of ground a side may hand over: a whole territory, or one part of a territory made of parts. */
export interface Ground {
  readonly subTerritoryId?: SubTerritoryId;
  readonly territoryId: TerritoryId;
  readonly name: string;
}

export const groundKey = (ground: Pick<Ground, "subTerritoryId" | "territoryId">): string =>
  ground.subTerritoryId ?? ground.territoryId;

/** The common items that can change hands: for what you offer, those you have finished yourself; for what you ask, those you do not have yet. */
export function tradeableItems(
  scenario: Scenario,
  state: GameState,
  me: FactionId,
  section: Section
): readonly { readonly id: string; readonly name: string }[] {
  const mine = entryOf(state, me).done;
  return itemsOf(scenario).filter(
    (item) =>
      item.kind === "common" &&
      item.tradeable &&
      (section === "offer"
        ? mine[item.id] !== undefined && mine[item.id]?.bypassed !== true
        : mine[item.id] === undefined && appliesTo(item, me))
  );
}

/** The ground a side holds that it may hand over. */
export function groundOf(scenario: Scenario, state: GameState, factionId: FactionId): readonly Ground[] {
  if (isPartitioned(scenario)) {
    return scenario.subTerritories
      .filter((sub) => holderOf(scenario, state.subTerritories, sub.id) === factionId)
      .map((sub) => ({ name: sub.name, subTerritoryId: sub.id, territoryId: sub.territoryId }));
  }
  return scenario.territories
    .filter(
      (territory) =>
        state.control[territory.id]?.kind === "controlled" &&
        (state.control[territory.id] as { readonly factionId: FactionId }).factionId === factionId
    )
    .map((territory) => ({ name: territory.name, territoryId: territory.id }));
}

/** The territories a side holds whole, which it may open to others' marches. */
export function wholeGroundOf(scenario: Scenario, state: GameState, factionId: FactionId): readonly Ground[] {
  return scenario.territories
    .filter((territory) => holdsWhole(scenario, state, territory.id, factionId))
    .map((territory) => ({ name: territory.name, territoryId: territory.id }));
}

/** Every territory, for naming a target. */
export const placesOf = (scenario: Scenario): readonly Ground[] =>
  scenario.territories.map((territory) => ({ name: territory.name, territoryId: territory.id }));

const peace = (kit: Kit): Extract<Clause, { readonly type: "non-aggression" }> => ({
  members: [kit.me, ...kit.others],
  type: "non-aggression"
});

/** The pacts you are in, for leaving or joining. */
export const myPacts = (kit: Kit): readonly PactRecord[] =>
  (diplomacyOf(kit.state).pacts ?? []).filter((pact) => pact.members.includes(kit.me));

/** A pact you could join: every member is at the table and one of the others is not yet in it. */
export function joinable(kit: Kit): readonly PactRecord[] {
  const at = new Set([kit.me, ...kit.others]);
  return myPacts(kit).filter(
    (pact) =>
      pact.type !== "aggression" &&
      pact.members.every((id) => at.has(id)) &&
      [...at].some((id) => !pact.members.includes(id))
  );
}

/** The clauses a section offers, in the order the menu shows them, from the scenario's allowed kinds. */
export function menuFor(kit: Kit, section: Section): readonly Choice[] {
  const allowed = (type: ClauseType): boolean => kit.rules.clauses.includes(type);
  const asks: readonly Choice[] = [
    "transfer",
    "subsidy",
    "passage",
    "hand-ground",
    "give-item",
    "open-books",
    "joint-attack",
    "act-for-me"
  ];
  const offers: readonly Choice[] = [
    "transfer",
    "subsidy",
    "passage",
    "hand-ground",
    "give-item",
    "open-books",
    "non-aggression",
    "defensive",
    "coalition",
    "join-pact",
    "trade-agreement",
    "leave-pact"
  ];
  return (section === "ask" ? asks : offers).filter((choice) => {
    switch (choice) {
      case "defensive":
      case "coalition":
        return allowed("non-aggression");
      case "join-pact":
        return allowed("non-aggression") && joinable(kit).length > 0;
      case "leave-pact":
        return allowed("leave-pact") && myPacts(kit).length > 0;
      case "give-item":
        return allowed("give-item") && tradeableItems(kit.scenario, kit.state, kit.me, section).length > 0;
      default:
        return allowed(choice);
    }
  });
}

const firstOther = (kit: Kit): FactionId => kit.others[0] ?? kit.me;

/** The turn a timed clause starts with: the turn after this one. */
export const nextTurn = (kit: Kit): number => kit.state.turnNumber + 1;

/** The clause a choice starts as, or undefined when nothing can be filled in yet (no ground to give, no pact to leave). */
export function startClause(kit: Kit, section: Section, choice: Choice): Clause | undefined {
  const other = firstOther(kit);
  const [giver, taker] = section === "offer" ? [kit.me, other] : [other, kit.me];
  const resourceId: ResourceId = kit.rules.trade.resourceId;
  switch (choice) {
    case "transfer":
      return { amount: 5, from: giver, resourceId, to: taker, type: "transfer" };
    case "subsidy":
      return { amount: 2, from: giver, resourceId, to: taker, type: "subsidy" };
    case "hand-ground": {
      const ground = groundOf(kit.scenario, kit.state, giver)[0];
      return ground === undefined
        ? undefined
        : {
            from: giver,
            ...(ground.subTerritoryId === undefined ? {} : { subTerritoryId: ground.subTerritoryId }),
            territoryId: ground.territoryId,
            to: taker,
            type: "hand-ground"
          };
    }
    case "give-item": {
      const itemId = tradeableItems(kit.scenario, kit.state, kit.me, section)[0]?.id;
      return itemId === undefined ? undefined : { from: giver, itemId, to: taker, type: "give-item" };
    }
    case "passage": {
      const ground = wholeGroundOf(kit.scenario, kit.state, giver)[0];
      return ground === undefined
        ? undefined
        : { from: giver, territoryIds: [ground.territoryId], to: taker, type: "passage" };
    }
    case "trade-agreement":
      return { a: kit.me, b: other, type: "trade-agreement" };
    case "non-aggression":
      return peace(kit);
    case "defensive":
    case "coalition":
      return { ...peace(kit), pact: choice };
    case "join-pact": {
      const pact = joinable(kit)[0];
      return pact === undefined
        ? undefined
        : { members: [...new Set([...pact.members, kit.me, ...kit.others])], pactId: pact.id, type: "non-aggression" };
    }
    case "joint-attack": {
      const target = placesOf(kit.scenario)[0];
      return target === undefined
        ? undefined
        : { attackers: [kit.me, other], territoryId: target.territoryId, turn: nextTurn(kit), type: "joint-attack" };
    }
    case "act-for-me": {
      const target = placesOf(kit.scenario)[0];
      return target === undefined
        ? undefined
        : {
            action: { kind: "attack", territoryId: target.territoryId },
            actor: other,
            amount: 5,
            payer: kit.me,
            resourceId,
            turn: nextTurn(kit),
            type: "act-for-me"
          };
    }
    case "leave-pact": {
      const pact = myPacts(kit)[0];
      return pact === undefined ? undefined : { pactId: pact.id, party: kit.me, type: "leave-pact" };
    }
    case "open-books":
      return section === "offer"
        ? { shown: kit.me, type: "open-books", viewer: other }
        : { shown: other, type: "open-books", viewer: kit.me };
  }
}

/** The choice a clause was made from, for its heading. */
export function choiceOf(clause: Clause): Choice {
  if (clause.type === "non-aggression")
    return clause.pactId !== undefined ? "join-pact" : (clause.pact ?? "non-aggression");
  return clause.type;
}

/** The side of the table a clause is on, the other party to it, for the "With" choice. */
export function counterpart(clause: Clause, me: FactionId): FactionId | undefined {
  switch (clause.type) {
    case "transfer":
    case "subsidy":
    case "hand-ground":
    case "give-item":
    case "passage":
      return clause.from === me ? clause.to : clause.from;
    case "trade-agreement":
      return clause.a === me ? clause.b : clause.a;
    case "open-books":
      return clause.viewer === me ? clause.shown : clause.viewer;
    case "act-for-me":
      return clause.actor;
    case "joint-attack":
      return clause.attackers.find((id) => id !== me);
    default:
      return undefined;
  }
}

/** The clause with another side across the table from you. */
export function withCounterpart(clause: Clause, me: FactionId, other: FactionId): Clause {
  switch (clause.type) {
    case "transfer":
    case "subsidy":
    case "hand-ground":
    case "give-item":
    case "passage":
      return clause.from === me ? { ...clause, to: other } : { ...clause, from: other };
    case "trade-agreement":
      return { ...clause, a: me, b: other };
    case "open-books":
      return clause.viewer === me ? { ...clause, shown: other } : { ...clause, viewer: other };
    case "act-for-me":
      return { ...clause, actor: other };
    case "joint-attack":
      return { ...clause, attackers: [me, other] };
    default:
      return clause;
  }
}

/** Every side across the table, when a treaty has more than one, the choices of "With". */
export const hasCounterpart = (clause: Clause, me: FactionId): boolean => counterpart(clause, me) !== undefined;

/** The sections a treaty's clauses fall in, as a player wrote them: the clauses a body is built from (`asks`, then `offers`). */
export const bodyClauses = (asks: readonly Clause[], offers: readonly Clause[], secret: boolean): readonly Clause[] =>
  [...offers, ...asks].map((clause) => {
    const plain = Object.fromEntries(Object.entries(clause).filter(([name]) => name !== "secret")) as unknown as Clause;
    return secret ? { ...plain, secret: true as const } : plain;
  });

/** A clause moved to the section it reads best in, when a draft written elsewhere is opened to change: what you give is an offer. */
export function sectionOf(clause: Clause, me: FactionId): Section {
  switch (clause.type) {
    case "transfer":
    case "subsidy":
    case "hand-ground":
    case "give-item":
    case "passage":
      return clause.from === me ? "offer" : "ask";
    case "open-books":
      return clause.shown === me ? "offer" : "ask";
    case "joint-attack":
    case "act-for-me":
      return "ask";
    default:
      return "offer";
  }
}
