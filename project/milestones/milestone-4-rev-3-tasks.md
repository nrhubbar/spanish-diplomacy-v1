# Milestone 4 Revision 3: tasks

Revision 3 fixes what the owner found playtesting Revision 2. It is amended into the Milestone 4 commit, so Milestone 4 still ships as one commit on `main` (on top of `1c4b10f`).

**For this revision:** lint 0 errors, typecheck, unit tests with coverage, `spec:check`, build and budget must pass. Workers do not run Playwright; the last worker (`r3-e2e`) rewrites the e2e specs and runs `npm run verify`. No `npm run sim`. **No sub-agents of your own.** Budget for the whole revision: about 3M tokens.

Read `project/milestones/milestone-4-rev-2-tasks.md` and `milestone-4-rev-1-ui-guide.md` for how the screens work now. The owner's list and decisions below win where they differ. Mockups the owner chose from: https://claude.ai/artifact/DaaYFZPEHCubwo5ZSHkhmA (owner only; the decisions table says what was picked).

## The owner's playtest list (2026-12-02, verbatim)

> 1. I should be able to drag and drop units from 1 territory or view, into another territory
> 2. settings button too big on main screen. no button grids
> 3. Remove all seed generation from UX. seeds are useful for unit tests, but lets keep things random. we may need to update our readme.md as well. we do NOT plan on supporting seeds for multiplayer games.
> 4. in terr details, weather should have a modifier (+0) is fine if there is no effect. REmove "Yours" and replace it with the faction name and  period accurate flag. e.g. (French Empire {flag} or Northern Insurgent Command {flag}) we don't need "Held by" prefix.
> 5. On mobile, turn and menu should be on the top top row. below we should have Funds/Manpower/Sides. Rename Sides to "World"
> 6. "Give the order" button too big. This button should just be at the bottom of the scroll.
> 7. All effects should be w.r.t. the die roll, meaning if I hold a territory and it has barricades it should show -2 (we should have a small die icon next to anything that affects the die roll
> 8. Any data that is useful to a human should be displayed in a tabular format. In the invasion page/Enemy Forces section we should see a table of states, then a list of cards of units. These units may need a "more information" button as well so the player can see any effects. If possible, we should also try to squeeze in the max defence the defender could pull in.
> 9. The menu shouldn't use the same right detail pane(or bottom on mobile), it should render its own ""modal"" on top. Not literally a modal, unless that is the best ux. Don't forget our accessibility tenet.
> 10. Castilla y Leon has 2 {Mountain Icon} +2 in its table, why?
> 11. Easier UX to select/deselect all units. When selecting a terr, all units should be deselected, and the units and orders panel should be collapsed.
> 12. I think there is more we can do with a queue view for recruiting and building, other than showing it as a order. I mean, it is an order so we should be able to view it like that, but we also want the queue view.
> 13. Remove "Give the Order" UX after selecting target territory. esp. on desktop where there is little ambiguity if the user clicked on what they meant to.
> 14. When looking at a unit's details, it should be tabular with the same icons we use elsewhere. e.g. I should be able to glean their attack/def/manpower upkeep/Funds Upkeep; as well as the details should show any dieroll effects when attacking vs. when defending
> 15. BUild view: All sub-terrs should be collapsed, and their names tabbed out a bit. it should be obvious that this is a sub-menu under Build.
> 16. There is a LOT of margin between buttons. This isn't as necesarry on desktop, and on mobile we do go overboard in some places. Recruit view gets the spacing between cards right, where as the build view has too much space between cards
> 17. "AND" is a smelly word. Avoid conjunctions in headers or "action" buttons. Obviously they're fine in detailed sections.
> 18. Score should be a collapsable section on the turn report. Battle cards should have outcome icons, and should be collapseable rather than moving to a new view that the user has to click "back" on. Remove the "view next battle" button.
> 19. I even want "--canvas", "--paper", "--paper-deep" etc. css vars to be configurable based on scenario. I want Napoleon to be slightly more blue-ish. Also, all colors should use HSLA rather than HEX.
> 20. Each turn should start slightly zoomed in on the players position. Zoomed out to see the whole map (esp. europe) is overwhelming between each turn.
> 21. Okay, so the expanded unit view we built isn't quite right, it shows a grid of icons. What I want is a column of tiny cards similar to what we display on main. each unit should have a little card that has its short name, icon marker, att-def, and a strength bar at bottom
> 22. Bring back resizing handle for right detail pane
> 23. Revise standing battle rules, rules and their application should be predictable, "Most Attack" is not predictable. Attacker and defender should be the same as who-ever started the battle. RE-inforcing shouldn't change this. Scenarios that start with a contested territory, should designate an attacker and defender for that battle. This will remain static until the territory is unconstested.
> 24. I still don't love the bottom bar on desktop, 4 super wide buttons feels sloppy.
> 25. In many places the margins between buttons and cards to too much.
> 26. Hovering over icons should give a tool tip of what that icon means (we should have an intuitive UX for mobile players as well to define icons.
> 27. I should be able to give ground support orders for multiple units at the same time

## Findings that shape the plan
- **Item 10 (two mountain +2):** not duplicate data. Castilla y León touches two passes (Pajares, Somosierra); `passFacts` (`src/main/presentation/placeCard.ts:149`) draws one identical cell per pass with the name only in `aria-label`. The engine applies at most one pass modifier per battle (`engine/movement/hooks.ts:81-89`), so two cells mislead. Fix: one "Mountain pass" row naming the passes, shown once.
- **Item 2 (big Settings):** Rev 2 reused the class `.action-row` (`styles/_rows.scss:16`) for full-width rows; Start screen (`StartScreen.tsx:149`), `SettingsScreen.tsx:207` and the hand-off screen still use the old flex `.action-row` container, so they turned into a grid. Rename the container class; Start buttons one per row, natural width.
- **Item 22:** `PaneGrip.tsx`, `paneSize.ts`, `panePreference.ts` were deleted in `0de2260`; restore from `0de2260^` (pointer drag + arrow keys + slider ARIA) and fit to `CardHost` docked mode.
- **Item 21:** the old map counter (`map/UnitCounter.tsx`, deleted in `0de2260`) is the model for the small unit card; `_counters.scss` still has its styles.
- **Item 7/14/8:** `battleModifiers` (`engine/d20/modifiers.ts:47`) is the one source of die modifiers; `rollLedger` (`presentation/rollLedger.ts:86`) labels them but is only used in the report. `estimateBattle` (`engine/d20/estimate.ts:51`) already computes modifiers for a forecast. No reinforcement/max-defence query exists.
- **Item 23:** today's rule M27 (`engine/d20/standing.ts:29-113`) recomputes the attacker every turn as the side with the greatest standing attack, ties by seeded roll; nothing is stored. Contested starts: Spain asturias, pais-vasco, aragon, extremadura, islas-baleares, andalucia; 1805 serbia.
- **Item 27:** an air mission order names one aircraft (`engine/types/orders.ts:74`); the UI only sends the first ticked (`state/planning/proposal.ts:322`).
- **Item 3:** seeds show in `SetupScreen.tsx` (input), `i18n/en/app.ts:26-27`, `ResolutionScreen.tsx:42,74`, `i18n/en/summary.ts:19`; the README never mentions seeds. `localHost.ts:57` already falls back to `secureSeed`.
- **Item 19:** `theme.ui` exists in the schema (`scenarios/schema/coreSchema.ts:23-35`, hex regex) with 8 colours, applied in `display.ts` during a game. About 76 hex values in `styles/`, 18 in TS/TSX.
- **Item 4:** factions have `color` but no flag; Spain has 3 sides, 1805 has 25.

## How each item is read (defaults; the Decisions section overrides)
1. **Drag and drop.** Drag a unit card (card's Units list, or the opened stack on the map) or a whole marker onto a place: while held, the place outlines and shows the move and odds; on release the order is given at once (same as item 13) with a `status` line and Undo. Dragging a ticked unit drags every ticked unit. Pan still works by dragging empty map. Keyboard path stays: tick, Move or attack, a row. Desktop pointer and touch both (pointer events; drag starts on a card/marker).
2. **Settings button / no button grids.** Fix the class clash; one button per row everywhere, natural width on Start.
3. **No seeds in the interface.** Remove the setup input, the end-of-game seed line, and their strings; the engine and tests keep seeds; README gains one line: games are random each time and seeds exist for tests only.
4. **Holder line.** "Yours"/"Held by" go; the line shows the side's flag and name. New optional scenario data `faction.flag` (simple vector: stripes/fields/cross/canton with HSLA colours) drawn by one `Flag` component; all 28 sides get one. Weather always shows its die value, "+0" when none.
5. **Phone top bar.** Row 1: turn chip (with flag) and Menu. Row 2: Funds, Manpower, World. Sides is renamed World everywhere.
6. **Give the order** is a normal-size button at the end of the Invade scroll, not a sticky 64px footer.
7. **Die effects.** Every modifier a player can see shows a die chip with its signed value on the attacker's roll (barricades −2, works −2 per level, pass −2, weather, fortifications, general ±1, artillery, tanks, fatigue). One presentation helper over `battleModifiers` used by the facts table, unit details, invade forecast and report.
8. **Invade → Enemy forces.** A table per side (units, attack, defence), a "could join" row and "most they could defend with", then the enemy units as small cards with a More button (unit details). New engine query `reachableDefence(state, territoryId, factionId)`: the sum of the defender's units that could legally move in this turn (pure, tested).
9. **Menu** opens its own layer, not the card host. (Option chosen below.) Real dialog semantics, focus kept inside, Escape/Close return focus to Menu, card state untouched.
10. **One "Passes" cell** (see Findings and Decisions).
11. **Select all.** "Tick all" toggle (`aria-pressed`) on the Units heading, wired to the existing `chooseAllUnitChoices`. Opening a place unticks every unit and closes Units and Orders (change `placeUnitIds` default and Fold defaults).
12. **Queues.** A queue view besides the order rows (option chosen below). Changing the queue is still an order in Orders.
13. **No Give the order after a target.** Tapping a target row or place gives the order at once with a `status` and Undo. Forecast (odds) moves into the target rows and the drag label. Disband and Sack keep their confirm (a loss with no target).
14. **Unit details** as tables with the same icons: attack, defence, men with strength bar, moves, upkeep Funds and Manpower, then die effects in two columns, Attacking and Defending.
15. **Build districts** start closed, indented under Build with a left rule.
16/25. **Spacing pass.** One spacing scale: 4px between cards and rows on phones, the Recruit spacing everywhere; desktop (`pointer: fine`) halves gaps. Tap targets stay 56/64px on touch (U-2); on desktop 40/48px. Remove the extra `.buy-heading` margin and nested fold padding.
17. **No "and" in headers or buttons:** "Ordered and in training" → "In training"; "Moves and attacks" → "Moves"; "Aircraft and generals" → "Command"; "Text and buttons" → "Size"; "Sources and credits" → "Credits"; "Unit, men and morale" → "Unit"; plus a unit test that scans heading/button catalog keys for " and ".
18. **Turn report.** Score is a collapsed section; each battle is a collapsible row with an outcome icon (taken, held, thrown back, still fighting) and the battle card inside. "Next battle" and the back step go.
19. **Themes.** `theme.ui` grows to every colour variable (`--canvas`, `--paper`, `--paper-deep`, `--ink`, `--ink-soft`, `--rule`, `--accent`, `--accent-dark`, `--focus`, golds, route, success, disband, wood…), values are `hsla(...)` strings (schema regex changes, `spec:build`). All hex in SCSS/TS becomes HSLA; a lint/unit check fails on new hex. 1805 gets the bluish palette on the canvas.
20. **Start zoom.** Each turn the camera fits the box of the player's territories (plus a margin, at most the scenario focus), via a new `cameraFor(rect)` in `map/camera.ts`.
21. **Unit cards on the map.** The opened stack becomes small cards (short name, NATO marker, attack-defence, strength bar, faction stripe, glow when ticked), layout chosen below. Same component used in the card's Units list.
22. **Pane resize handle** restored (docked mode only), width remembered in display settings.
23. **Standing battles: fixed roles.** See Decisions for the edge cases. Base rule: whoever's move made the place contested is the attacker, the side it attacked is the defender, stored in `GameState.standingRoles?: Record<TerritoryId, {attacker, defender}>` (optional field, no record version bump). Scenario `contested` entries gain a required `attackerFactionId` (Spain: asturias republic, pais-vasco north, aragon republic, extremadura north, islas-baleares republic, andalucia south; 1805: serbia serbia — owner to correct). Reinforcing never changes roles. Roles clear when the place stops being contested. Update `estimateAttack`, AI `hopeless()` (`ai/orders/withdraw.ts:64`), battle text, rules page, `project/specs/scenario-package.md` M27.
24. **Desktop bottom bar** replaced (option chosen below).
26. **Icon meanings.** One `IconTip` component: on desktop a tooltip on hover (after a short delay) and on focus, `role="tooltip"` + `aria-describedby`; on touch, the phone option chosen below. Every icon gets its meaning from one catalog.
27. **Ground support for several aircraft.** A mission applies to every ticked aircraft that can fly it, one order each, capped by the scenario's `supportMax`; AI already plans sets (`planSupport`).

## Workstreams
| Worker | Owns |
|---|---|
| `r3-rules` | Engine, data, AI: fixed standing roles (#23) with schema + scenario data + AI + spec doc; `reachableDefence` (#8); one die-modifier breakdown helper (#7, #14); multi-aircraft missions (#27); seed removal from game/client plumbing (#3) |
| `r3-shell` | Top bar rows + World (#5), Menu layer (#9), desktop bar (#24), pane handle (#22), turn-start zoom (#20), themes in HSLA + schema (#19), Start/Settings buttons (#2), seed UI + README (#3), `IconTip` (#26), spacing tokens (#16, #25) |
| `r3-card` | Holder with flag + Flag component and data (#4), facts table with die chips and single pass row (#7, #10), Tick all and collapse on open (#11), unit details (#14), Invade enemy table and Give at the end (#6, #8), commit on target (#13), no-"and" labels (#17) |
| `r3-map` | Unit cards on the map and in the card (#21), drag and drop (#1) |
| `r3-buy` | Queue view (#12), Build districts (#15), spacing in Recruit and Build (#16) |
| `r3-report` | Score fold, battle folds with outcome icons, no Next battle (#18) |
| `r3-e2e` (last) | Rewrite the Playwright specs and `e2e/capture.spec.ts` for the rev-2 and rev-3 screens; `npm run verify` green |

Order: `r3-rules` and `r3-shell` first (shared helpers: die-chip helper, IconTip, spacing tokens, Flag); the rest start from the merged `m4r3` once those land, or in parallel when they don't touch shared files.

## Verification
- Per workstream: `npm run lint` (0 errors), `npm run typecheck`, `npx vitest run` on touched tests, then full `npm run test:unit -- --coverage.reportOnFailure --testTimeout=60000`.
- New tests: standing roles (start, reinforce, attacker can't attack, third side, clear on uncontested, scenario designation), `reachableDefence`, multi-aircraft support, pass row once, Tick all, collapse on open, commit-on-target with Undo, drag-drop drop handler (pure reducer + one component test), Menu dialog focus, IconTip, HSLA schema and no-hex check, theme application, turn-start camera box, catalog no-" and " check.
- `npm run spec:check` after schema changes; `npm run build` and the bundle budget.
- Final: `npm run verify` including Playwright on `m4r3`; `regen-screenshots` captures for the owner's playtest.

## Decisions (owner answers, 2026-12-02)
| Item | Choice | What it means for the build |
|---|---|---|
| 24 Desktop bar | **A. Command dock** | Map / Orders / Report as a small floating group bottom-left of the map; End turn floats bottom-right of the map, left of the pane. Phone keeps its bottom bar. |
| 9 Menu | **A. Full sheet dialog** | Native `<dialog>` (modal): full screen on phones, centred 480px panel on desktop; focus trapped, Escape/Close return focus to Menu; card state untouched. |
| 4/7/10 Facts | **B. Two-column grid with die chips** | Keep rev-2's icon grid; every cell that affects the roll carries a die chip (weather always, "+0" when none). One "Passes" cell for all passes; its tooltip/tap note names them and says only one counts. The reason for a modifier lives in the icon note (item 26). Tables are still used for enemy forces, unit details and the report (item 8, 14). |
| 12 Queues | **A and B** | Recruit and Build sections lead with their queue (progress bar, turns left, Remove); plus a side-wide Production view opened from the Funds chip (and linked from Orders), grouped by place, rows open the place. New presentation helper `sideQueues(state, factionId)` (port of `src/sim/inventory.ts:127` `stocksOf` logic). |
| 21 Unit cards | **A. One column beside the place** | Cards stacked in a column offset from the place with a leader line (reuse the rev-1 sea-offset placement in `map/placement`). |
| 26 Icon help | **A. Tap for a note** | Every meaning-bearing icon is a button (44px hit area) that toggles a small note, one open at a time; desktop also on hover/focus as a tooltip. |
| 23 Standing | **Hold or withdraw only** | Attacker attacks each turn; defender defends (no works) or Withdraws; no battle in a turn when the attacker has nothing able to attack; roles last until the place is uncontested or one side has no units there. Not asked, coordinator's default: a third side entering fights its assault as now; if it stays, it becomes a second attacker against the same defender (each attacker rolls its own battle, in faction-id order). |
| 4 Flags 1936 | **Distinct emblems** | Republic: red-yellow-purple tricolour. North: red-yellow-red with a red Cross of Burgundy on the yellow. South: plain red-yellow-red. 1805: each side's period flag simplified to fields, stripes, crosses and a canton (e.g. French tricolour, Union flag 1801, Ottoman red with crescent). Flag data lives in the scenario (`faction.flag`), schema-checked. |

Base branch: `m4r3` (from `0de2260`). Each worker in `../spanish-diplomacy-v1-m4r3-<name>` on `m4r3-<name>`. Strings go in the catalogs; the English-literal lint rule is an error.
