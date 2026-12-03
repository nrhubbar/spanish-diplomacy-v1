# Milestone 4 Revision 2: tasks

Revision 2 fixes what the owner found playtesting Revision 1. It is amended into the Revision 1 commit, so Milestone 4 still ships as one commit on `main`. The owner will playtest it, then a Revision 3 follows.

**For this revision:** no Playwright runs (the owner said to skip them; Revision 3 brings the e2e specs back in line). Lint, typecheck and unit tests with coverage must still pass. No `npm run sim`. **No sub-agents of your own.** Budget for the whole revision: under 3M tokens.

Read `project/milestones/milestone-4-rev-1-tasks.md` section 1 for the design, `project/milestones/milestone-4-ideation/owner-answers.md`, and `project/milestones/milestone-4-rev-1-ui-guide.md` for how the screens work now. The owner's list below wins where it differs from either.

## The owner's playtest list (2026-12-01, verbatim)

> Subterritory names render while too far zoomed out making the screen feel busy in europe
>
> Clicking on an army stack should expand it to show all of the units and their nato markers. if they are selected for an order, they should glow. users should be able to simultaneously click the glowing icon in the map view or from the unit selector for the same effect.
>
> I am not a super fan of a grid of buttons, I prefer 1 button per row. Buttons should also have icons.
> I don't like how we've hidden unit selection behind a button. I think we can leverage a scroll with collapsable sections with different actions within them. Almost like an infinite scroll.
>
> Territory Info should look a little more skeumorphic/tabular. We don't need a real table, but the grid of data {two swords icon} 42 | {shield} 81 \n {icon of people standing} +21 | {icon of gold bars} - 0.2 etc. etc. etc. We should also show weather, and any die modifiers that territory has.
>
> Units View: each unit should have Nato Marker and more details button and effects
> Recruit View: Bring back queue view, ensure the page doesn't shift when doing an action, Nato Markers for each
> Build View: Queue View, Icons for each building, Sub-terrs collapseable sections/infinite scroll.
>
> Aircraft and generals are units and should be treated as such in the data model(as much as possible) and in the gameplay
> 1. Aircraft don't need a sub-menu behind "fly"
> 2. Aircraft need to be able to move to other territories with air fields. (e.g. some units have special rules about what buildings need to be in a territory for it to move there).
> 3. Generals should come back automatically, if a general dies in battle (because its a unit), that player should get a new general spawned in its capital. Each player should have 3-12 playable generals in the queue.
>
> Funds: Remove "Now", needs "X", clicking on a territory should take me there.
> Turn: instead of "Turn: ##", it should be "## · Early March YYYY" where the date matches the game's time frame and "simulated turn time" or how long a turn simulates (e.g. 2wks so Early/Late MonthName; or 3mos so Winter, Spring, Summer, Autumn; etc.)
>
> Bring back total death count, perhaps behind clicking on turn. We should also hide "Goal" in clicking the turn. That way we can add a "see other players" button in the top nav. (this is a bad name)
>
> Invade view should use the collpasing section per territory UX we talked about earlier.
>
> "Plan Turn 1" -> "Start Planning"
> Make End Turn -> Send Orders confirmation: configurable so I can disable it.
>
> the desktop map view, the top and bottom nav make the app feel very sparse. How about we shrink the cards in the top nav and justify them to the left, and then move the "... more" in the bottom nav to the top right as "Menu"

## How it is read

- **The card becomes one scroll of collapsible sections**, replacing the button grid and the hidden Choose units. For your own place, in order: the place's facts (the tabular grid), **Units** (open by default: every unit as a row with its NATO marker, a tick that selects it for the next order, a details button that opens its effects), **Orders** (one button per row, each with an icon, applying to the ticked units), **Recruit** (the list, its training queue, NATO markers), **Build** (a section per district, the build queue, an icon per building), **Aircraft** and **Generals** as units in the Units section with their own order rows. For an enemy or contested place: the facts, the enemy forces, and **Invade** as a section per territory that can send forces, each collapsible, with its units ticked and the combined forecast on top.
- **Selection is shared.** The units ticked in the card are the units glowing on the map. Tapping a marker on the map opens that place's card (as now) and expands the stack on the map into its units, each with its NATO marker; tapping a unit icon on the map ticks or unticks it, the same as its row in the card.
- **The facts grid**: two columns of icon and value, like a printed data card: attack, defence, men, funds income, works (dug-in level), weather, and each die modifier that applies there (barricades, river, mountain, fortifications), with their values. Icons, not words, with an accessible name each.
- **Buttons**: one per row, full width, icon then word, everywhere (card actions, More, settings, forecast).
- **Aircraft and generals are units.** Missions are offered directly as order rows (Patrol, Ground support, Raid, Recon), no Fly sub-menu. Aircraft can move (rebase) to another territory that has an airfield; this is a data rule (a unit type may require buildings in the destination for a move), not code about aircraft. A general who dies comes back: the next general on the roster appears at the side's capital the next turn; every side has between 3 and 12 generals on its roster in both scenarios.
- **Top bar**: the turn chip reads "1 · Late July 1936", from the scenario's calendar (half-month turns: Early/Late Month; quarter turns: Winter, Spring, Summer, Autumn; whatever the data says). Tapping it opens a panel with the casualties so far and your goal. Goal leaves the top bar; in its place a **Sides** button (every side's standing toward the win). On desktop the chips shrink and sit left; **Menu** (what More was) moves to the top right; the bottom bar loses More.
- **Funds detail**: no "now", a close button, and each territory row opens that place.
- **Results**: "Plan turn N" becomes "Start planning".
- **End turn**: a setting, "Review orders before sending" (on by default). Off: End turn sends at once.
- **Europe**: district names show only when zoomed in far enough to read them without crowding.

## Workstreams

| Worker | Owns |
|---|---|
| `r2-units` | Engine, AI and data: aircraft missions as direct actions in `engine/actions`, the building-required move rule in the schema and engine with its AI path, general respawn and rosters of 3 to 12, the calendar label function |
| `r2-card` | The card as a scroll of sections: facts grid, Units with NATO markers and details, Orders as rows with icons, Invade sections, Choose units removed, shared selection in the cursor; one-button-per-row and icons everywhere |
| `r2-buy` | The Recruit and Build sections: training and build queues, no layout shift, NATO markers, an icon per building, a section per district |
| `r2-shell` | The map (stack expansion with NATO markers and glow, district-name zoom threshold), the top bar (turn chip and panel, Sides, desktop layout, Menu), Funds detail, Start planning, the review-orders setting |

Base branch: `m4r2` (from the Revision 1 commit `3b133f5`). Each worker in `../spanish-diplomacy-v1-m4r2-<name>` on `m4r2-<name>`. Strings go in the catalogs; the English-literal lint rule is an error.
