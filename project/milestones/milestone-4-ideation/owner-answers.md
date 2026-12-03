# Owner answers to the Milestone 4 UX plan (2026-11-30)

Answered 35 of 36 on the plan page. "Lets go ahead and start on Mileston 4 Revision 1. Remember revisions are our attempt to implement the whole milestone at production quality. ... Don't run any simulations unless I ask for them. We should keep m4r1 around 3M Tokens. ... I will play test at the end. We should be 95% confdent that the resulting single commit for m4r1 will pass our CI/CD checks so we can push it after playtesting."

| # | Answer | Note |
|---|---|---|
| U-1 orientation | A. Portrait first; landscape also works | |
| U-2 tap size | **B. 56 px everywhere, 64 px for main buttons** | |
| U-3 text | A. 16 px body; 14 px bold for small labels; nothing smaller | |
| U-4 size setting | A. Standard and Large, for text and buttons together | |
| U-5 three patterns | A. Yes; a feature that can't fit is redesigned or cut | "I do want to ensure we keep the invasion screen, though it needs an upgrade, as this is a very common case." |
| U-6 bottom bar | A. Map, Orders, Report, More, and End turn | |
| U-7 nothing selected | **C. Nothing: the map fills the screen until a tap** | |
| U-8 long-press | A. Gone on touch; right-click on desktop opens the same place card | |
| U-9 what may go | *Unanswered* | Read as the recommended set: Production tab, tapping districts on the map, pane drag and sheet handle, casualty and readiness chips in the header |
| U-10 map taps | A. Territories only; markers are not separate targets; units are picked in the card | |
| U-11 markers | A. For each side: units and attack-defence, as in ×5 12-23 | |
| U-12 small provinces | Markers set out to sea, joined by a line | "Zooming in should naturally move the marker into the territory. We should support zooming in far enough to fit the marker into the smallest territory." |
| U-13 zoom | A, without buttons | "No buttons. Maps naturally invite zoom by pinch." |
| U-14 districts | A. Rows in the place card, asked for only when a build or raid could go to more than one | |
| U-15 committing | A. A forecast with Give the order for anything with a target or a loss; one tap for the rest; Remove undoes any | |
| U-16 contested default | **B. Attack as now, shown in the list; no Hold order** | |
| U-17 idle units | A. Listed in Orders under Everyone else; no warning dialog | |
| U-18 ending the turn | A. End turn opens the Orders list; Send orders is its last button | |
| U-19 odds | **B. As now: ≈ 1:1 · 15%** | |
| U-20 which units | A. All of that side's units in the place, unless Choose units is opened | |
| U-21 routes | A. The game picks the best; the row says how; a Change route row only when there is a real choice | |
| U-22 cutting text | A. Follow the audit | |
| U-23 voice | A. A staff officer's note | "I do like the flair of text that comes with the battle outcome summary, and wouldn't mind having more variety their for each of the outcomes." |
| U-24 sub-territory | A. District | |
| U-25 strength | A. 12-23 on the map; attack 12, defence 23 in words on the card | |
| U-26 text in code | **C. A full translation framework now** | |
| U-27 learning | A. The still-to-do list and a six-line Rules page | |
| U-28 plan split | A. Yes, first | |
| U-29 actions query | A. One engine query with coded reasons | |
| U-30 Hold on the wire | A | Moot: U-16 chose no Hold order |
| U-31 bug on main | A. Reproduce with a test, fix on main now | Done: `1c4b10f` on main, not pushed |
| U-32 order of work | A. Model, shell and map, orders, buying and flying, report and words | |
| U-33 desktop | A. The same parts, in step | |
| U-34 testing | **Unit tests only** | Read as: no new kinds of testing. The existing Playwright specs run in CI and are rewritten for the new interface |
| U-35 1805 | **B. Both must pass the rubric** | "Also, please see if you can find a summary of the 1805 implementation, there are some more things that need to be configured. Like color scheme of the whole UI, there should be no mention of Motor or Rail in the older versions, etc." |
| U-36 drawing budgets | A. Budgets, tested | "Don't go overboard on the testing here, we can often time box ourselves in a corner with fake SLOs." |

## How the conflicts are read

- **U-7 and U-27.** The map fills the screen with nothing selected, so the still-to-do rows sit at the top of the Orders list, and the Orders button carries a count.
- **U-13.** No zoom buttons on any screen. Pinch on touch; wheel, trackpad and the keyboard on desktop. The trade-off: WCAG 2.5.1 asks for a single-pointer way to zoom. Recorded, not acted on.
- **U-16 and U-30.** No new order kind and no change to the command schema in this milestone.
- **The published mockups** drew zoom buttons, a still-to-do card, "1 chance in 7" and 48 px targets. The answers above win where they differ.
