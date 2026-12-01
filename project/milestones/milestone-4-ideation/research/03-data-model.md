# 03 - Data model: where the interface is complicated because the model is

Read-only research on `main` (`61bb780`), 2026-11-30. Paths are under `src/main/` unless they start elsewhere; a bare file name is in `state/planning/`, except `session.ts` and `gameSlice.ts`, which are in `state/`. Nothing was run: every claim comes from reading the code. "(inferred)" marks a conclusion I did not verify by running.

**Short answer.** The engine and the wire format are already uniform: one flat list of eight typed orders per faction. The complication is in the client. The player's plan is split into seven collections, mixed into one object with the selection, edited through 20 actions with three different commit styles, and described by five unrelated "what can I do here" functions. Most of the playtest symptoms trace to that, and most of the fixes need no change to the engine or the command schema.

## 1. The model today

### The plan and the cursor share one object

`Draft` (`state/session.ts:39-64`) holds both what the player has ordered and where the player is.

| Part | Field | Holds | Identified by | Saved to host |
|---|---|---|---|---|
| Plan | `orders` | Move, Withdraw | unit | yes |
| Plan | `replenishments` | Replenish | unit | yes |
| Plan | `disbands` | Disband | unit | yes |
| Plan | `airOrders` | air missions and Sack orders | unit | yes |
| Plan | `recruits` | Recruit | territory, type, position | yes |
| Plan | `builds` | Build | index in the list | yes |
| Plan | `orderedToStay` | units told Entrench, Rest, Attack or Hold | unit | **no** |
| Cursor | `selectedTerritoryId`, `selectedUnitIds` | a territory and some of its ground units | | no |
| Cursor | `selectedAircraftId` | one aircraft, selected on its own | | no |
| Cursor | `focusedSubTerritoryId` | a sub-territory inside the selected territory | | no |
| Cursor | `stage` | choosing a destination (Move, Withdraw) or a mission's target, then a raid's sub-territory | | no |
| Cursor | `feedback` | one message, replaced by the next action | | no |

Because the two are one object, every selection change rebuilds the plan by hand, and three helpers exist only so that nothing is dropped: `withDraft`, `keepBasket`, `keepAirOrders` (`state/planning/selection.ts:71-79`, `recruitment.ts:193-200`, `air.ts:32-34`).

More cursor state lives outside `Draft`:

- `PaneState` (`state/paneSlice.ts:14-41`): a stack of nine view kinds (This turn, Territory with four tabs, Invade, Reinforce, Build, Recruit, Recruitment, Building, Last turn) and the Invade and Reinforce panes' ticks and move modes. The pane's territory and `selectedTerritoryId` are two values kept in step by dispatching two actions per click (`screens/shell/mapHandlers.ts:25-32`).
- Component state: the order menu's confirm step, two disband confirms, the End Turn confirm, the quick-action menu, the open tab and site card, the opened destination row.

### Order kinds

The engine has 8 submitted kinds (`engine/types/orders.ts:94`). The interface shows 12: it adds Entrench, Rest, Attack and Hold, which are derived and never submitted (`engine/types/rules.ts:31`, `presentation/orderMenu.ts:13`).

| Order | Stored in | Given by | Commit | Cancelled by |
|---|---|---|---|---|
| Move | `orders` | select units, Move, tap destination | at once, on the tap | `removePlannedOrder(unit)` |
| Move (again) | `orders` | long-press territory, Invade or Reinforce, tick units and modes | on the Order button | untick and Order again |
| Withdraw | `orders` | select, Withdraw, tap (skipped when one way out) | at once | `removePlannedOrder` |
| Replenish | `replenishments` | select, Replenish | at once, partly (units skipped with reasons) | `removePlannedOrder` |
| Disband | `disbands` | select, Disband, confirm; or per unit, confirm | after a confirm | `removePlannedOrder` |
| Recruit | `recruits` | territory, Recruit tab, stepper | at once | stepper to 0, or `cancelRecruitOrder(territory, position)` |
| Build | `builds` | territory, Buildings tab, open site, Queue | at once | `cancelBuildOrder(index)`, which also drops later builds that no longer fit |
| Air mission | `airOrders` | tap aircraft counter, mission, tap territory (then sub-territory for a raid); or tick in Invade | at once | `planAirMission` with no mission |
| Sack | `airOrders` | toggle on the general's row | at once | toggle again |
| Entrench, Rest, Attack, Hold | `orderedToStay` | select, button | at once, client only | `removePlannedOrder` |

So: 7 collections, 20 planning actions (`state/gameSlice.ts:59-91`), 5 cancel routes (`presentation/thisTurn.ts:30-35`, `screens/shell/cancel.ts`), 3 commit styles and 3 confirm dialogs.

### Submission

- Local: after every action the middleware compares `submittedDraftOrders` before and after and sends `save-orders` with the whole list and a rising revision; End Turn sends `end-turn` with the whole list (`state/commands.ts:45-54`).
- Service: checks seat, turn and revision, then `validateSubmission`, which judges each order alone against the start-of-turn board and allows one order per unit (`game/service.ts:157-167`, `engine/validation.ts:33-58`). One refusal refuses the whole save and comes back as `feedback`.
- Reload: `draftFrom` splits the saved list back into six fields (`state/planning/submitted.ts:16-27`). `orderedToStay` is not in the list, so it is lost.

The wire format is already the uniform list. The client splits it on the way in and joins it on the way out.

### What the interface works out itself

After Rev 6 no component calls a rule, but the state and presentation layers compose engine checks into rules of their own:

- **Which actions are offered.** Five separate answers, none a list from the engine: ground units (`state/planning/selection.ts:25-35`, with a hard-coded blocked list at `presentation/orderMenu.ts:91-96`), a territory (`presentation/quickActions.ts:42-66`), an aircraft (`presentation/airPane.ts:35`, `state/planning/air.ts:178-196`), a sub-territory (`presentation/siteCard.ts:103`), recruiting (`presentation/recruitTab.ts:34`). The engine offers only a validator per order kind and `legalDestinations`.
- **Whether the plan as a whole is legal.** Recruit slots (`recruitment.ts:66-68`), a build fitting after the basket (`builds.ts:24-45`), the build-cancel cascade (`builds.ts:48-63`), one order per unit across four collections (`unitOrdersWithout`, `stayWithout`, `air.ts:37-40`), Ground Support cancelled with its attack (`orders.ts:187-209`). The host checks none of these; the reveal degrades instead (refunds, armies held back).
- **Defaults.** The contested Attack or Hold default is derived in the state layer (`selection.ts:41-48`), not the engine.

The view-model layer is 47 modules plus 9 text modules (about 5,500 lines). The plan reaches them in four ad hoc shapes (`PlannedSoFar`, `MusterDraft`, `LedgerOrders`, loose arrays), and the separate plan fields are read 96 times in 25 files outside the engine (grep count).

## 2. Symptoms traced to the model

| # | UX problem | Model cause | Evidence | Sure? |
|---|---|---|---|---|
| 1 | Tapping a destination commits at once; no undo | `stage` holds only the order kind. There is no proposed order, so the first legal tap writes the plan. A group move is N per-unit orders with no shared identity, so undo is N cancels | `state/planning/orders.ts:91-120`, `:163-173`; `selection.ts:137-146` | High |
| 2 | Could not tell whether a move was set | The success path of a tapped move sets no feedback. Every other order has a code (`stay-planned`, `muster-ordered`, `build-queued`, `disband-planned`); Move has none. The selection is then emptied | `orders.ts:117-119`, `:148-150`; `presentation/feedback.ts:15-52` | High |
| 3 | Odds count only the selected group | The code does add moves already planned to the same target, now and at Rev 5. But an attack is not a thing in the model: it is whatever moves share a `to`. The estimate is computed in three places from three inputs, is shown on the map only while a destination is being chosen, and does not say which units it counted. The first group ordered is always previewed alone | `presentation/odds.ts:34-56`, `:62-75`; `presentation/muster.ts:502`; `screens/PlannedOrderOdds.tsx:14`; `playtest-abcd/south/turn-06.md:6` | Medium (inferred: the tester may have read a combined figure as one group's) |
| 4 | Contested units attack by default and wear out | Attack is the absence of an order. A healthy unit in contested ground has no legal way to stay without attacking: the choices are Attack or Withdraw. The "told to stay" marker is client only | `engine/types/orders.ts:5-8`; `engine/partition/orders.ts:8-13`; `selection.ts:29`, `:46`; `session.ts:54-58` | High |
| 5 | End Turn lists "N armies have no order" every turn | Same cause: defaults are not orders, so the client keeps `orderedToStay` to tell "chose to stay" from "forgot". It is not saved, so a reload asks again | `state/planning/endTurn.ts:11-23`; `submitted.ts:11-27` | High |
| 6 | Counters sit over territories and block taps | The selection is a territory plus a hand-picked list of its units, so each unit needs its own tap target, and a counter tap means something different from a territory tap (toggle a unit; select a territory). There is no stack to tap | `selection.ts:153-159`; `map/counterItems.ts:27-41`; `map/view.ts:25-32` | Medium (testers were scripted; finger hit areas not measured) |
| 7 | One build at a time per sub-territory; wait not shown | A queue is per sub-territory and serial, and an item stores only its progress. No start or finish turn is stored or derived: a waiting item says "then N turns", its own length | `engine/types/state.ts:73-81`; `presentation/queues.ts:76-80` | High on the model; medium that this explains the Republic's stalled Farms |
| 8 | Rivals' victory progress only on the results screen | Not a model problem. `victoryProgress` is a pure function of public state, but the planning selector keeps one faction's row; all rows are read only from the turn report | `engine/victory.ts:19-34`; `state/selectors.ts:61-63`; `screens/ResultPanels.tsx:166-171` | High |
| 9 | Air missions never used | An aircraft is its own kind of selection with its own pane, stage and collection. Selecting a territory leaves aircraft out, and the order menu never offers a mission. The only way in is to tap the aircraft's counter | `selection.ts:101-107`; `air.ts:57-90`; `session.ts:35-36`, `:50-51` | Medium (weather and unclear value also played a part) |
| 10 | Generals' abilities never used | Sack is the only general order. It is a text toggle on a unit row, stored with the air missions, and listed under "Air missions" in This turn | `screens/pane/AirPane.tsx:198-216`; `session.ts:40-41`; `presentation/thisTurn.ts:123-126` | High on the facts; medium on the cause |
| 11 | Trucks never used | A move order has no mode: Motor is implied by its legs and by a truck being in the group. Tapping a destination takes the one route the game offers; modes can be chosen only in the Invade and Reinforce panes | `presentation/movement.ts:22-34`; `presentation/muster.ts:60-86` | Low (inferred) |
| 12 | Found while reading: closing a site card in the Buildings tab drops every planned air mission and Sack order | `unfocus` rebuilds the draft by listing fields and leaves out `airOrders` and `orderedToStay`. This is the plan-and-cursor mix failing | `state/planning/focus.ts:19-32`; `screens/pane/BuildingsTab.tsx:34-38`; `gameSlice.ts:158-159` | Medium (read, not run) |

## 3. Proposals, ranked

| # | Change | Interfaces that collapse into one | Cost and risk | Multiplayer |
|---|---|---|---|---|
| 1 | **Split the plan from the cursor. The plan is one list of keyed entries** (the engine's `Order` plus a stable key such as `unit:<id>` or `build:<site>:<n>`), with one `setOrder`, one `clearOrder` and a history for undo | Five cancel routes become one. One "this thing has an order" badge. `PlannedSoFar`, `MusterDraft` and `LedgerOrders` become one type. Row 12 cannot happen | `state/planning` (about 1,250 lines) and the 25 files that read plan fields; about 44 test files build drafts by shape (grep). No engine or schema change | Helps: the plan is exactly what `save-orders` sends, and a reload restores it exactly |
| 2 | **A proposal before the plan.** The cursor holds the order being built (subject, action, target). A review card shows what it will do; Confirm writes it. Undo steps the plan back | The tapped move, the Invade and Reinforce ticks, the raid's two taps and both disband confirms become one flow: pick, choose, review, confirm | Needs 1. A proposal is not saved, so it is lost when the timer runs out: say so in the rules | Neutral |
| 3 | **One engine query: `actionsFor(subject, plan)`** returns every action with either "available" or a coded refusal, and `targetsFor(action)` returns the places. Each rule module contributes, as it already does for `validateOrder` | Selection bar, quick-action menu, mission buttons, build options, recruit rows and the Sack toggle become one action sheet with one greyed-out style | New pure engine surface; needs a test that every offered action validates. Reach is costly, so targets must be asked for separately. The plan-level checks listed in section 1 move here | Helps: the computer player and the host can use the same query, and plan-level rules stop living only in the browser |
| 4 | **Targets as a view: `operationsOf(plan)`** gives, per place, every unit and aircraft sent there and one estimate that names what it counts | Destination chips, the This turn odds and the Invade and Reinforce panes become one target sheet. Fixes row 3 | Mostly presentation. `muster.ts` and `musterFit.ts` (about 830 lines) keep their train-fitting logic and lose their own shell. The engine estimate gains a list of the units counted | Neutral |
| 5 | **Show defaults; save choices; add Hold in contested ground.** One engine `defaultOrder(unit)`. The plan lists a row for every unit, marked "default" until the player changes or accepts it. A new submitted stance order carries the choice | The End Turn warning becomes the plan list. Contested units stop attacking silently (rows 4, 5) | Adds an order kind: `Order` union, `commandSchema` (its compile-time coverage check forces it), a validator, an AI path and test. Hold for healthy units is a rule and balance change. If no order still means today's default, the golden test should not move (inferred) | Helps: the host can tell "chose" from "timed out" |
| 6 | **Forces, derived.** A force is the units of one side in one place that share an order. The engine already groups moves this way at the reveal (`engine/movement/transit.ts:32-47`, `engine/movement/routes.ts:124`) | One counter per force, so a large tap target. A group move is one row and one undo. Units are picked in the sheet, never on the map (row 6) | Presentation and map only | Neutral |
| 7 | **One `Subject` type for the interface** (place, force, unit) and one current subject, replacing `selectedTerritoryId`, `selectedAircraftId`, `focusedSubTerritoryId` and the pane's own territory | The territory view, the aircraft pane and the sub-territory focus become one card. Sites are rows in a territory's card, asked for only when more than one fits | Needs 1 | Neutral |
| 8 | **Explanations on plan entries.** Each entry carries its warnings as codes ("waits 3 turns behind Mines", "trains full", "will be demoralized"). Add a derived finish turn for queue items, and all factions' standings to the planning view | The single feedback slot, the shortage warning and queue status text become one "why" line per row (rows 2, 7, 8) | Small. Refusals are already codes since Rev 6 | Neutral |

Notes on the ideas I was asked to weigh:

- **A uniform order list: yes, and it is cheap**, because the engine and the wire already have it. Do it first; 2, 4, 7 and 8 depend on it.
- **Defaults as explicit stored orders for every unit: no.** A timeout, or a unit that arrives mid-plan, would leave holes, so "no order" must keep a meaning anyway, and the computer player and the golden games would churn. Derive the default in one engine function, show it, and store only what the player chose.
- **A stored force or stack in the engine: no.** Units keep their own men, morale and fatigue, and a force changes every turn. Derive it from the board and the plan.
- **One place type over territory and sub-territory in the engine: no.** The rules really have two levels: control and moves are by territory; holders, builds and raids are by sub-territory; recruiting names a territory and uses its capital. Hide the second level in the interface (proposal 7), not in the state.
- **Notifications as data: mostly done** in Rev 6. What is left is where they attach: to the row they are about, not to one slot that the next tap clears.

## 4. What not to change

- **The engine's per-unit `Order` union, whole-list saves and revisions.** They are tested, parsed at the boundary and already uniform. Only proposal 5 touches them, by adding a kind.
- **Engine purity and the seeded rolls.** Proposals 3 to 6 add pure queries; none adds state or randomness.
- **Territory and sub-territory as separate state**, for the reason above.
- **Per-unit strength, morale and fatigue.** Forces are a view.
- **The layer fences and codes-not-words.** New queries return codes; `presentation` words them.
- **The train, truck and landing fitting in `musterFit.ts` and `judgePlannedMoves`.** It is the hard part of group moves and it is right. Change what calls it, not what it does.
- **Hidden orders with public readiness** (`game/projection.ts:33`).

## 5. Open questions for the owner

1. **How should an order be committed?**
   - a. A review card with Confirm for any order that needs a target, and Undo for everything (recommended).
   - b. Commit at once everywhere, with an Undo bar.
   - c. Keep today's mix.
2. **What should units in contested ground do when the player says nothing?**
   - a. Attack, as now, but shown as a default row the player can change to a new Hold order (recommended).
   - b. Attack, as now, with a warning only; no rule change.
   - c. Hold by default, and Attack becomes a choice (a larger balance change).
3. **When should the order list on the wire change (the stance order)?**
   - a. In Milestone 4, while no game is stored anywhere (recommended; inferred: the local host keeps its record in memory, `game/localHost.ts:34`).
   - b. In Milestone 6, with the online host.
   - c. Never: keep the eight kinds and keep "told to stay" on the device.
4. **What is tapped on the phone's map?**
   - a. Territories and one counter per force; units are picked in the sheet (recommended).
   - b. Territories and every unit's counter in the selected territory, as now.
   - c. Territories only; forces show as badges on the label.
5. **How are sub-territories reached on a phone?**
   - a. As rows in the territory's card; Build and Raid ask for one only when more than one fits (recommended).
   - b. By zooming in and tapping, as now.
6. **Where does the action menu come from?**
   - a. One engine query with coded reasons, shared with the computer player's tests (recommended).
   - b. One presentation function over today's validators.
   - c. Each pane keeps its own.

## Not determined

- Whether the "per group only" odds was a display fault or a misreading (row 3): the code combines groups, and I did not run the game.
- Whether counters block a finger as they blocked the scripted testers (row 6).
- Whether row 12 reproduces: it follows from the code, and has no test that I found.
- The size of the computer player's change for a stance order.
