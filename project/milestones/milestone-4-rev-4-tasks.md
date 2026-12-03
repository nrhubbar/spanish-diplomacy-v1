# Milestone 4 Revision 4: tasks

Revision 4 fixes what the owner found playtesting Revision 3, and closes Milestone 4. It is amended into the single Milestone 4 commit on top of `1c4b10f`, which then goes to `main` with refreshed visual baselines.

**For this revision:** lint 0 errors, typecheck, unit tests with coverage, `spec:check`, build and budgets must pass; the Playwright specs are updated at the end. **No `npm run sim`** (owner: "no SIMs"). No sub-agents of your own. Owner's answers to the Revision 4 questions: `project/milestones/milestone-4-rev-4-ideation/` (question page and mockups).

**Space on a phone (owner):** the detail pane shows about 4.5 rows on most phones, about 3.75 at the Large text setting. Every layout choice below is judged against that: no dead space, nothing squeezed, buttons still at full tap size.

## The owner's playtest list (2026-12-02, verbatim)

> 1. Ground support, I can't click map
> 2. Start menu and scenario menu, the buttons should be full width-ish. Not sized to the text of the button
> 3. Don't make the user scroll to the bottom to start the game, esp. with napoleon's 100m scenarios
> 4. I don't like the 2 independent collapseable sections the user has to navigate to give a unit an order. We need to rethink this UX: we need to easily support giving multiple units the same order AND giving multiple orders to the units of a territory. I like everything else about the territoty info pane, especially the build CX
> 5. Something is breaking being able to click on a territory on the map to bring up its info pane
> 6. In the unit list, we just need to show the Nato Marker on the list, not the full detailed card.Also it seems like we haven't fully tablurized the unit's details
> 7. we should show who the attacker and defender are. Also, these changes messed up the balance for the Serbs in the 1805 scenario, can we give them some more buffs. I'd like that to be 50/50 or close to historical, right now its <5% for serbs to win
> 8. Enemy forces should start collapsed. And the Invasion should be a collapseble section, containing collapsed and tabbed out territory names of where we can call units from for the invasion. similar to the building CX.

## Owner's choices

| Item | Choice |
|---|---|
| 4 | **C1:** one section, **Units**, with the place's units grouped under the order each has ("Attack Aragón · 2", "Dig in · 1"), and a **No order yet** group first. Tick units in No order yet, then pick the order from the rows under them (Tick all there). Each unit has a **swap** button that moves it to No order yet, ticked, to re-order it; dragging a unit onto another group also moves it. Each order group has Remove. Replaces the separate Units and Orders folds. |
| 6 | Unit list rows: NATO marker, name, attack-defence (plus tick, swap, details). Not squeezed, full-size buttons, no dead space. |
| 6, R4-5 | Unit details: **one table**, looking like the place's facts grid: icon and number, the same icons; die effects attacking and defending with die chips. |
| 8 | As drawn: Enemy forces closed with totals in the heading; Invade a section with the odds on top, then one closed, indented section per sending place (like Build's districts), On the die, Give the order. |
| 7 | Attacker and defender shown **both ways**: an Attacker/Defender badge on each side's row in the forces table and the report's battle rows, a banner on a contested place's card ("Serbian Rising attacks, Ottoman Empire defends, since turn 1"), and the map marker of a contested place reads attacker → defender. |
| 7, Serbia | **Close to history, no sims:** the rising holds out, usually takes Belgrade within about the first year, and the Ottomans need a real effort to retake it. Tune data only, by reasoning from the battle maths. |
| 2, 3 | **A:** full-width buttons on Start and Setup; Setup keeps a card per side, with Back and "Start as {side}" in a bar that never scrolls away. |
| 1, 5 | Bugs: reproduce each with a failing test, then fix. |

## Workstreams

| Worker | Owns |
|---|---|
| `r4-card` | Items 4, 6, 8, R4-5 and the card side of 7 (forces table badges, banner) |
| `r4-fixes` | Items 1, 5 (bugs), 2, 3 (Start, Setup), the map and report side of 7, and the Serbian data |
| `r4-e2e` (last) | Playwright specs and captures for the new screens; then the visual baselines are rendered by CI's workflow |

Base branch `m4r4` (from `479c7c2`). Worktrees `../spanish-diplomacy-v1-m4r4-<name>` on `m4r4-<name>`.
