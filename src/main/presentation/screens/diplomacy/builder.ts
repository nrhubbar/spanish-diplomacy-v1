import type {
  Clause,
  DiplomacyRefusal,
  DraftBody,
  FactionDefinition,
  FactionId,
  GameState,
  Order,
  Scenario,
  UnitId
} from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/diplomacyScreen";
import type { PlanEntryShape, PlanKeyShape } from "../../orders/feedback";
import { unitName } from "../../words/names";
import type { Build } from "./build";
import { bodyClauses, type Choice, type Kit, menuFor, type Section, sectionOf, startClause } from "./clauseKit";
import { draftRefusal, rulesOf, type Stance, stanceOf, stances } from "./model";
import { placeName, sentences, sideName } from "./words";

/**
 * The treaty builder as the screen shows it: the treaty as the engine would read it, what it would
 * refuse, and every list the sections draw; and the changes a tap makes to the treaty being
 * written. Pure: the screen keeps the `Build` in the `ui` slice and draws what this returns.
 */

/** What the builder is worked out from. */
export interface BuilderInput {
  readonly build: Build;
  /** Sides whose turn is over, and who are people: they can no longer be asked. */
  readonly committed: ReadonlySet<FactionId>;
  /** The plan's entries, for the orders a demand attaches. */
  readonly plan: readonly PlanEntryShape[];
  readonly scenario: Scenario;
  readonly state: GameState;
  readonly viewer: FactionId;
}

/** One of the plan's orders a demand can carry, as its checkbox says it. */
export interface AttachRow {
  readonly key: PlanKeyShape;
  readonly label: string;
  readonly on: boolean;
  /** Ticking it would pass the most orders a demand may carry. */
  readonly full: boolean;
}

/** One section's menu entry: a clause it can add, and whether it can be added now. */
export interface MenuRow {
  readonly choice: Choice;
  readonly disabled: boolean;
}

export interface BuilderModel {
  readonly attach: readonly AttachRow[];
  readonly body: DraftBody;
  /** Sides that can still be added, grouped by how this side stands with them. */
  readonly candidates: readonly { readonly sides: readonly FactionDefinition[]; readonly stance: Stance }[];
  /** More than two sides across the table: the list folds. */
  readonly folds: boolean;
  readonly kit: Kit;
  readonly lifetimes: readonly number[];
  /** Another side can be added (a new treaty, under the limit, with sides left). */
  readonly canAddSide: boolean;
  readonly maxAttached: number;
  readonly maxParties: number;
  readonly menus: Readonly<Record<Section, readonly MenuRow[]>>;
  readonly names: readonly string[];
  readonly refusal: DiplomacyRefusal | undefined;
  readonly sections: readonly Section[];
  /** The treaty can be sent: it has terms and the engine would take it. */
  readonly sendable: boolean;
  /** The treaty in plain words: what you offer, then what you ask. */
  readonly summary: readonly string[];
}

/** The lengths a treaty can be offered for: a few short ones and the longest. */
const lifetimesUpTo = (max: number): readonly number[] => [
  ...new Set([1, 2, 3, 5, max].filter((turns) => turns >= 1 && turns <= max))
];

const isAttachable = (order: Order): boolean => order.kind === "move" || order.kind === "air-mission";

const unitOf = (order: Order): UnitId | undefined => ("unitId" in order ? order.unitId : undefined);

/** Where an attachable order goes: a move's destination, a mission's place. */
const targetOf = (order: Order) =>
  "to" in order
    ? order.to
    : "mission" in order && "territoryId" in order.mission
      ? order.mission.territoryId
      : undefined;

/** The checkbox line of an order: its unit, and where it goes when it goes somewhere. */
function attachLabel(scenario: Scenario, order: Order): string {
  const unit = unitOf(order);
  const name = unit === undefined ? "" : unitName(scenario, unit);
  const target = targetOf(order);
  return target === undefined
    ? name
    : t("diplomacyScreen.attachLine", { place: placeName(scenario, target), unit: name });
}

export function builderModel({ build, committed, plan, scenario, state, viewer }: BuilderInput): BuilderModel {
  const rules = rulesOf(scenario);
  const { limits } = rules;
  const kit: Kit = { me: viewer, others: build.others, rules, scenario, state };
  const attached = build.attach.flatMap((key) => plan.filter((entry) => entry.key === key).map((entry) => entry.order));
  const body: DraftBody = {
    clauses: bodyClauses(build.asks, build.demand ? [] : build.offers, build.secret),
    lifetime: build.lifetime,
    parties: [viewer, ...build.others],
    ...(build.demand
      ? {
          ultimatum: {
            orders: [...build.kept, ...attached],
            ...(build.threat === undefined ? {} : { threat: build.threat })
          }
        }
      : {})
  };
  // Units already ordered elsewhere this turn cannot be promised; the orders attached to the demand are its own.
  const ordered = new Set(
    plan.flatMap((entry) => {
      const unit = unitOf(entry.order);
      return build.attach.includes(entry.key) || unit === undefined ? [] : [unit];
    })
  );
  const refusal =
    body.clauses.length === 0 || build.others.length === 0
      ? undefined
      : draftRefusal(scenario, state, viewer, body, ordered, committed, build.amend);
  const left = scenario.factions.filter((faction) => faction.id !== viewer && !build.others.includes(faction.id));
  const total = build.asks.length + build.offers.length;
  const sections: readonly Section[] = build.demand ? ["ask"] : ["ask", "offer"];
  const menu = (section: Section): readonly MenuRow[] =>
    menuFor(kit, section).map((choice) => ({
      choice,
      disabled: startClause(kit, section, choice) === undefined || total >= limits.maxClauses
    }));
  const taken = build.attach.length + build.kept.length;
  return {
    attach: plan
      .filter((entry) => isAttachable(entry.order))
      .map((entry) => {
        const on = build.attach.includes(entry.key);
        return {
          full: !on && taken >= limits.maxAttachedOrders,
          key: entry.key,
          label: attachLabel(scenario, entry.order),
          on
        };
      }),
    body,
    canAddSide:
      build.amend === undefined && !build.demand && build.others.length + 1 < limits.maxParties && left.length > 0,
    candidates: stances
      .map((stance) => ({
        sides: left.filter((faction) => stanceOf(scenario, state, viewer, faction.id) === stance),
        stance
      }))
      .filter((group) => group.sides.length > 0),
    folds: build.others.length > 2,
    kit,
    lifetimes: lifetimesUpTo(limits.maxLifetime),
    maxAttached: limits.maxAttachedOrders,
    maxParties: limits.maxParties,
    menus: { ask: menu("ask"), offer: menu("offer") },
    names: build.others.map((id) => sideName(scenario, id)),
    refusal,
    sections,
    sendable: refusal === undefined && body.clauses.length > 0,
    summary: [
      ...(build.demand || build.offers.length === 0
        ? []
        : [t("diplomacyScreen.summaryOffer", { clauses: sentences(scenario, build.offers) })]),
      ...(build.asks.length === 0
        ? []
        : [t("diplomacyScreen.summaryAsk", { clauses: sentences(scenario, build.asks) })])
    ]
  };
}

/** The clauses of a section. */
export const clausesIn = (build: Build, section: Section): readonly Clause[] =>
  section === "ask" ? build.asks : build.offers;

/** A section's clauses changed. */
export function withClauses(
  build: Build,
  section: Section,
  change: (clauses: readonly Clause[]) => readonly Clause[]
): Build {
  return section === "ask" ? { ...build, asks: change(build.asks) } : { ...build, offers: change(build.offers) };
}

/** A clause of the menu's choice added to a section, the menu closed; the same build when none can be made. */
export function withChoice(build: Build, kit: Kit, section: Section, choice: Choice): Build {
  const made = startClause(kit, section, choice);
  return made === undefined ? build : { ...withClauses(build, section, (all) => [...all, made]), menu: undefined };
}

/** The treaty's terms as the computer suggested changing them, sorted back into what you ask and offer. */
export function withBody(build: Build, body: DraftBody, viewer: FactionId): Build {
  return {
    ...build,
    asks: body.clauses.filter((clause) => sectionOf(clause, viewer) === "ask"),
    lifetime: body.lifetime,
    offers: body.clauses.filter((clause) => sectionOf(clause, viewer) === "offer")
  };
}

/** A side ticked on or off across the table. */
export const withSide = (build: Build, side: FactionId, on: boolean): Build => ({
  ...build,
  others: on ? [...build.others, side] : build.others.filter((other) => other !== side)
});

/** An order ticked onto the demand, or off it. */
export const withAttached = (build: Build, key: PlanKeyShape, on: boolean): Build => ({
  ...build,
  attach: on ? [...build.attach, key] : build.attach.filter((each) => each !== key)
});

/** Where leaving the builder goes: the side it came from, the draft being changed, or the list. */
export function leaveTo(
  build: Build
):
  | { readonly id: FactionId; readonly view: "side" }
  | { readonly id: string; readonly view: "draft" }
  | { readonly view: "list" } {
  const [first] = build.others;
  if (build.amend !== undefined) return { id: build.amend.id, view: "draft" };
  if (first !== undefined && build.others.length === 1) return { id: first, view: "side" };
  return { view: "list" };
}
