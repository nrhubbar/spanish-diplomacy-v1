<!-- section:intro -->
<header class="masthead">
<p class="eyebrow">Milestone 4 · Mobile · UX plan</p>
<h1>Milestone 4 UX Plan</h1>
<p class="meta"><span>30 Nov 2026</span><span>36 questions</span><span>No game code changed</span></p>
</header>

<p class="summary-line">The game works on a phone today but was not built for one. This plan rebuilds the interface around three patterns used everywhere, sized for a 55-year-old's thumb, and carries the same parts back to the desktop. It also names the data-model change that makes three patterns possible.</p>

Every question has a recommended answer and a notes box. Choose an option, add your reasons or a different idea, and your answers save as you go. **Use recommended for blanks** fills the ones you skip, for you to review; **Copy my answers** gives you Markdown to paste back.

Five sub-agents did the groundwork: a feature and interaction index, a text audit, a data-model review, research on older adults and phones, and research on other strategy games. I measured the running phone page myself. Their reports are in the repository; the last section lists them, with what could not be verified.

<!-- section:now -->
## Where the phone UX stands today

Measured on a Pixel 7 (412 × 839 px), turn 1 as the Republic, on `main`.

<div class="stat-row">
<div class="stat"><b>82%</b><span>of tap targets on the planning screen are under 44 px one way (40 of 49)</span></div>
<div class="stat"><b>90%</b><span>of the words on it are set smaller than 16 px; a fifth are under 12 px</span></div>
<div class="stat"><b>43 for 43</b><span>interaction patterns for 43 features; 10 patterns serve one feature each</span></div>
<div class="stat"><b>20</b><span>different patterns are needed to give the 11 kinds of order</span></div>
<div class="stat"><b>10</b><span>different words for "undo", in at least 10 places; 6 lists of orders</span></div>
<div class="stat"><b>6,400</b><span>words of player-facing text, in 143 files</span></div>
</div>

Your guess was 20 patterns for 16 features. The count is 43 for 43, so one pattern a feature. The claim holds where it matters: the same job is done three to ten different ways.

<div class="fig-row">
<figure class="fig"><img src="{{img:now-03-planning}}" alt="The phone planning screen on turn 1"><figcaption><b>Turn 1 as it opens.</b> The header takes four rows and 171 px, a fifth of the screen. 26 counters at 48 × 24 px sit on the territories they belong to. The top-bar buttons are icons with no words.</figcaption></figure>
<figure class="fig"><img src="{{img:now-04-stack-selected}}" alt="Madrid selected on the phone"><figcaption><b>Madrid tapped.</b> The sheet shows a title, four tabs on two rows and three buttons. It says nothing about Madrid but its name. To see the units you drag a 24 px handle.</figcaption></figure>
<figure class="fig"><img src="{{img:now-05-move-choosing}}" alt="Choosing a destination on the phone"><figcaption><b>Move pressed.</b> The sheet shuts to one line, so the list of destinations and the odds breakdown can't be opened. Seven tags overlap. A tap on one commits the move, and no message says so.</figcaption></figure>
<figure class="fig"><img src="{{img:now-11-resolution}}" alt="The turn results on the phone"><figcaption><b>After the turn.</b> Six battles are 24 px symbols. Spain fills 44% of the map's height; the rest is France, Africa and sea. The report is behind a button.</figcaption></figure>
</div>

### Rubric

Ten tests, each scored 0 to 4. The pass marks come from the research in the next section. Today's score is **10 of 40**. The target for Milestone 4 is 34, with tests 1, 3 and 4 at full marks.

<div class="rubric">

| # | Test | Today | Evidence |
|---|---|---|---|
| 1 | **Tap targets.** Every one at least 48 px; main buttons 56 px | {{score:1}} | 40 of 49 visible targets are under 44 px one way, 25 under 32 px. Text buttons (Cancel, Clear, Sack) are 28 px high, tick boxes 18 px, tabs 34 px |
| 2 | **Nothing covers a target.** 8 px between targets | {{score:1}} | Counters cover territories: a playtester could not tap Navarra. Destination tags overlap. 19 tappable things lie under others |
| 3 | **Text.** Body 16 px, nothing under 14 px | {{score:0}} | 185 of 206 words under 16 px; 43 under 12 px. Readiness chips 10.9 px, layer switches 11.5 px |
| 4 | **No hidden gestures.** A whole turn by single taps | {{score:1}} | Long-press is the only way to the Invade and Reinforce panes, which hold the combined odds and the choice of rail or trucks. About 20 facts live in hover tooltips. Four patterns don't work on touch at all |
| 5 | **Few patterns, used everywhere** | {{score:1}} | 43 patterns. Three different orders of steps to choose a target (move, invade, air mission). One map tap has four meanings |
| 6 | **One way to give, confirm and undo** | {{score:0}} | Four ways to commit (none, in place, a button, a dialog). A move commits on the tap with no message. Ten undo words |
| 7 | **The map gets the screen.** Controls where the thumb is | {{score:1}} | Header 20% of the screen; map 41%. The half sheet leaves 0 to 90 px for its content after its own header, tabs and buttons |
| 8 | **You know where you stand** | {{score:1}} | Rivals' progress shows only on the results screen. Your own goal is inside the Briefing. Units in contested ground attack unless told otherwise, and nothing says so until End Turn |
| 9 | **Words.** Few, plain, said once | {{score:2}} | Sentences are short, but there are too many: 318 words in one Invade sheet, the cost of contested ground stated in 10 places, keyboard help on a phone. The dispatches in the turn report read well |
| 10 | **Draw only what is seen** | {{score:2}} | 903 elements at rest, 2,059 while a move is chosen, 1,048 of them with no size. The whole Recruit tab is built under every territory. Layers switched off are hidden, not removed |

</div>

Two things came up that are worth knowing whatever you decide:

- **A likely bug on `main`.** Closing a district's card in the Buildings tab appears to drop every planned air mission and Sack order (`state/planning/focus.ts:19-32` rebuilds the plan by hand and leaves them out). Read from the code, not yet reproduced.
- **The capture test is out of date.** `e2e/capture.spec.ts` presses a button the app no longer has, so most phone captures are never written.

<!-- section:audience -->
## Who we build for

Men of 55 and over: bigger and less exact fingers, reading glasses, patient and methodical, used to board wargames, not at home with phone conventions. What the research says, with its limits:

| What | Number | Where it comes from |
|---|---|---|
| Tap target | **48 px** (about 9 mm), 8 px apart. 24 px is only the legal floor | Android accessibility guidance; WCAG 2.5.8 |
| Main buttons | **56 to 64 px**. NN/g gives 10 mm as a physical minimum; two studies of older adults point to 14 to 19 mm | NN/g; Jin et al. 2007 and a Maynooth paper, both seen secondhand |
| Text | **16 px** body at least, and it must survive 200% scaling | NN/g seniors study; WCAG 1.4.4 |
| Contrast | 4.5 to 1; aim for 7 to 1 on body text | WCAG 1.4.3 |
| Gestures | Nothing by pinch, drag, long press, double tap or hover alone | WCAG 2.5.1 and 2.5.7; long press and double tap from studies seen secondhand |
| Hidden menus | Tasks took 15% longer and use of navigation fell from 86% to 57% | NN/g, 179 adults |
| Depth | Two levels of "show more" at most | NN/g progressive disclosure |
| Mistakes | Older users blamed themselves 90% of the time, against 58%, and gave up nearly twice as often | NN/g seniors, 2013, websites, ages 65+ |
| Holding the phone | 49% one-handed; the centre is hit more accurately than the corners | Hoober 2013, general adults |

What this audience does well: they are methodical (95% against 35% in the NN/g study), and half of them keep written steps for sites they use. That favours a few fixed patterns that never move. It also means every redesign after this one costs them something.

**Limits.** The older-adult size studies were read only through other papers. Apple's and Google's design pages would not load. Nothing found is specific to men, or to games. Test real sizes on a real phone.

<div class="questions" data-idea="audience"></div>

<!-- section:others -->
## What other strategy games do on touch

Ten games were studied from their store screenshots and reviews. Four are shown.

<div class="fig-row">
<figure class="fig"><img src="{{img:ref-through-the-ages-tablet-2}}" alt="Through the Ages: a card with a list of plain choices"><figcaption><b>Through the Ages.</b> Tap a card and get a list of plain choices, each with its cost, in big rows. End Turn and Undo sit in one corner. <span class="src">Screenshot: CGE Digital, App Store listing</span></figcaption></figure>
<figure class="fig"><img src="{{img:ref-age-of-history-2-phone-1}}" alt="Age of History II: a tapped region opens a side panel"><figcaption><b>Age of History II.</b> Tap a region and a panel opens with its name and numbers. Nothing floats over the map. Its region labels are far too small. <span class="src">Screenshot: Lukasz Jakowski Games, App Store listing</span></figcaption></figure>
<figure class="fig"><img src="{{img:ref-axis-allies-1942-online-phone-1}}" alt="Axis and Allies 1942 Online: a fixed End Phase button"><figcaption><b>Axis & Allies 1942 Online.</b> One big End Phase button that never moves, and orders drawn on the map as arrows. Unit icons are small on a phone. <span class="src">Screenshot: Beamdog, App Store listing</span></figcaption></figure>
<figure class="fig"><img src="{{img:ref-hex-of-steel-tablet-1}}" alt="Hex of Steel: a dense hex map with small icons"><figcaption><b>Hex of Steel</b> (it has a 1936 Spain scenario). What to avoid: 30 counters, icon strips down both edges, a top bar of tiny text. Its players say they can't find resupply. <span class="src">Screenshot: Valentin Lievre, App Store listing</span></figcaption></figure>
</div>

| What the good ones share | Seen in | For our audience |
|---|---|---|
| Tap a thing, get one panel of worded buttons for it | Through the Ages, Age of History II, Civilization VI | Good |
| Tap a button, then tap a marked target. No dragging | Polytopia, RISK, Hex of Steel | Good |
| One End Turn button in a fixed corner, Undo beside it | Through the Ages, Axis & Allies, Civilization VI | Very good |
| Hold a finger down to see details | Rome: Total War, Civilization VI | Poor: nobody finds it |
| Small icons and numbers laid over the map | Root, Hex of Steel, Axis & Allies | Poor on a phone |
| A pop-up menu at the unit | Scythe | Poor: reviewers tapped the wrong tile |

The commonest complaint about phone versions of strategy games is the one our rubric measures: text and buttons too small, a desktop screen squeezed down. None of the ten games shows odds before an attack or writes a turn report. Ours does both, and they are worth keeping.

Not covered: Battle of the Bulge, Drive on Moscow, Twilight Struggle and Unity of Command, whose pages could not be reached. Three games' flows are from memory, not checked.

<!-- section:patterns -->
## The proposal: three patterns

<div class="pattern-3">
<div><h4>1. Tap a place, get its card</h4><p>One card for every place and everything in it. A name, one line of facts, and what you can do there as big buttons. It takes the bottom half of a phone and the right side of a desktop.</p></div>
<div><h4>2. Pick from a list</h4><p>Every choice is a list of rows the same size: where to go, what to recruit, what to build, where to fly. A row that needs a decision opens a forecast with one button to give the order.</p></div>
<div><h4>3. One list of orders</h4><p>Every order of every kind in one place, with one word to take it back. Units with no order are listed with what they will do. The turn ends from here.</p></div>
</div>

Drawn to scale on a 412 px phone, over real captures of the map. Every target is 48 px or more and body text is 16 px.

<div class="mock-row">{{mock:map}}{{mock:card}}{{mock:targets}}{{mock:confirm}}{{mock:orders}}{{mock:recruit}}{{mock:report}}</div>

### What each job becomes

| Job | Today | Proposed |
|---|---|---|
| See what is in a place | Tap a territory, tap a counter, zoom in and tap a district, or long-press for a wheel. Then four tabs | Tap the place. Its card |
| Move, attack, reinforce, withdraw, fly a mission | Three different orders of steps; a move commits on the tap | Card button, list of targets, forecast, **Give the order** |
| Recruit, build, lay rail | A tab and a stepper; a tab, a card and Queue; three other ways in | Card button, list, **Add** |
| Dig in, rest, hold, replenish, disband, sack | A button bar, a second menu of the same orders, text that flips to its own undo | Card button. A forecast only where something is lost |
| See and undo orders | Six lists; ten words | The Orders list; **Remove** |
| Find out why not | Hover tooltips, a card that follows the cursor, greyed items with no reason on touch | The row is in the list, greyed, with the one reason that applies |
| Read the turn | A results screen, a Last turn view, cards that fold, 24 px symbols | A report that reads top to bottom; each battle is a card; **Next battle** |
| Rules, legend, layers, sound | Two different "i" buttons, a Briefing pane, a Legend fold, a Layers pop-up | **More**, a worded list |

What goes: tabs inside the pane, the selection bar and the second order menu, the long-press wheel, the top-bar icon views, the pane you drag to resize, the sheet handle, hover cards, and tapping single counters on the map.

{{mock:desktop}}

<div class="questions" data-idea="patterns"></div>

<!-- section:map -->
## The map

The map is where the smallest targets are today, so it changes most.

- **The territory is the target.** There are 18. Markers show who is there and how strong; they are not separate things to tap. Units are picked in the card.
- **One marker a side.** Today's 26 counters become at most one marker for each side in a territory, with the unit count and attack-defence. A contested territory shows both sides in one marker.
- **Small provinces.** Asturias, Cantabria, País Vasco and Navarra sit within 180 px of each other. Their markers are set out to sea with a line, as on a printed map. A tap that lands between several places asks which one.
- **Half the screen.** Spain is wider than tall, so in portrait the map needs only the top half. The card always has the bottom half, and the map frames itself to what the card is about.
- **Zoom.** Two 48 px buttons. Pinch works but is never needed. Zooming in no longer changes what a tap means.
- **Districts.** Sub-territories stay on the map as shading. They are reached as rows in the place card, and only asked for when a build or a raid could go to more than one.

<div class="questions" data-idea="map"></div>

<!-- section:orders -->
## Giving and changing orders

Three playtesters each reported that a move committed at once, or that they could not tell whether it had. Older users give up after mistakes more than anyone. So:

- **Nothing commits by surprise.** An order with a target shows a forecast first: the odds counting everything already sent there, what it costs, what is left behind. One button gives it.
- **Everything can be taken back** from the Orders list until the turn ends, with one word.
- **Standing orders are written down.** "Standing order: dig in" on the card. "4 units keep attacking" in the Orders list. Today a unit in contested ground attacks unless told to withdraw, and a healthy one has no way to hold. That wore out the Republic's garrisons and the North's Asturias force in the playtest.
- **End turn is always two taps.** It opens the Orders list, where the last button sends them. The warning dialog about armies with no order goes, because the list already shows them.
- **Odds in plain words.** "About 1 chance in 7", with the ratio beside it for those who want it.

<div class="questions" data-idea="orders"></div>

<!-- section:text -->
## Words

The audit's main finding: the sentences are short and mostly correct. What makes the game read as machine-written is how many there are. Each feature explains itself, on every row, every time, and answers questions nobody asked. About a third of the worst lines need a rewrite. The rest need cutting, or saying once.

Your example, "Only Rail reaches it. Why not March or Motor?", shows five times in one Invade sheet on turn 1. The row already shows a Rail chip.

| What gives it away | Example in the game now |
|---|---|
| Answers a question nobody asked | "Not known yet: the die, their moves, and whether their aircraft fly." |
| Describes the screen, not the war | "Tick the units to send, and the odds show here." |
| Says what is already visible | "Reaching either target wins the campaign." under an objective that says so |
| The rule with its edge cases | "If you change nothing, up to 20% of each unit's men leave (never below half of it)." |
| The same template on every row | "Republican Government: Durruti Column moved from Cataluña to Aragón." under a heading that names the side |
| Doubt stated several ways | One odds box carries "≈ 2:1", "Approximate", "Total known now" and "Not known yet" |
| Written for the wrong device | "Drag, or hold W, A, S, and D or the arrow keys, to pan." in the phone briefing |
| Design words | "sub-territory" in 25 strings; "the 2:1 column of the d20 table" |

What already reads well: the 34 dispatch lines in the turn report ("The line before Oviedo held through the day."), the three intelligence reports, and the two-word refusals ("Already built."). That is the voice to copy.

<div class="rewrite">

| Now | Proposed | Why |
|---|---|---|
| Only Rail reaches it. Why not March or Motor? | *(cut)* | The row shows a Rail chip |
| Tick the units to send, and the odds show here. | No units picked. | Say what is so, not what the screen does |
| 5 armies have no order. If you end the turn now, they keep their standing order: entrench, or rest while demoralized, and attack in contested ground. | 5 units have no orders. They will dig in. | Give the case that applies |
| Motor needs trucks for every unit on foot, or cavalry, and dry roads. | No trucks. | The reason, not the rule |
| Disband: Send home at the end of the turn. Nothing comes back, and the upkeep is saved. | No refund. Upkeep stops. | Numbers and facts first |
| Republican Government: Durruti Column moved from Cataluña to Aragón. | Durruti Column, Cataluña to Aragón. | A row never repeats its heading |
| Contested: queues here are paused, and the territory pays no income. *(in 10 places)* | Contested. No income, no building, no recruiting. *(once, on the place card)* | One fact, one place |
| How battles work *(nine paragraphs, 277 words)* | Six lines on a Rules page | Rules live in one place |

</div>

While ten places explain contested ground, the playtesters could not find what they needed: every side's score, what a building pays and when, what Sack does, that a move had been ordered, that the odds already count other units. The new card, forecast and Orders list are where those go.

The audit's full table has 40 lines with verdicts, a ten-rule voice guide and word budgets: a hint is 8 words or fewer, a refusal 6, a report line 12.

<div class="questions" data-idea="text"></div>

<!-- section:model -->
## Data model

Your instinct was right, and the news is good. The engine and the saved format are already uniform: one flat list of eight kinds of order. The mess is in the browser.

| In the browser today | Count |
|---|---|
| Separate collections the plan is split into | 7 |
| Actions that edit them | 20 |
| Ways to cancel | 5 |
| Ways to commit | 3 |
| Separate answers to "what can I do here?", none in the engine | 5 |
| View-model modules that read the plan, in four shapes | 47 |

The plan (what you ordered) and the cursor (what you are looking at) share one object, rebuilt by hand on every tap. That is where the likely bug above comes from. It is also why there are six order lists: each collection grew its own.

| # | Change | What it lets the interface do | Cost |
|---|---|---|---|
| 1 | **Split the plan from the cursor.** The plan is one list of keyed orders with one set, one clear and a history | One Orders list, one Remove, undo. The bug cannot happen | The planning state and the 25 files that read it; about 44 test files. No engine or save-format change |
| 2 | **A proposal before the plan.** The order being built lives in the cursor until it is given | The forecast card; the same flow for every order with a target | Needs 1 |
| 3 | **One engine query: what can be done here**, each action available or refused with a coded reason | One place card with one list of buttons and one greyed style. The computer player and the multiplayer host can use it too | New pure engine code and tests |
| 4 | **Targets as a view.** For each place, everything sent there and one estimate that names what it counts | One forecast, in place of odds drawn five ways | Mostly presentation |
| 5 | **Show defaults, save choices, add Hold** | Standing orders in the list; no End Turn warning | Adds an order kind: schema, validator, computer player, a balance check. This is a rule change |
| 6 | **Forces are derived**, never stored | One marker a side; a group move is one row and one undo | Presentation and map |
| 7 | **One subject** (place, force or unit) in place of four kinds of selection | One card for territories, aircraft and districts | Needs 1 |
| 8 | **Reasons attached to orders** ("waits 3 turns behind the mine") | Why-lines on rows; build finish turns; every side's score while planning | Small |

What stays: the engine's orders and its purity, territories and sub-territories as separate state, per-unit strength and morale, the train and truck fitting, hidden orders with public readiness.

Three ideas the review weighed and rejected: storing an explicit order for every unit (a timeout would leave holes), storing stacks in the engine (they change every turn), and merging territory with sub-territory in the engine (the rules really have two levels).

For multiplayer in Milestone 6: change 1 makes the browser's plan exactly what the host saves, change 3 moves plan-wide rules out of the browser, and change 5 lets the host tell "chose to hold" from "ran out of time".

<div class="questions" data-idea="model"></div>

<!-- section:scope -->
## The changes, and the order to make them

| Area | Change | Why |
|---|---|---|
| Layout | A one-line top bar: Funds, Men, Goal. A bottom bar: Map, Orders, Report, More, End turn | Header is 20% of the screen; icons have no words |
| Layout | One card: bottom half in portrait, docked right in landscape and on desktop | The half sheet shows 0 to 90 px of content today |
| Map | Territories are the targets; one marker a side; callouts for small provinces | 82% of targets too small; counters cover territories |
| Map | Districts as rows in the card; zoom by two buttons; layers and legend under More | One tap has four meanings |
| Orders | Card button, list, forecast, give. One Orders list with Remove | 20 patterns, 3 commit styles, 10 undo words |
| Orders | Standing orders shown; a Hold order in contested ground | Units attack by default, unseen |
| Report | Headline, every side's score, battles worst first, Next battle | Rivals' score hidden; 24 px symbols |
| Words | Cut and rewrite by the audit; one Rules page; one glossary; text for thumbs | 6,400 words; facts in 10 places |
| Model | Changes 1 to 8 above | Needed for the three patterns |
| Drawing | Build nothing that is hidden; remove layers that are off; one marker in place of many counters | 2,059 elements, half with no size |
| Desktop | The same parts, docked. Hover adds nothing a click doesn't give. Keyboard shortcuts stay | One game to learn, one to maintain |
| Tests | The rubric as automated checks on a phone viewport; the capture test repaired | So it can't slide back |

A sensible order, as revisions:

1. **Model.** Split the plan from the cursor; the one order list; the engine's "what can be done here". Nothing looks different yet. Fix the likely bug and the capture test.
2. **Shell and map.** Top bar, bottom bar, the card, markers, callouts. Phone and desktop together.
3. **Orders.** Target lists, the forecast, the Orders list, standing orders, End turn.
4. **Buying and flying.** Recruit, build and air through the same lists.
5. **Report and words.** The new report; the text audit applied; the Rules page.
6. **Playtest and measure.** The rubric run as tests; agents on a phone viewport; people.

<div class="questions" data-idea="scope"></div>

<!-- section:sources -->
## Sources and limits

Reports, in `project/milestones/milestone-4-ideation/research/` on the `m4-ideation` branch:

- `01-feature-index.md`: 43 features, 43 patterns, inconsistencies, what is built but unseen, phone findings.
- `02-text-audit.md`: inventory, the tells, 40 verdicts, duplication, missing text, voice guide.
- `03-data-model.md`: the model today, 12 symptoms traced, 8 proposals, what not to change.
- `04-older-adults-mobile.md`: 26 guidelines with sources, a rubric, where sources disagree.
- `05-strategy-games-mobile.md`: ten games, a pattern table, complaints; screenshots in `screens/` with `sources.md`.

**Not verified.**

- The likely bug is read from code, not reproduced.
- Pattern counts depend on how finely features are split; merging look-alikes still leaves about 30.
- Whether counters block a real finger as they blocked the scripted playtesters.
- Whether the playtester who thought the odds counted one group only misread them. The code does add other groups, but the first group is always previewed alone and the figure never says what it counts.
- The older-adult size studies, Apple's and Google's guidance, and six of the games looked for.
- The mockups are drawings. Nothing has been built or tried on a phone.

**Cost.** The five sub-agents used about 1.1 million tokens. That is more than I planned for, and my own use is on top of it.
