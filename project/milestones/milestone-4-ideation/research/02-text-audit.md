# 02. Text audit

Read-only audit of every string the player can see. Sources: all non-test files under `src/main` (string literals pulled out with the TypeScript parser), `scenario.json`, eight phone captures, the three playtest debriefs, and one Pixel 7 run of my own for the word counts (section 7).

**Main finding.** The sentences are short and mostly correct. What makes the game read as machine-written is that there are too many of them. Each feature explains itself, on every row, every time, and answers questions the player did not ask. The fix is mostly cutting and saying things once. Only about a third of the worst lines need a rewrite.

## 1. Inventory

About **1,340 distinct strings, 6,400 words, in 143 files** (placeholders counted as one word; validation and internal error messages left out).

| Kind | Strings | Mostly in |
|---|---|---|
| Labels, titles, chip text, short fragments | ~760 | everywhere |
| Hints and explanations | ~150 | `orderMenu.ts`, `unitEffects.ts`, `airPane.ts`, `movement.ts`, `BattleBasics.tsx`, `pane-hint` lines in components |
| Refusals and warnings | ~150 | `refusals.ts` (about 100), `feedback.ts`, `musterFit.ts`, `quickActions.ts`, `recruitment.ts` |
| Outcome sentences (turn report) | ~125 | `systemText/` (9 files), `text.ts`, `battleText.ts`, `battleRules.ts`, `battleAir.ts` |
| Flavour and briefing | 34 + 9 | `outcomeText.ts` (34 dispatch lines); `scenario.json` (3 objectives, 3 intelligence reports, 3 setup lines, 287 words) |
| Tooltips and screen-reader labels | ~80 | `aria-label` and `title` in components |
| Empty states | ~23 | `ThisTurnView`, `LastTurnView`, `GlobalBuilding`, `GlobalRecruitment`, `RecruitTab`, `ResultPanels` |
| Credits | 16 | `audio/credits.ts` |

| Where | Files | Strings |
|---|---|---|
| `src/main/presentation` (with `systemText/`) | 46 | ~790 (59%) |
| `src/main/screens` | 61 | ~385 (29%) |
| `src/main/components` | 14 | ~70 |
| `src/main/map` | 15 | ~60 |
| Other (notifications, calendar, app shell, audio credits) | 7 | ~35 |
| `scenario.json` | 1 | 9 prose strings, about 250 names |

**Half centralised.** Refusals and report sentences each have a home. Everything else is filed by feature, so the same fact is written again by each feature that touches it (section 4). The 97 files outside `presentation/` carry their own literals, including the whole rules primer (`BattleBasics.tsx`). There is no glossary: "side" and "faction", "army" and "unit", "neighboring" and "neighbouring" (`orderMenu.ts:21` and `:24`), and three spellings of one dug-in chip all ship.

## 2. What makes it sound machine-written

Of 572 strings of four words or more, 79 use a colon and a clause, 24 a semicolon, 134 a negation. Mean length is 8.6 words.

| Tell | Real examples |
|---|---|
| **Answers a question nobody asked** | "Only Rail reaches it. Why not March or Motor?" `muster.ts:342-343` · "Not known yet: the die, their moves, and whether their aircraft fly." `muster.ts:453` · "Only another faction's units can stop a move. A faction's own units never block each other." `ResultPanels.tsx:100` |
| **Describes the screen, not the war** | "Tick the units to send, and the odds show here." `muster.ts:501` · "Turn 3 · what happened, your faction first" `LastTurnView.tsx:25` · "Open one to queue work" `BuildingsTab.tsx:24` · "Odds count every unit ordered to the same place." `PlannedOrderOdds.tsx:39` |
| **Says what is already visible** | "Northern Insurgent Command · reachable from 5 of yours" above the five origins `muster.ts:418` · "Reaching either target wins the campaign." under an objective that says so `BriefingView.tsx:35` · "Info: Territory, units, production" `quickActions.ts:64` |
| **The rule with its edge cases, in running text** | "Withdraw to a highlighted territory: one you hold whole, reached through your own sub-territories." `feedback.ts:116` · "If you change nothing, up to 20% of each unit's men leave (never below half of it)." `recruitment.ts:143` · "If an air battle is fought, it counts only when your side wins, and aircraft may be shot down." `unitEffects.ts:37` |
| **Same template on every row** | "Republican Government: Durruti Column moved from Cataluña to Aragón." under a heading that names the side and a group called Completed moves `text.ts:221` · "Motor: A general can't go alone: tick a unit in Madrid that can fight and goes the same way." then the same with "Rail:" on one card `musterFit.ts:74` · "Default here." three times `orderMenu.ts:17, 76, 77` |
| **Colon and clause, semicolon** | "It can't go alone: tick a unit in Madrid that can fight and goes the same way." `musterFit.ts:62` · "tried to move from X to Y and bounced: standoff with Z" (after "Faction:") `text.ts:225` · "flew reconnaissance over Y; its balances, queues and training show until turn 5." `systemText/air.ts:84` |
| **Lists of three** | "Plan your orders in secret, reveal them together, and see every move resolve at once." `StartScreen.tsx:16` · "costs each side a share of its men, may demoralize some units, and may take part or all of the territory" `BattleBasics.tsx:27` · "entrench, or rest while demoralized, and attack in contested ground" `EndTurnButton.tsx:50` |
| **Doubt stated several ways** | One odds box carries "≈ 2:1", "Approximate (i)", "Total known now", "Not known yet: …" and, behind the i, "…so the real odds may differ." `muster.ts:513`, `MusterBoxes.tsx:49-50`, `odds.ts:138` |
| **Wrong device** | "Drag, or hold W, A, S, and D or the arrow keys, to pan." in the phone briefing `MapControlsHelp.tsx:5` · "Click a territory to see its units" `ThisTurnView.tsx:46` · "Mountain pass: hover for its name" `MapLegend.tsx:61` |
| **Design words** | "sub-territory" in 25 strings · "the 2:1 column of the d20 table" `BattleRoll.tsx:23` · "kept within 0 to 20" `battleLedger.ts:21` · "Queue link works at one end of the link." `refusals.ts:130` · "with equal claims after simultaneous resolution" `ResolutionScreen.tsx:32` |

What already reads well: the 34 dispatch lines in `outcomeText.ts` ("The line before {city} held through the day."), the three intelligence reports, and the two-word refusals ("Already built.", "Needs a railway first.", "Grounded by the weather."). Copy those.

## 3. Verdicts on 40 lines

"Sheet" is the phone's bottom pane. Frequency is judged from where the string is rendered.

| # | Text now | Where | Seen | Verdict |
|---|---|---|---|---|
| 1 | "Only Rail reaches it. Why not March or Motor?" | `muster.ts:342-343` | Every Invade or Reinforce sheet, once per origin: 5 times on turn 1 | **Cut.** The unit row shows one Rail chip. Give a reason only when a greyed chip is tapped. |
| 2 | "Tick the units to send, and the odds show here." | `muster.ts:501` | Each time the sheet opens | **Rewrite:** "No units picked." |
| 3 | "Northern Insurgent Command · reachable from 5 of yours" | `muster.ts:418, 429` | Every sheet | **Rewrite:** "Held by Northern Command." |
| 4 | "Order 0 units to invade" / "Order 12 units and 2 aircraft to invade" | `muster.ts:591` | Every sheet; the long form is cut off at the sheet edge | **Rewrite:** "Invade" / "Invade: 12 units, 2 aircraft" |
| 5 | "Approximate (i)" and "The defender may reinforce, or another faction may attack too, so the real odds may differ." | `MusterBoxes.tsx:49`, `odds.ts:138` | Every odds box | **Say once:** Rules page. Keep the ≈ sign. |
| 6 | "Not known yet: the die, their moves, and whether their aircraft fly." | `muster.ts:453` | Every odds box | **Cut.** |
| 7 | "Effects on the roll:" … "Total known now" | `RollLedger.tsx:16`, `MusterBoxes.tsx:50` | Every odds box | **Rewrite:** "Die modifiers" … "Total" |
| 8 | "Select all from Cataluña" | `MusterView.tsx:161` | Per origin | **Rewrite:** "All" |
| 9 | "Rail: 0 of 6 places" | `musterFit.ts:173` | Per origin | **Rewrite:** "Trains 0/6" |
| 10 | "Motor: A general can't go alone: tick a unit in Madrid that can fight and goes the same way." (then again for Rail) | `musterFit.ts:74` | Twice on a general's row | **Rewrite, once:** "A general moves with a fighting unit." |
| 11 | "In Valencia, Castellón and Alicante. Stays and defends." | `muster.ts:361-362` | Each unit already there | **Cut.** |
| 12 | "Leaving gives up its works." | `MusterCards.tsx:55` | Never on a phone: hover title only | **Rewrite and show** by the dug-in chip: "Loses its trenches if it moves." |
| 13 | "Ordered to move to Aragón. Ticking this replaces it." | `muster.ts:185`, `MusterCards.tsx:87` | Units already ordered | **Rewrite:** "Now ordered to Aragón." |
| 14 | "Move: March to a neighboring territory." | `orderMenu.ts:21` | Each selection | **Cut.** Also untrue: Move goes by rail, road and sea. |
| 15 | "Entrench: Stay and dig in. Only healthy units entrench." | `orderMenu.ts:19` | Each selection | **Rewrite:** "Dig in: +2 for the defence each turn, up to +6." |
| 16 | "Disband: Send home at the end of the turn. Nothing comes back, and the upkeep is saved." | `orderMenu.ts:18` | Each selection | **Rewrite:** "No refund. Upkeep stops." |
| 17 | "Withdraw: Leave for a neighbouring territory you hold, through your own sub-territories." | `orderMenu.ts:24` | Contested ground | **Rewrite:** "Fall back to ground you hold." |
| 18 | "Default here. Joins the standing battle for Aragón; +1 fatigue." | `orderMenu.ts:76` | Contested ground | **Rewrite:** "Keep fighting for Aragón. Fatigue +1." |
| 19 | "Default here. Takes one enemy sub-territory of Aragón a turn, the capital last." | `orderMenu.ts:77` | Contested ground | **Rewrite:** "Clear Aragón, one district a turn." |
| 20 | "5 armies have no order. If you end the turn now, they keep their standing order: entrench, or rest while demoralized, and attack in contested ground." | `EndTurnButton.tsx:49-50` | Nearly every End Turn | **Rewrite:** "5 units have no orders. They will dig in." and, only when true, "3 are in contested ground and will attack." |
| 21 | "No orders yet. Click a territory to see its units, or select your units on the map. Armies without an order entrench, or rest while demoralized." | `ThisTurnView.tsx:46` | Start of every turn | **Rewrite:** "No orders yet. Tap a territory." |
| 22 | "Turn 3 · 3 orders given this turn" | `thisTurn.ts:193` | Always, under the title This turn | **Rewrite:** "3 orders" |
| 23 | "Moving 5 units from Madrid. Choose a highlighted territory on the map." | `text.ts:46`, `OrdersScreen.tsx:93` and four more | Every move | **Say once:** the sheet bar. "5 units from Madrid. Pick a destination." |
| 24 | "1 move this turn: no trucks (2 trucks for these 4 units would give +1). Rail does not use moves." | `movement.ts:204` | Every move | **Rewrite:** "On foot: 1 move." Truck rule: say once on the truck's recruit card. |
| 25 | "Withdraw to a highlighted territory: one you hold whole, reached through your own sub-territories." | `feedback.ts:116` | Each withdrawal | **Rewrite:** "Pick a highlighted territory." |
| 26 | "Motor needs trucks for every unit on foot, or cavalry, and dry roads." | `muster.ts:243` | Each greyed Motor chip | **Rewrite** to the one reason that applies: "No trucks." or "Roads are mud." |
| 27 | "How battles work": nine paragraphs, 277 words | `BattleBasics.tsx:21-51` | Turn-1 briefing sheet; the i button | **Rewrite** to six lines (below) on a Rules page. |
| 28 | "Drag, or hold W, A, S, and D or the arrow keys, to pan…" (42 words) | `MapControlsHelp.tsx:5-7` | Phone briefing; Settings | **Rewrite** for touch: "Drag to move the map. Pinch to zoom." |
| 29 | "Reaching either target wins the campaign." | `BriefingView.tsx:35` | Briefing | **Cut.** |
| 30 | "…Win by holding 10 of 18 territories or 19 of 25 cities." | `scenario.json`, `briefing.objective` | Briefing | **Keep** the first two sentences. **Say once:** the target lives on the meters. |
| 31 | "Reports from Toledo say columns are moving north out of Andalucía…" | `scenario.json`, `firstTurnHint` | Turn 1 | **Keep.** Split the Southern command's two sentences over 30 words. |
| 32 | "The line before {city} held through the day." and 33 more | `outcomeText.ts:39-149` | Turn report | **Keep.** This is the voice. |
| 33 | "Republican Government: Durruti Column moved from Cataluña to Aragón." | `text.ts:221` | Every row of Last turn | **Rewrite:** "Durruti Column, Cataluña to Aragón." |
| 34 | "…tried to move from Cataluña to Aragón and bounced: standoff with … It fell back to Cataluña." | `text.ts:225-228` | Each failed move | **Rewrite:** "Durruti Column was turned back at Aragón by the Northern Command." |
| 35 | "Only another faction's units can stop a move. A faction's own units never block each other." | `ResultPanels.tsx:100` | Reports with a failed move | **Cut.** |
| 36 | "X now holds all of Y: no other side has ground armies there." | `systemText/contested.ts:22` | Report | **Rewrite:** "X holds all of Y." |
| 37 | "X flew reconnaissance over Y; its balances, queues and training show until turn 5." | `systemText/air.ts:84` | Report | **Rewrite:** "Recon over Y. Its treasury and recruits are visible until turn 5." |
| 38 | "Recruiting and Replenish are off. If you change nothing, up to 20% of each unit's men leave (never below half of it). Disband units to save their upkeep." | `recruitment.ts:143` | Shortage | **Rewrite:** "No recruiting. Units will lose up to a fifth of their men. Disband to cut upkeep." |
| 39 | "Sack" … "Relieved this turn; the next general arrives the turn after." | `AirPane.tsx:211-214` | A general's row | **Rewrite:** "Sack general" … "He goes at the end of the turn. A new general arrives the turn after." |
| 40 | "Contested: queues here are paused, and the territory pays no income." | `BuildingsTab.tsx:27` and nine more | Contested ground | **Say once:** the territory heading. "Contested. No income, no building, no recruiting." |

**Six lines for row 27:** Attack against defence gives the odds; a d20 decides. · Units attacking one territory fight together. · Dug-in defenders add 2 to the die per level, three levels at most. A unit that moves loses its trenches. · Attacking tires a unit: fatigue 2 is −2 on the die, fatigue 3 is demoralized. · A demoralized unit fights at half strength and cannot attack. One turn's rest restores it. · A unit with no order digs in.

Same treatment, seen less often: the start screen's tagline (`StartScreen.tsx:16`), the seed note (`SetupScreen.tsx:50`), the timer note (`TimerChoice.tsx:35`), the settings sentence (`SettingsScreen.tsx:20`), the raid and recon hints (`airPane.ts:24-25`), "That route is not one of the allowed shapes of move." (`refusals.ts:79`).

## 4. Duplication

| Fact | Stated in | Should live once in |
|---|---|---|
| A unit with no order digs in; rests if demoralized; attacks if contested | `BattleBasics.tsx:29`, `ThisTurnView.tsx:46`, `EndTurnButton.tsx:50`, `orderMenu.ts:17-22`, `feedback.ts:101, 103` | The End Turn confirm, where it matters; Rules page |
| How digging in works, and its chip ("Dug in level 1 (+2)", "Dug in, level 1", "Dug in 1 · −2") | `BattleBasics.tsx:31-32`, `army.ts:101`, `odds.ts:159`, `rollLedger.ts:36`, `muster.ts:281`, `MapLegend.tsx:57` | Rules page; one chip, "Dug in 2 (+4)" |
| Demoralized: half strength, cannot attack, rest to recover | `army.ts:153`, `BattleBasics.tsx:34`, `MapLegend.tsx:56`, `refusals.ts:41`, `orderMenu.ts:20, 22`, `feedback.ts:101` | The demoralized unit's own row |
| Moving onto your own ground is a reinforcement | `BattleBasics.tsx:36`, `odds.ts:122`, `muster.ts:486`, `quickActions.ts:52, 55` | The Reinforce title says it |
| Odds are approximate | `odds.ts:128-138`, `muster.ts:453, 513`, `MusterBoxes.tsx:49-50`, `MapLegend.tsx:50` | The ≈ sign; one line on the Rules page |
| Contested ground stops income, building, recruiting, replenishing | `BuildingsTab.tsx:27`, `ContestedChip.tsx:25`, `ProductionTab.tsx:47`, `QueueList.tsx:56`, `GlobalBuilding.tsx:44`, `GlobalRecruitment.tsx:40`, `recruitment.ts:62`, `refusals.ts:122, 171, 181` | The territory heading, and the report on the turn it happens |
| Withdraw goes "through your own sub-territories" | `orderMenu.ts:24, 80`, `feedback.ts:110, 116`, `refusals.ts:92, 96`, `systemText/contested.ts:11, 13` | The map highlight; Rules page |
| Motor needs trucks | `muster.ts:243`, `musterFit.ts:54, 75`, `refusals.ts:55`, `unitEffects.ts:24`, `movement.ts:99` | The truck's recruit card |
| "Choose a highlighted territory" | `text.ts:46`, `OrdersScreen.tsx:93`, `airPane.ts:97`, `feedback.ts:75, 115, 116` | The sheet bar while choosing |
| How many units are selected (three counts on one screen) | `orderMenu.ts:104, 109`, `ArmyPicker.tsx:38` | The selection bar |
| The victory target | objective text, `BriefingView.tsx:35, 56`, `ResultPanels.tsx:189` | One meter, always in reach |

## 5. Missing text

What the playtesters needed and did not find (N north, R republic, S south):

- **Every side's victory progress** (N, R, S). Only the player's own meter exists, inside the Briefing.
- **How long the campaign lasts** (S).
- **What a building pays, how soon it pays back, and why a build has stalled** (N, R, S). Two of three never built because of this.
- **What makes up income, and a unit's upkeep before recruiting it** (N, R). The ledger exists; R found it only through a warning.
- **What "to take it" means and what a failed attack costs** (N).
- **That the odds already count other units ordered there, artillery and generals** (S assumed they did not).
- **Which units start in a standing battle and attack by default, that this tires them, and what Withdraw does** (R, N). R lost three garrisons to it.
- **That a move was ordered, and how to undo it** (N, S).
- **What Sack does** (N, R). The button has no description.
- **What trucks are for; how to order an air mission** (N, S).
- **What contested costs, at the moment it happens** (R). Stated in ten places, none of them the report.
- **That leaving gives up trenches** (R feared it). The line exists only as a hover title.
- **A pointer to Buildings on turn 1** (N). The briefing spends 277 words on battles and none on the economy.

## 6. Voice guide

| Rule | Before | After |
|---|---|---|
| 1. Say what is so. Never describe the screen. | "Tick the units to send, and the odds show here." | "No units picked." |
| 2. Don't ask the player's question for him. | "Only Rail reaches it. Why not March or Motor?" | Nothing. The row shows a Rail chip. |
| 3. One fact, one place. Rules go on the Rules page; the screen gets the number. | "Stay and dig in. Only healthy units entrench." | "Dig in (+2)" |
| 4. Give the reason that applies, not the rule. | "Motor needs trucks for every unit on foot, or cavalry, and dry roads." | "No trucks." |
| 5. Numbers before words. | "Approximately 2:1, 60 percent to take it." | "2:1 · 60%" |
| 6. No colon and clause, no semicolon. Two short sentences. | "It can't go alone: tick a unit in Madrid that can fight and goes the same way." | "A general moves with a fighting unit." |
| 7. A row never repeats its heading. | "Republican Government: Durruti Column moved from Cataluña to Aragón." | "Durruti Column, Cataluña to Aragón." |
| 8. Words from the war: trenches, district, treasury, column. Never sub-territory, works, queue, d20, slot. | "Takes one enemy sub-territory of Aragón a turn, the capital last." | "Clear Aragón, one district a turn." |
| 9. State doubt once. | "≈ 2:1 · Approximate · Total known now · Not known yet: …" | "≈ 2:1" |
| 10. Write for a thumb. No click, hover, press or key names. | "Click a territory to see its units." | "Tap a territory." |

Budgets: a hint is 8 words or fewer, a refusal 6, a report line 12. Orders are imperatives ("Fall back to ground you hold."). Reports are past tense, like the dispatches.

## 7. Counts for a rubric

Measured on a Pixel 7 viewport (412 by 839), turn 1 as the Republic, sheet at its default height. A word is any token with a letter or digit; screen-reader-only text is left out.

| State | On screen | Of which in the sheet | Whole sheet if scrolled |
|---|---|---|---|
| Territory selected (Madrid, 5 units) | 84: 21 header, 44 map (9 names, the rest counter values), 19 sheet | 19 | 141 |
| Move being chosen by the selection bar | 84: sheet collapses to "Territory info · Choose a highlighted territory. · i · Cancel" | 8 | 8 |
| Move being chosen by Invade (Castilla y León), nothing ticked | 91 | 65 | 318 |
| The same with all 12 units ticked | 97: the odds box fills the sheet, the unit list is below the fold | 71 | 378 |
| Reinforce (Valencia) | 91 | 65 | 224 |
| Turn-1 briefing | 116 | 54 | 438 |

With Madrid selected, none of the 19 sheet words says anything about Madrid but its name. About 100 of the Invade sheet's 318 words are the scaffolding in rows 1, 2, 3, 8 and 9.

**Sentences over 20 words in `src/main/presentation`: 1** as written (`battleRules.ts:51`), 4 if each placeholder is counted as two words (`battleRules.ts:41`, `systemText/movement.ts:22, 39`). Elsewhere: 3 in `BattleBasics.tsx`, 1 in `EndTurnButton.tsx:50`, 6 of the 17 sentences in the scenario briefings. Sentence length is not the problem; sentence count is.

## Not determined

- The capture run's walk-through test fails where it presses "Give Selected Units Order", which the page no longer has, and most other capture tests timed out (I did not read why). No phone capture of a move, the turn report, the air sheet or the build queue was written. Section 7 comes from my own run against a temporary dev server (port 5493, stopped). Report, air and build lines were judged from source.
- How often each line is seen is judged from where it renders, not from play logs.
- Rewrites 19, 37, 38 and 39 restate rules as the current strings give them; "district" for sub-territory is a suggestion. The owner should confirm both.
