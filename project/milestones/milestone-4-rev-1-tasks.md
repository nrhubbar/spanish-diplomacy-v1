# Milestone 4 Revision 1: tasks

Milestone 4 is the phone redesign. Revision 1 attempts the whole milestone at production quality; the owner playtests it, then decides on more revisions. It ships as one commit on `main`, which must pass CI (`npm run verify:linux`) with 95% confidence.

Read first, in this order:
1. `project/milestones/milestone-4-ideation/owner-answers.md`: the owner's decisions. **They win** over the published plan page and its mockups wherever the two differ.
2. This file: the design, the frozen contracts, who owns what, and the definition of done.
3. Only what your workstream needs from `project/milestones/milestone-4-ideation/research/` (`01-feature-index.md`, `02-text-audit.md`, `03-data-model.md`; `04` and `05` are background).

Rules for every worker: `project/milestones/m3r4-progress/shell-rules.md` (timeouts, no waiting, one full unit run at a time on a shared machine). **No `npm run sim`.** Commit on your own branch when your checks pass; never push; stage by path; never bare `git stash`. Don't touch `e2e/baselines/**` or `e2e/production.spec.ts` (the end-of-revision workstream does, with the owner's leave).

## 1. The design in one page

**Audience.** Men of 55 and over on phones: big fingers, reading glasses, not tech-savvy. Portrait first. Everything that helps them goes to desktop too.

**Three patterns, used for everything.**
1. **Tap a place, get its card.** The card is the only panel. Name, one line of facts, and what you can do there as big buttons.
2. **Pick from a list.** Every choice is a list of same-sized rows: where to go, which forces to send, what to recruit, what to build, where to fly. A row that needs a decision opens a **forecast** with one button, **Give the order**.
3. **One list of orders.** Every order in one place, each with **Remove**. Units with no order are listed with what they will do. The turn ends from here.

**Screen layout.**
- **Top bar** (one row): Funds, Men and Goal chips. Resource names come from the scenario. Goal reads "6 of 10" for the territory target.
- **Map**: fills the space between the bars. Nothing on it but the map, its markers and order arrows.
- **Card host**: empty when nothing is chosen (the map fills the screen). Portrait: the bottom of the screen, up to half its height, and up to 85% for a list. Landscape and desktop (width 900 px or more, or landscape): docked right, 400 px wide, full height between the bars.
- **Bottom bar**: Map, Orders (with a count), Report, More, and **End turn**. Words under every icon.

**Sizes (U-2, U-3, U-4).** Tokens in CSS, set on `:root` with `data-size="standard" | "large"`:

| Token | Standard | Large |
|---|---|---|
| `--tap` (every target, both ways) | 56px | 64px |
| `--tap-main` (Give the order, End turn, Send orders) | 64px | 72px |
| `--tap-gap` (between targets) | 8px | 10px |
| `--text-body` | 16px | 19px |
| `--text-small` (bold labels only) | 14px | 16px |
| `--text-title` | 22px | 26px |

Nothing smaller than `--text-small`. The setting lives under More, Settings ("Text and buttons: Standard, Large"), is stored beside the sound settings, and applies at once.

**The map (U-10 to U-14).**
- A tap hits a **territory**. A marker or callout is part of its territory's hit area: a tap on it selects the territory, never units. Units are picked in the card.
- **One marker for each side** in a territory: `×5 12-23` (units, attack-defence). A contested territory's marker has a row per side. No per-unit counters.
- **Callouts**: where a marker doesn't fit inside its territory at the current zoom, it is drawn beside it with a leader line, preferring sea or open space. As you zoom in, a marker that now fits moves inside its territory. Computed from geometry for any map; no scenario ids in code.
- **Zoom**: pinch on touch; wheel, trackpad and keys on desktop. **No zoom buttons.** The deepest zoom is the one at which a marker fits the smallest territory of the map, computed per map. Zooming never changes what a tap means.
- **Districts** (sub-territories) are shaded on the map and reached only as rows in the place card.
- Gone: tapping unit counters, the long-press wheel (U-8; right-click on desktop opens the place card), the sheet handle and pane resizing, tabs, hover-only facts, the map's "i", Legend and Layers buttons on the map (both move under More).

**Orders (U-15 to U-21).**
- **The place card** lists actions from the engine's `actionsFor` (section 2.2): for your own place, Move or attack (with **Choose units** under it), Recruit, Build, Replenish, Dig in, Disband, and Fly for aircraft there, Sack for a general. For an enemy or contested place, **Invade** (or **Reinforce** for your own): the target-first screen (U-5 note, the "invasion screen", upgraded). A greyed action shows its one reason.
- **Applies to** all of your units in the place, unless Choose units was opened (U-20).
- **Committing (U-15)**: anything with a target, or with a loss (Disband, Sack, leaving dug-in works), goes through a forecast card with **Give the order**. Recruit, build, replenish and dig in are one tap. **Remove** undoes any order from the Orders list or the card.
- **Routes (U-21)**: the game picks the best route; the target row says how ("by rail"); **Change route** appears only when there is a real choice. Mode words come from the scenario.
- **Odds (U-19)**: written as now, `≈ 1:1 · 15%`. The forecast counts every unit already ordered to the same place, and says which.
- **Contested ground (U-16)**: units there attack unless given another order, as now. **No Hold order.** The Orders list says so ("4 units keep attacking: Asturias, Aragón").
- **Ending the turn (U-17, U-18)**: End turn opens the Orders list; its last button is **Send orders**. No warning dialog: the list shows **Still to do** (idle forces, unspent money, aircraft on the ground) at the top and **Everyone else** (what units without orders will do) at the bottom.

**Report (U-23).** After the turn: a headline, every side's score (all sides, scrollable for 22 powers), then the battles worst first. A battle opens a battle card; **Next battle** walks through them. The dispatches keep their voice, with more variants for each outcome, chosen by battle and turn, never at random.

**More.** Rules (six lines, from the text audit), Legend, Map layers (a few switches), Settings (size, sound), Exit.

**Words (U-22 to U-27).** Follow `research/02-text-audit.md`: cut the explaining lines, say each fact once, the staff-officer voice, "district" for sub-territory, `12-23` on the map and "attack 12, defence 23" on the card. Every string through the translation framework (section 2.4).

**Both scenarios (U-35).** Spain and Europe 1805 both pass the rubric. Each scenario brings its own UI colours. A scenario without aircraft, trucks, rail or sea moves never shows them or their words. Era words (Motor, Rail) come from data.

**Drawing (U-36).** Nothing is built while hidden. Map layers that are off are not mounted. One ceiling on elements at rest, checked in one test. No more than that.

## 2. Frozen contracts

Workers in parallel code against these. A worker who finds one wrong changes it only after telling the coordinator, in their hand-back or by message, with the reason.

### 2.1 The plan and the cursor (`src/main/state/planning/plan.ts`, workstream `plan`)

```ts
/** A stable key: one order per unit, numbered slots for recruits and builds. */
export type PlanKey = `unit:${string}` | `recruit:${string}:${number}` | `build:${string}:${number}`;
export interface PlanEntry { readonly key: PlanKey; readonly order: Order }
/** What the player has ordered this turn: the engine's orders, keyed, in the order given. */
export interface Plan { readonly entries: readonly PlanEntry[] }

export const emptyPlan: Plan;
export function planOrders(plan: Plan): readonly Order[];            // what save-orders and End Turn send
export function setEntries(plan: Plan, entries: readonly PlanEntry[]): Plan;   // replaces same keys, appends new
export function removeKeys(plan: Plan, keys: readonly PlanKey[]): Plan;
export function keyOf(order: Order, plan: Plan): PlanKey;             // unit orders by unit; recruit/build get the next free slot
export function planFromOrders(orders: readonly Order[]): Plan;       // reload from the host

/** What the player is looking at. Never saved. */
export type Subject =
  | { readonly kind: "place"; readonly territoryId: TerritoryId }
  | { readonly kind: "unit"; readonly unitId: UnitId };            // an aircraft or a general, opened from a place card
export interface Proposal {
  readonly action: ActionKind;                                       // from 2.2
  readonly subject: Subject;
  readonly unitIds: readonly UnitId[];                               // the units it applies to
  readonly target?: TargetRef;                                       // from 2.2, once chosen
  readonly routeIndex?: number;                                      // a chosen alternative route, when there is one
}
export interface Cursor {
  readonly subject?: Subject;
  readonly chosenUnitIds?: readonly UnitId[];                        // set only after Choose units
  readonly proposal?: Proposal;
  readonly districtId?: SubTerritoryId;                              // a district row opened in the card
}
export interface Draft { readonly plan: Plan; readonly cursor: Cursor; readonly feedback?: Feedback }
```

- `Draft` replaces today's seven collections, `selected*`, `focusedSubTerritoryId`, `stage` and `orderedToStay`. `orderedToStay` goes (no Hold order; Dig in clears a unit's order).
- A **group move** is one entry per unit. The Orders list groups entries by `from`, `to` and kind into one row; Remove on a row removes every key in it.
- Feedback stays codes. A given order sets an `order-given` feedback code (today a move sets none).
- `src/test/focusKeepsPlan.test.ts` (the U-31 fix) must keep passing in spirit: change its accessors, not what it checks.

### 2.2 What can be done here (`src/main/engine/actions/`, workstream `actions`)

Pure engine code. It reads only `scenario`, the player's view of the state (`viewFor`), the faction and the plan's orders. It returns codes, never words.

```ts
export type ActionKind =
  | "move" | "withdraw" | "dig-in" | "replenish" | "disband"            // the units in a place you hold
  | "invade" | "reinforce"                                              // target first: send forces into this place
  | "recruit" | "build"                                                 // a place you hold
  | "fly" | "sack";                                                     // a unit subject: an aircraft, a general

export type Availability = { readonly ok: true } | { readonly ok: false; readonly refusal: Refusal };
export interface ActionOffer {
  readonly kind: ActionKind;
  readonly availability: Availability;
  readonly unitIds: readonly UnitId[];      // the units it would apply to (empty for recruit and build)
  readonly loses?: "works" | "units";       // why a forecast is needed for a one-tap kind
}
export function actionsFor(scenario: Scenario, view: GameState, factionId: FactionId,
  subject: { kind: "place"; territoryId: TerritoryId; unitIds?: readonly UnitId[] } | { kind: "unit"; unitId: UnitId },
  planned: readonly Order[]): readonly ActionOffer[];

export type TargetRef =
  | { readonly kind: "territory"; readonly territoryId: TerritoryId }
  | { readonly kind: "district"; readonly subTerritoryId: SubTerritoryId };

export interface RouteChoice { readonly route: MoveRoute; readonly modeId: string }   // modeId names a scenario move mode
export interface TargetOffer {
  readonly target: TargetRef;
  readonly relation: "attack" | "join-battle" | "reinforce" | "withdraw" | "mission";
  readonly routes: readonly RouteChoice[];   // best first; length > 1 only when there is a real choice
  readonly availability: Availability;
}
/** Where a Move, Withdraw or Fly from this subject can go. */
export function targetsFor(scenario, view, factionId, request:
  | { kind: "move" | "withdraw"; from: TerritoryId; unitIds: readonly UnitId[] }
  | { kind: "fly"; unitId: UnitId; mission: AirMission["kind"] },
  planned: readonly Order[]): readonly TargetOffer[];

/** Target first: every force of the faction that can reach this place this turn. */
export interface ForceOffer { readonly from: TerritoryId; readonly unitIds: readonly UnitId[]; readonly routes: readonly RouteChoice[]; readonly availability: Availability }
export function forcesFor(scenario, view, factionId, target: TerritoryId, planned: readonly Order[]): readonly ForceOffer[];

/** One estimate for everything sent to a place, naming what it counts. */
export interface Operation { readonly target: TerritoryId; readonly unitIds: readonly UnitId[]; readonly aircraftIds: readonly UnitId[]; readonly estimate: BattleEstimate }
export function operationOn(scenario, view, factionId, target: TerritoryId, planned: readonly Order[], extra?: readonly Order[]): Operation | undefined;

/** Recruit and build choices with their reasons, and when a queued build will finish. */
export function recruitChoices(scenario, view, factionId, territoryId: TerritoryId, planned: readonly Order[]): readonly { unitTypeId: UnitTypeId; availability: Availability }[];
export function buildChoices(scenario, view, factionId, territoryId: TerritoryId, planned: readonly Order[]): readonly { subTerritoryId: SubTerritoryId; project: BuildProject; availability: Availability; finishesOnTurn: number }[];
```

- Build these on today's validators (`validateOrder`, `legalDestinations`, `routeOffers`, `estimateBattle`, the recruit and build checks). One copy of each rule: the five places in `state/` and `presentation/` that work out "what can I do" today are replaced by calls to these.
- A test asserts that every offered, available action validates through `validateOrder` when given.
- Missing refusal codes are added to `engine/types/refusals.ts` and worded in `presentation/refusals.ts`.

### 2.3 The forecast

`operationOn(..., extra)` with the proposal's orders as `extra` gives the forecast. The card shows `≈ 2:1 · 25%`, the units counted ("5 units from Madrid, 2 from Toledo already ordered"), the cost, and what is left behind. Odds wording is unchanged (U-19).

### 2.4 Text (`src/main/i18n/`, workstream `words`)

The initial script is 152.3 of the owner's 155 kB gzip budget, so the framework is our own, small and typed. It is not a library.

```ts
export type Locale = "en";
export type MessageKey = /* union of every key in the English catalog, generated by type */;
export function t(key: MessageKey, params?: Readonly<Record<string, string | number>>): string;
export function useT(): typeof t;                    // re-renders on a locale change
export function setLocale(locale: Locale): Promise<void>;   // lazy-loads non-English catalogs
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string;
```

- Catalogs: `src/main/i18n/en/<area>.ts`, one per screen or area, plain `as const` objects. Keys are `area.name` (`card.moveOrAttack`, `orders.sendOrders`).
- Messages use `{name}` placeholders and `{count, plural, one {# unit} other {# units}}`, with `Intl.PluralRules`.
- `presentation/` functions call `t()` and return strings, as today. Components call `useT()`.
- Scenario words (faction, unit, resource, mode and place names) stay in scenario data.
- A lint rule (`no-restricted-syntax` on `JSXText` with letters, and on string literals passed to known text props) is a **warning** until the final sweep, then an **error**.
- **New code writes new strings straight into the catalogs.** Don't add English literals anywhere.

### 2.5 Scenario theme and features (`workstream theme`)

- Schema: an optional `theme` block in the scenario, `{ "ui": { "canvas", "paper", "paperDeep", "ink", "inkSoft", "rule", "accent", "accentDark" } }`. Hex colours. Applied as the existing CSS variables (`--canvas`, `--paper`, `--paper-deep`, `--ink`, `--ink-soft`, `--rule`, `--accent`, `--accent-dark`) on the game screen. Spain keeps today's values; Europe 1805 gets its own.
- `presentation/features.ts`: `scenarioFeatures(scenario)` returns what the data contains: `aircraft`, `trucks`, `rail`, `sea`, `generals`, `buildings`, `moveModes` (with their names from data). **Not** from the `rules` flags (Europe 1805 declares air missions but has no aircraft). Every screen hides what is absent.

## 3. Workstreams

Phase 1 runs in parallel from `m4r1`. Phase 2 starts as Phase 1 merges. Each worker works in `../spanish-diplomacy-v1-m4r1-<name>` on branch `m4r1-<name>`.

| # | Workstream | Phase | Owns | Does not touch |
|---|---|---|---|---|
| 1 | `plan` | 1 | `src/main/state/**`, the plan's consumers in `presentation/` (`thisTurn.ts`, `ledger.ts`, the draft parts of `muster.ts` and `queues.ts`), what's needed in components to compile | engine, i18n, map, styles |
| 2 | `actions` | 1 | `src/main/engine/actions/**` (new), refusal codes, their tests | state, presentation (except new refusal words), components |
| 3 | `words` | 1, then 3 | `src/main/i18n/**`, the lint rule, `presentation/outcomeText.ts` and the report text, the Rules page text; in phase 3 the sweep of every remaining string and the text audit | state, engine, map |
| 4 | `theme` | 1 | the scenario schema (`theme`), both `scenario.json` theme blocks, `npm run spec:build`, `presentation/features.ts`, the CSS variables for theme and size tokens in `styles/_base.scss` | state, map |
| 5 | `shell` | 1 | the new layout (top bar, bottom bar, card host), `src/main/map/**` (markers, callouts, hits, zoom), `styles/**` except the tokens, `components/header/**`, the size setting | `state/planning/**` |
| 6 | `orders` | 2 | the place card, target lists, forecast, Invade and Reinforce, Choose units, Orders list, recruit, build and air lists, district rows | engine |
| 7 | `report` | 2 | the turn report, More (Rules, Legend, Layers, Settings), start, setup and hand-off screens at the new sizes | |
| 8 | `e2e` | 2 to 3 | every `e2e/*.spec.ts` rewritten for the new interface, the capture spec, one element ceiling, `verify:linux`; at the end, with the owner's leave, the Linux baselines and the production smoke test | |

## 4. Definition of done for every workstream

- `npm run lint`, `npm run typecheck`, and the unit tests with coverage (`npm run test:unit`: branches 93%, the rest 92%, measured globally) pass. `npm run spec:check` if you touched a schema.
- Every new rule or branch has a unit test. Never loosen a test, threshold or budget; never delete or skip a test to pass. A test that pins old behaviour this design changes is rewritten to pin the new behaviour.
- No English in `engine/`, `state/` or `game/`. No scenario ids in code. No `Math.random`, clocks or locale calls in the engine.
- Playwright specs may break until workstream 8; don't run the e2e suite unless your brief says to.
- Hand back in at most 250 words: what you built, files, test counts and coverage, anything you changed in a contract and why, what is left, and your token use if you know it.
