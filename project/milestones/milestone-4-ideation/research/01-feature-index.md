# 01. Feature and interaction-pattern index

Read-only research for Milestone 4 (phone first). Source: the code on `main` (worktree `spanish-diplomacy-v1-m4-ideation`), seven phone captures (`mobile-chromium-03`, `04a`, `17c`, `20b`, `21a`, `24a`, `25a`) and the three Rev 5 playtest debriefs.

**Headline.** 43 player-facing features are served by 43 interaction patterns. That is one pattern per feature, not the 20-for-16 the owner guessed, but the substance of the claim holds where it matters: the 11 kinds of order are given through 20 different patterns, 10 patterns exist for one feature only, and the same job (pick a target, confirm, undo, list orders) is done three to ten different ways.

Conventions used below:

- Tap counts start at the planning screen with nothing selected. Scrolling and raising the phone sheet are not counted.
- Sizes are CSS pixels and assume a 16 px root font (inferred, not measured).
- "Depends on" codes: **H** hover, **K** keyboard, **D** drag, **LP** long-press or right-click, **S** target under 44 px, **T** tooltip (native `title` or a hover tip).
- File paths are under `src/main/` unless they start with `e2e/`.

## 1. Feature index

| # | Feature | Where it lives | How the player starts it (taps) | Patterns | Depends on | Key files |
|---|---|---|---|---|---|---|
| F01 | Select units | Map; Territory info, Units tab | Tap a territory: all its units without an order are selected (1). Tap a unit row or counter to toggle (1 each). "Select all", "Clear". | M1 M2 C3 S8 | S (counters 48×24 on a phone, 32×24 on desktop; Clear 28 px high) | `state/planning/selection.ts:137-190`, `screens/ArmyPicker.tsx`, `map/CounterLayer.tsx:22-35` |
| F02 | Move | Selection bar under the pane, or the Order button's menu; then the map | Tap territory, Move, tap a highlighted territory = 3. The third tap commits. | M1 C1 C2 C16 C17 S7 C26 | H (route breakdown card) | `state/planning/orders.ts:78-126`, `screens/shell/SelectionBar.tsx`, `screens/shell/DestinationPanel.tsx` |
| F03 | Attack | (a) Move onto enemy ground; (b) Invade pane; (c) "Attack" button in contested ground, which is also the default | (a) 3. (b) 4 or more, see F05. (c) tap territory, Attack = 2, or 0 if left alone. | as F02 and F05 | LP for (b) | `state/planning/orders.ts:52-58`, `presentation/orderMenu.ts:58-82` |
| F04 | Reinforce | (a) Move onto own ground; (b) Reinforce pane | (a) 3. (b) 4 or more. | as F02 and F05 | LP for (b) | same as F03 |
| F05 | Muster view (Invade and Reinforce panes) | Pane view; opens tall on a phone | Long-press (500 ms) or right-click the target, Invade or Reinforce, "Select all" or tick units, "Invade with N units" = 4 or more. | M3 S1 C4 C5 C9 C11 C26 | LP; S (18 px tick box in a 24 px row; 26 px mode chips); T (why a unit is blocked) | `screens/actions/MusterView.tsx`, `MusterCards.tsx`, `MusterBoxes.tsx`, `state/paneSlice.ts` |
| F06 | Entrench, Rest | Selection bar | Tap territory, Entrench = 2. It is also the default (0). | M1 C1 C2 C26 | none | `state/planning/orders.ts:68-76` |
| F07 | Withdraw | Selection bar, contested ground only | Tap territory, Withdraw, then a destination only if there are several ways out = 2 or 3. | M1 C1 C16 S7 | T (where it leads is in the button's `title`) | `state/planning/orders.ts:60-66`, `presentation/orderMenu.ts:71-82` |
| F08 | Disband | Selection bar, last button; aircraft: among the missions | Tap territory, untick the units to keep, Disband, Disband = 3 or more. Undo: "Keep" on the unit row. | M1 C1 C13 C15 | S (Disband and Keep 32 px) | `screens/shell/OrderMenu.tsx:41-50`, `screens/pane/DisbandConfirm.tsx`, `DisbandControls.tsx` |
| F09 | Replenish | Selection bar, first button when allowed | Tap territory, Replenish = 2. | M1 C1 C26 | T (men and cost are in the `title`) | `state/planning/selection.ts:17-27`, `presentation/replenish.ts` |
| F10 | Recruit | Territory info, Recruit tab | Tap territory, Recruit tab, "+" = 3. Also long-press, Recruit, "+"; or Recruitment (top bar), territory name, "+". | M1 S3 C6 C7 M3 S1 C18 C9 C21 | S (stepper 34 px; tab 34 px); H (unit details on hovering its name) | `screens/pane/RecruitTab.tsx`, `screens/queues/OrderLedger.tsx`, `presentation/recruitment.ts` |
| F11 | Build | Territory info, Buildings tab, a sub-territory card | Tap territory, Buildings, a card, Queue = 4. Also long-press, Build; or zoom in and tap the sub-territory. | M1 S3 C8 C7 M3 M4 | S (Queue 34 px) | `screens/pane/BuildingsTab.tsx`, `pane/build/SiteCard.tsx`, `pane/build/BuildOptions.tsx` |
| F12 | Air missions | Air pane, which replaces Territory info | Tap the aircraft's counter, a mission, tap the target = 3 (4 for a raid, which also needs a sub-territory). On a phone at 100% aircraft are grouped: tap the group, the "Aircraft here" row, mission, target = 4. Undo: "Stand down". | M2 C18 C5 M1 C16 S7 M4 C9 C15 C13 | S (mission buttons 32 px; list links 28 px); T (why a mission is greyed) | `screens/pane/AirPane.tsx`, `screens/shell/TargetPanel.tsx`, `state/planning/air.ts` |
| F13 | Generals (trait, Sack) | Unit row in the Units tab; counter on the map | Tap territory, "Sack" on his row = 2. It flips to "Keep him". | C15 M9 C20 | H and T (trait in a `title`; effect tip on counter hover or focus); S (28 px) | `screens/pane/AirPane.tsx:198-217`, `screens/ArmyPicker.tsx:44-74`, `map/UnitCounter.tsx:67-72` |
| F14 | Destination odds | Map plaques; Destinations list; Invade pane box; chips in This turn | Shown by itself once Move is pressed. The "i" says why they are approximate (1). | C17 C11 | S ("i" 28 px); H (full breakdown); on a phone the list cannot be opened (see section 5) | `map/DestinationOddsLayer.tsx`, `screens/DestinationChoices.tsx`, `screens/PlannedOrderOdds.tsx` |
| F15 | Route and travel mode | Destination rows (route chosen for the player); mode chips in the Muster view | Move offers no choice. March, trucks, rail or sea can be chosen only in the Muster view: long-press, Invade or Reinforce, tick, tap a chip. | C17 C5 | LP; S (26 px chips); H (route card); T (why a mode is refused) | `screens/movement/destinationRoutes.ts`, `RouteCard.tsx`, `screens/actions/MusterCards.tsx:62-77` |
| F16 | "Why can't I go there" | Over the map | While choosing: hover a territory (desktop) or tap it (phone). | M7 M8 | H on desktop | `screens/actions/useMapActions.tsx`, `ReachCard.tsx` |
| F17 | Weather | Chips in the territory heading, destination rows, odds plaques, air pane, turn report | Passive. | C20 | T (weather name on icon-only chips) | `components/weather/*`, `screens/movement/RouteCard.tsx:57-71` |
| F18 | Turn timer | Setup; header chip | Setup: a radio. In play: pause (1), then Resume on the cover (1). | C23 C14 | S (pause 27 px) | `components/timer/TimerChoice.tsx`, `components/header/TimerChip.tsx` |
| F19 | Hand-off | Its own page | Continue = 1. | C22 | none | `screens/HandoffScreen.tsx` |
| F20 | Briefing | Pane, replacing its content | The map's "i" = 1. Opens by itself on turn 1. | C12 S8 | none | `screens/BriefingView.tsx`, `map/usePaneView.ts`, `map/MapControls.tsx` |
| F21 | Victory progress | Inside the Briefing (own side only); a panel in the turn report | "i" = 1, then scroll. | C12 | none | `screens/BriefingView.tsx:29-36`, `screens/ResultPanels.tsx:166` |
| F22 | Resource ledger | Header chip that drops a panel | Tap the chip = 1. The Upkeep row folds. | C10 C9 | S (chip 32 px) | `components/header/ResourceChips.tsx`, `Ledger.tsx` |
| F23 | Casualties | Header chip that drops a panel | 1. | C10 | S (26 px) | `components/header/CasualtyChip.tsx` |
| F24 | Readiness of each side | Header chips | Passive. | C20 | T (full name behind the abbreviation) | `components/header/ReadinessChips.tsx` |
| F25 | This turn (orders so far) | The pane's root view | 0. "By type" or "By region"; Cancel on each row. | S1 C5 C7 | S (Cancel 28 px) | `screens/shell/views/ThisTurnView.tsx`, `screens/shell/cancel.ts` |
| F26 | Last-turn report | Pane view | Top-bar clock icon = 1. | S2 S1 C9 | S (34 px; icon only at 640 px and below) | `screens/shell/views/LastTurnView.tsx`, `components/header/TurnNav.tsx` |
| F27 | Battle cards | Inside the reports | Tap a card to open it (1). On the results map, tap a battle medallion and its card opens and scrolls into view. | C9 M1 M9 | S (medallion 24 px); H (tooltip) | `screens/report/BattleCard.tsx`, `map/BattleIconLayer.tsx` |
| F28 | Recruitment overview | Pane view | Top-bar flag icon = 1. | S2 C18 C7 | S | `screens/queues/GlobalRecruitment.tsx` |
| F29 | Building overview | Pane view | Top-bar chimney icon = 1. | S2 C18 C7 | S | `screens/queues/GlobalBuilding.tsx` |
| F30 | Territory info | Pane view with four tabs | Tap a territory = 1. | M1 S1 S3 S8 C18 | S (tabs 34 px) | `screens/shell/views/TerritoryView.tsx`, `screens/pane/TerritoryTabs.tsx` |
| F31 | Production | Territory info, Production tab | 2. | S3 | none | `screens/pane/ProductionTab.tsx` |
| F32 | Sub-territory focus | Map zoomed to 145% or more; Buildings tab | Zoom in, tap the territory, tap the sub-territory; or a link in the Units tab's sub-territory list. | M4 C18 C8 | precise taps on small areas | `state/planning/focus.ts`, `map/layers/SubTerritoryLayer.tsx`, `screens/pane/SubTerritoryList.tsx` |
| F33 | Map layers | Phone: a "Layers" button. Desktop: a bottom toolbar with "More". | 1, then a preset (1) or a switch (1). | C9 C5 C19 | S (11.5 px switch labels); T (preset notes) | `map/layers/LayersToolbar.tsx`, `presentation/mapLayers.ts` |
| F34 | Legend | Map control | 1. | C9 | none | `map/MapLegend.tsx` |
| F35 | Zoom and pan | Map | Drag, pinch, wheel, "+" and "−", tap "100%" to reset; keys. | M5 M6 C25 | D; K | `map/useMapCamera.ts`, `map/gesture.ts`, `map/keyboard.ts` |
| F36 | Quick action menu | Over the map | Long-press 500 ms (a wheel) or right-click (a dropdown) = 1, then 1. | M3 | LP; T (a greyed action's reason, which the wheel does not show) | `screens/actions/QuickActionMenu.tsx`, `map/useTerritoryPress.ts`, `presentation/quickActions.ts` |
| F37 | End turn | Header (desktop); the sheet's bar (phone) | 1. If armies have no order: a dialog, then "End anyway" (2). | C14 | none | `components/header/EndTurnButton.tsx` |
| F38 | Game menu, Exit | Header hamburger | Menu, Exit Game, Leave = 3. | C2 C13 | none | `components/header/GameMenu.tsx` |
| F39 | Settings and sound | Its own page | Menu, Settings = 2; then sliders and Mute. | C2 C22 C23 | D (sliders) | `screens/SettingsScreen.tsx`, `components/SoundControls.tsx` |
| F40 | Setup | Its own page | Create Game; selects, radios, a seed field; Start Campaign. | C22 C23 | native pickers; typing | `screens/SetupScreen.tsx` |
| F41 | Turn results screen | Map with a "Turn report" pane | Appears after End Turn. Tap a territory to focus the report; Start Next Turn (1). | M1 M2 C9 S8 | none | `screens/ResolutionScreen.tsx`, `screens/ResultPanels.tsx`, `screens/report/*` |
| F42 | Notifications | Toast shelf, bottom right | Dismiss (1). | C24 | none | `notifications/NotificationShelf.tsx` |
| F43 | Home, credits | Pages | Buttons. | C22 | none | `screens/StartScreen.tsx`, `screens/CreditsScreen.tsx` |

## 2. Pattern catalogue

### On the map

| Id | Pattern | Used by | Works on touch |
|---|---|---|---|
| M1 | Tap a territory. Its meaning depends on the mode: select, commit a move, pick an air target, focus the report. | F01-F04, F06-F12, F27, F30, F41 | Yes, but counters sit on top of territories and take the tap |
| M2 | Tap a unit counter: an own unit toggles, an aircraft opens its pane, a group or an enemy counter acts as its territory. | F01, F12, F41 | Yes; 48×24 px |
| M3 | Long-press (finger) or right-click (mouse) a territory for quick actions: a wheel or a dropdown. | F36, leading to F05, F10, F11, F30 | Yes, but nothing on screen says it exists |
| M4 | Zoomed past 145%, a tap inside a territory also names the sub-territory. | F32, F11, F12 | Yes; small areas |
| M5 | Drag to pan, pinch or wheel to zoom. | F35 | Yes |
| M6 | Zoom buttons and the percent readout that resets. | F35 | Yes; 42×38 px |
| M7 | Card that follows the cursor (why a territory is out of reach). | F16 | No |
| M8 | Bottom card with OK (the same content after a tap). | F16 | Yes |
| M9 | Hover or focus tooltip on a map piece (battle medallion, general's counter). | F27, F13 | Partly: only if the tap leaves focus on it (inferred) |

### The pane itself

| Id | Pattern | Used by | Works on touch |
|---|---|---|---|
| S1 | A stack of pane views with a back link (nine view kinds). | F05, F10, F11, F25, F26, F28-F30 | Yes; the back link is 13 px text |
| S2 | Top-bar buttons that open a view; pressing the lit one goes back. | F26, F28, F29 | Yes; icons only at 640 px and below |
| S3 | Tabs inside a view. | F30, F10, F11, F31 | Yes; 34 px; wraps to two rows on a phone |
| S4 | Collapse or expand the pane (chevron pill). | the pane | Yes; 35 px |
| S5 | Drag the pane's edge to resize it; double-click resets. | the pane, desktop | Not offered on a phone |
| S6 | Sheet handle: drag, swipe or tap between bar, half and tall. | the pane, phone | Yes; the handle is 24 px high |
| S7 | The sheet is forced down to an instruction bar with Cancel while a destination or target is chosen. | F02, F07, F12 | Phone only |
| S8 | The pane opens or changes by itself (a selection, a message, a new view, the turn-1 Briefing). | F01, F20, F30, F41 | Not a gesture |

### Controls

| Id | Pattern | Used by | Works on touch |
|---|---|---|---|
| C1 | Sticky action bar under the pane: one button per order for the selection. | F02-F04, F06-F09 | Yes; 42 px; each order's description is only in a `title` |
| C2 | A button that opens a menu (the Order button; the hamburger). | the same orders; F38, F39 | Yes; 48-52 px rows |
| C3 | List rows that are toggle buttons, with "Select all". | F01 | Yes |
| C4 | Cards with tick boxes, with "Select all" per group. | F05 (and ground support for F12) | Yes; small |
| C5 | A one-of-several button group, in four skins: segmented pill, mission buttons, mode chips, layer presets. | F25, F12, F15, F33 | Yes; 26-34 px |
| C6 | Plus and minus stepper. | F10 | Yes; 34 px |
| C7 | A list row with one action at its end (Queue, Cancel). | F11, F25, F10, F28, F29 | Yes; 28-34 px |
| C8 | A card that opens in place, one at a time, and moves the map's focus. | F11, F32 | Yes |
| C9 | Fold and unfold, in 13 places (native `details`, plus a button fold in the ledger). | F05, F10, F12, F22, F26, F27, F33, F34, F41 | Yes |
| C10 | A header chip that drops a panel. | F22, F23 | Yes; 26-32 px |
| C11 | A small "i" that unfolds a one-line note. | F14 | Yes; 28 px |
| C12 | The map's "i", which swaps the pane to the Briefing. | F20, F21 | Yes |
| C13 | Two-step confirm in place (Disband or Keep; Leave or Stay). | F08, F38 | Yes |
| C14 | A dialog that covers the screen (End Turn warning; Pause). | F37, F18 | Yes |
| C15 | A text button that flips to its own undo (Sack / Keep him; Keep; Stand down). | F13, F08, F12 | Yes; 28-32 px |
| C16 | A callout with Cancel while an order waits for its target. | F02, F07, F12 | Yes |
| C17 | Destination list: a tap on a row commits; hover or focus opens a breakdown card; a "Route details" toggle for touch. | F02, F14, F15 | In practice desktop only (S7 hides it on a phone) |
| C18 | Text links that jump to another view (a territory's name, a sub-territory, an aircraft, "Back to base"). | F12, F28-F30, F32 | Yes; 28 px |
| C19 | A list of switches in a popover. | F33 | Yes; small text |
| C20 | Native `title` tooltip, at about 20 call sites. | F05, F07, F09, F10, F12, F13, F17, F24, F33, F36 | No |
| C21 | A detail block shown on hovering a name (or focusing a locked row). | F10 | No, for rows that can be recruited |
| C22 | A full page: a card with a row of buttons. | F19, F39, F40, F43 | Yes |
| C23 | Native form controls: select, radio, text field, range slider. | F40, F18, F39 | Yes |
| C24 | Toast with a dismiss button. | F42 | Yes |
| C25 | Keyboard: W A S D, arrows, plus, minus, zero; Tab and Enter on territories; Escape cancels; arrows in tabs and on the grips. | F35, F01, F02, F30 | No |
| C26 | A one-line message in the pane after an order is refused or given. | F02, F05, F06, F09, F12, F40 | Yes (nothing to press) |

### Totals

- **Features: 43. Patterns: 43** (9 on the map, 8 for the pane, 26 controls).
- **Patterns serving one feature only: 10** (M5, M6, M7, M8, C3, C6, C11, C19, C21, C24). Four more live on a single surface although it carries two or three features: C4 (Muster view), C8 (Buildings), C12 (Briefing), C17 (destination list). Three serve only the pane (S4, S5, S6).
- **The 11 kinds of order** (move, attack, reinforce, entrench or rest, withdraw, disband, replenish, recruit, build, air mission, sack) **use 20 patterns**: M1-M4, S1, S3, S7, C1-C8, C13, C15-C18.
- Do not work on touch: M7, C20, C21, C25; M9 and C17 only partly. One (M3) is the only door to two features and is invisible.

The count moves with how finely features are split. Merging look-alikes (all tooltips, all folds, both confirms, both "i" buttons) still leaves about 30 patterns.

## 3. Inconsistencies

**Choosing a target: three grammars.**
- Move is units, then verb, then target; the map tap commits (`state/planning/orders.ts:92-96`). A row in the destination list commits too (`screens/DestinationChoices.tsx:64`).
- Invade and Reinforce are target first (long-press), then units, then an explicit button (`screens/actions/MusterView.tsx:49-67`).
- An air mission is unit, mission, map tap, and for a raid a second pick from a pane list or the zoomed map (`screens/pane/AirPane.tsx:69-79`, `state/planning/air.ts:120-131`, `screens/shell/TargetPanel.tsx:36-41`).

**Confirming.**
- No confirm: a move (above), Recruit "+" (`screens/pane/RecruitTab.tsx:160`), Queue (`pane/build/BuildOptions.tsx:41`), Sack (`pane/AirPane.tsx:210`), Entrench.
- Confirm in place: Disband (`shell/OrderMenu.tsx:41-50`) and Exit (`components/header/GameMenu.tsx:50-55`).
- Explicit button: the Muster view.
- Dialog: End Turn, and only when armies lack orders (`components/header/EndTurnButton.tsx:23-26`).
- All three playtesters reported that a destination commits at once or that they could not tell whether it had.

**Undoing: ten words in at least ten places.**
- "Cancel" on This turn rows (`shell/views/ThisTurnView.tsx:58`), in the recruit ledger (`queues/OrderLedger.tsx:38-40`), the training list (`queues/TrainingList.tsx:33`) and the build queue (`queues/QueueList.tsx:39`).
- "Cancel move", "Cancel withdrawal" and "Cancel mission" in the callouts (`presentation/text.ts:45`, `shell/TargetPanel.tsx:25`); a plain "Cancel" again in the phone bar (`OrdersScreen.tsx:96`).
- "Keep" (`pane/DisbandControls.tsx:30`), "Keep him" (`pane/AirPane.tsx:211`), "Stand down" (`pane/AirPane.tsx:81-88`), "Clear" (`shell/SelectionBar.tsx:31`), "Back" (`EndTurnButton.tsx:57`), "Stay" (`GameMenu.tsx:54`).
- The minus on the recruit stepper is a tenth way.
- A planned move has no undo on its own unit row: the row only says "Moving to X" (`ArmyPicker.tsx:46-48`). The player goes back to This turn or gives another order.
- Tapping empty map clears the focus on the results screen (`ResolutionScreen.tsx:51`) but does nothing while planning (`shell/mapHandlers.ts:15-33`).

**Lists of orders: six.**
- This turn (`ThisTurnView.tsx:47-63`).
- Status text on each unit row (`ArmyPicker.tsx:63-65`).
- The recruit ledger and "In training" in the Recruit tab (`RecruitTab.tsx:78-113`).
- Global Recruitment and Global Building.
- The build queue inside a sub-territory card (`pane/build/SiteCard.tsx:86`).
- The End Turn dialog's "armies with no order" (`EndTurnButton.tsx:51-53`).
- One Recruit order shows in three of them, plus two count badges.

**Two order menus on screen at once.** The selection bar (`shell/SelectionBar.tsx:33`) and the "Order for N selected units" button after the unit list (`ArmyPicker.tsx:79`, `shell/OrderButton.tsx:61-66`) offer the same orders in two layouts. Capture `24a` shows both stacked on a phone.

**Selecting units: three controls, two defaults.** Toggle rows (`ArmyPicker.tsx:51-59`), tick boxes (`actions/MusterCards.tsx:58-61`) and map counters. A territory tap pre-selects everything (`selection.ts:161-171`); the Muster view starts with nothing ticked (`state/paneSlice.ts:30-31`).

**Saying why something is unavailable: five ways.**
- A disabled button with a `title` (`OrderMenu.tsx:61-64`).
- A row with its description (the same menu with `rows`).
- A greyed wheel item whose reason is dropped on touch (`actions/QuickActionMenu.tsx:67,72`).
- A text line under a card (`MusterCards.tsx:84-86`).
- A hover card or a modal (`actions/ReachCard.tsx`).

**"i" means two things.** The Briefing (`map/MapControls.tsx:39-48`) and the odds caveat (`screens/OddsInfo.tsx:23-25`).

**One screen, two titles.** Recruit opened from a tab is "Territory info"; from the quick menu or the overview it is "Recruit in X" (`shell/paneTitles.ts:13-22`, `shell/views/RecruitView.tsx:7-8`).

**Odds drawn five ways.** Map plaque, row chip, route card, Invade box, This-turn chip (`map/DestinationOddsLayer.tsx:95-103`, `DestinationChoices.tsx:69-72`, `movement/RouteCard.tsx:30-49`, `actions/MusterBoxes.tsx:33-53`, `PlannedOrderOdds.tsx:25-29`).

## 4. Rendered but unseen (where to measure)

**The pane**
1. A collapsed pane keeps its whole body and footer mounted under `hidden` (`map/MapPane.tsx:94-97`). On a phone this includes the full destination list during a Move.
2. Territory info mounts the Units panel and the whole Recruit tab (every unit type, the ledger, the training list) whichever tab is open; only Buildings and Production wait (`screens/pane/TerritoryTabs.tsx:148-154`).
3. Closed folds keep their content in the DOM at 13 sites: Legend, Layers, every battle card after the first two (`report/BattleReport.tsx:9,29`), Who fought, battle rule, roll ledger, special effects per unit type, mode reasons, outcome groups, revealed orders, sub-territory changes, air target list.
4. Always-mounted hidden blocks: the casualty table (`components/header/CasualtyChip.tsx:24`), ledger lines (`header/Ledger.tsx:38`), each odds note (`OddsInfo.tsx:27`), a tooltip block per recruit row (`RecruitTab.tsx:184-192`), an invisible Cancel button per empty ledger line (`queues/OrderLedger.tsx:38-40`).

**The map**
5. Layers switched off are hidden by CSS, not unmounted: rail lines and stations, order lines, battle icons, sub-territory names (`styles/_layers.scss:199-213`). Only roads are unmounted (`map/MapLayers.tsx:84`).
6. No culling by viewport for counters, territory names, cities or sub-territory names; only context and water names are culled (`map/CounterLayer.tsx`, `map/VectorLayer.tsx:124-133`, `map/layers/SubTerritoryLayer.tsx:116`). Inferred from the absence of a visibility test.
7. Past the overview zoom, an invisible hit path is drawn for every sub-territory (`SubTerritoryLayer.tsx:59-68`, `hitTestAll`).
8. Each territory outline is in the SVG two or three times: region, border copy, and highlight (`VectorLayer.tsx:36-45,95-99`), with per-territory rules in an inline `<style>`.
9. Each counter carries its symbol SVG, designation, full values and men at every zoom; CSS hides them at the overview (`styles/_counters.scss:111,135,143,163-168`). Text that does show is 11-13 px.
10. Per unit, the name is in the DOM three times: a visually hidden label, the visible figures, and a `title` (`map/UnitCounter.tsx:67-81`). General tips and battle tooltips sit as `display: none` blocks.
11. Relief: the raster layers stack and the detailed one fades in over the others (`map/TerrainLayer.tsx:57,238-248`). Not verified whether the lower ones are dropped.
12. The map is drawn at full size under the pane. On a phone the camera reserves only the 64 px bar (`map/usePaneView.ts:82`) and frames once (`map/useMapCamera.ts:49`), so an open sheet covers 46% or 86% of a map that is still drawn.

**Duplicates for assistive technology**
13. Territories carry both an `aria-label` and a `<title>` (`map/markup.ts:47-50`). Those with a `shape` get a second focusable circle (`VectorLayer.tsx:78-92`; which territories, not checked).
14. Every odds chip is printed twice (visible and hidden sentence); the map plaques repeat the list.
15. End Turn is mounted twice on a phone, the header copy hidden by CSS (`styles/_shell.scss:115`). Top-bar labels and resource names are clipped, not removed.

## 5. Phone-specific findings

### What the phone layout does

- **The switch is made in script, not CSS.** A map narrower than 720 px sets `data-pane-layout="sheet"` (`map/MapPane.tsx:45-52`).
- **CSS breakpoints.** 640 px (top-bar labels become icons), 720 px (header rows, chips, toasts), 1400 px (resource names hidden), 520 px (sound rows), and container queries on the pane and the Recruit tab.
- **The pane becomes a bottom sheet** with three stops: a 64 px bar, half (46% of the map) and tall (86%) (`styles/_pane.scss:236-256`). Invade, Reinforce and the Recruit view open tall (`state/paneSlice.ts:83-85`).
- **What moves.** End Turn goes to the sheet's bar. Map controls run along the top; the layers toolbar becomes one "Layers" button. Counters are always grouped at 100%. The order menu becomes a bottom sheet of 52 px rows; quick actions become a 232 px wheel. While a destination or target is chosen the sheet is forced down to an instruction bar.
- **Read off the Pixel 7 captures** (412×839): the header takes about 170 px in four rows, the visible map about 345 px, the half sheet about 300 px.

### The five worst problems for a large-fingered, older, non-technical player

1. **The main surface has the smallest targets.**
   - Counters are 48×24 px (`map/CounterLayer.tsx:34`), battle medallions 24 px (`styles/_map.scss:350`), and counters cover the territories under them. A playtester could not tap Navarra through its counters.
   - In the pane: text buttons (Cancel, Clear, Sack, Select all) are 28 px high (`styles/_base.scss:123-124`), the odds "i" 28 px, mode chips 26 px (`styles/_actions.scss:411-412`), tick boxes 18 px, the timer pause 27 px, tabs and top-bar icons 34 px.
   - Much of the text is 11 to 14 px: readiness chips 10.9 px, layer switches 11.5 px, text buttons 13.6 px.
2. **A move commits on one tap, with the evidence hidden.** On a phone the pane cannot be opened while choosing: `isOpen` is false whenever the bar shows its instruction (`map/usePaneView.ts:84`) and the handle is removed (`map/MapPane.tsx:68`). The destination list, modifiers, route details and "Army leaving" are therefore unreachable; only the compact plaques remain. There is no confirm (`orders.ts:92`) and no undo beside it. Not verified on a running phone.
3. **The half sheet shows almost none of its content.** After the sheet header, a tab strip that wraps to two rows, the sticky Order button and the sticky selection bar, the body has between 0 and about 90 px (captures `04a`, `21a`, `24a`, `25a`). The player must find and drag a 24 px handle to see the unit list, the buildings or the recruit rows.
4. **Hidden gestures and hover-only facts.**
   - Long-press (500 ms, cancelled by 4 px of movement: `map/useTerritoryPress.ts:8`, `map/gesture.ts:17`) is the only way into the Invade and Reinforce panes, which hold the combined odds and the choice of rail, trucks or sea.
   - A greyed wheel action gives no reason on touch.
   - Order descriptions in the bar, a general's trait, weather names, layer notes and recruit details for available units all need hover.
5. **One tap, four meanings; one job, many names.**
   - The same map tap selects, commits a move, picks an air target or, past 145% zoom, focuses a sub-territory (`selection.ts:137-146`, `map/CampaignMap.tsx:100-108`).
   - The top bar is three unlabelled icons at 640 px and below (`styles/_shell.scss:517-551`).
   - There are two "i" buttons, ten undo words and six order lists.

## Not verified

- **The capture spec is out of date.** `e2e/capture.spec.ts:35` (and seven more lines) clicks a button named "Give Selected Units Order" that the app no longer has. The captures on disk stop just before each such click, which fits that cause (inferred; I did not run the spec). So the order menu, destination choice, Muster view, quick-action wheel, air pane, layers and results screen on a phone are described from code only.
- **Pixel sizes** come from the stylesheets with a 16 px root assumed, apart from the heights read off the captures.
- **Skimmed only:** `NotificationShelf`, `CreditsScreen`, the terrain renderer, and the turn-by-turn playtest notes (keyword search).
