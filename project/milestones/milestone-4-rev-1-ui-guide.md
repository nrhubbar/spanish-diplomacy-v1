# Milestone 4 Revision 1: the order flows, by role and name

Workstream `orders`, for the worker who rewrites the e2e specs (`e2e`). Every step below is proved by `src/test/orders/cards.test.tsx`; copy its locators. Names are the English catalog's (`src/main/i18n/en/card.ts`, `orders.ts`, `feedback.ts`).

## Landmarks

| What | Role and name |
|---|---|
| The map | `application`, name ends "map" |
| A place on the map | `.map-region[data-territory-id="<id>"]` (role `button`); a tap (click, or focus and Enter) opens its card. Markers are part of their place. |
| The card host | `complementary` (one at a time); its title is a `heading`; Close is `button` "Close"; the back link is a `button` named after the card it returns to ("Madrid", "Back") |
| Bottom bar | `navigation` named after the side ("Republican Government"): `button`s "Map", "Orders" (reads "Orders 3" with orders given), "Report", "More", "End turn" |
| Feedback | `status` inside the card ("5 units ordered to Castilla y León.", "5 units dig in.", or the refusal) |
| Numbered pins | `.pin-layer .target-pin[data-territory-id]`, `aria-hidden`; the text is the same number as the row's `.pick-number` |

No long-press, no hover-only facts, no dialog. A greyed button or row has `aria-disabled="true"` and says its reason inside its own text. In contested ground the actions ruled out by the contested line (Move or attack, Dig in, Recruit, Build, Replenish) are not shown at all.

## 1. The place card

1. Tap a place. Card: heading "Madrid"; facts line "Yours · Pays … a turn" (or "Held by …", "You hold 3 of 8 districts"); contested places add "Contested. No income, no building, no recruiting."
2. `list` "Your forces": "5 units · attack 12 · defence 23", other sides as "Northern Insurgent Command: 2 units · …".
3. "5 units picked" and `button` "Choose units" (`aria-expanded`). Opened: `list` "Choose units" of toggle `button`s (`aria-pressed`), then `button` "All" and `button` "Done".
4. "Standing order: dig in" ("… keep attacking" in contested ground, "… rest" when all are demoralized).
5. Orders given here: `list` "Orders here", each row with `button` "Remove <row title>".
6. Actions: main `button`s first ("Move or attack", "Withdraw", "Invade", "Dig in", "Recruit", "Build"), then `button` "More…" (`aria-expanded`) for "Replenish", "Reinforce", "Disband"; "Fewer" folds them.
7. `list` "Aircraft and generals": a `button` per aircraft or general (its name), opening its own card.

## 2. Move or attack

1. Place card → `button` "Move or attack".
2. Card heading "Move from Madrid"; `list` "Move from Madrid" of row `button`s, numbered, each "Castilla y León / Attack / ≈ 1:1 · 15%", "Aragón / Join the fight · by rail", "Valencia / Yours · by rail". Refused rows are greyed with their reason.
3. Tap a row, or tap the place on the map: forecast heading "Attack Castilla y León", the odds, "5 units from Madrid", "2 already ordered from Toledo", "Attacking tires them: fatigue +1.", "Madrid is left with no garrison." `button` "Change route" only when there is a real choice (opens `list` "Change route").
4. `button` "Give the order" (main) commits; `button` "Choose somewhere else" goes back to the list. A tap on the map elsewhere leaves the list as it is.
5. After Give the order: the place card again, `status` "5 units ordered to Castilla y León.", the row "Madrid to Castilla y León" with `button` "Remove Madrid to Castilla y León".

Withdraw (contested ground) is the same: `button` "Withdraw", list "Withdraw from Asturias", forecast "Fall back to Cantabria".

## 3. Invade and Reinforce

1. Tap an enemy or contested place → `button` "Invade" (own place: "More…" → "Reinforce").
2. Heading "Invade Castilla y León": the combined forecast on top, then `list` "Your forces", a row per force "From Cantabria / 1 unit · attack 4 · defence 6 · by rail" with `button` "Add Cantabria" / "Remove Cantabria" (`aria-pressed`). An added force shows `button` "Choose units" with its own `list` "Choose units". A tap on a force's place on the map adds or removes it.
3. `button` "Give the order" (`aria-disabled` until a force is added) sends them all; the card returns to the place, with "Cantabria to Castilla y León" and its Remove.

## 4. Recruit and Build

- Recruit: place card → `button` "Recruit" → heading "Recruit in Madrid"; rows "Infantry regiment · 4-6 / 6 Funds, 1k Manpower, 700 men · 2 turns" with `button` "One fewer Infantry regiment", `status` "N ordered", `button` "One more Infantry regiment". What needs a building is one row "Needs a Barracks / Artillery group, …". Each + or − is an order at once.
- Build: `button` "Build" → heading "Build in Madrid"; a `heading` per district only when there are several; rows with `button` "Add <project>" ("… · ready on turn 4"); this turn's own as "Ordered this turn" with `button` "Remove <project>"; earlier work as "Under way: …".

## 5. Dig in, Replenish, Disband, Sack

- `button` "Dig in": one tap; `status` "5 units dig in."; the place leaves Still to do.
- "More…" → `button` "Replenish": one tap (greyed with its reason when nothing can be paid).
- "More…" → `button` "Disband": forecast "Disband 1 unit", "No refund.", "Upkeep saved: …", "Cantabria is left with no garrison."; `button` "Give the order".
- A general's row → his card → `button` "Sack general": forecast "Sack …", "He goes at the end of the turn.", "A new general arrives the turn after."; `button` "Give the order".

## 6. Fly (Spain only; Europe 1805 has no aircraft)

1. Place card → the aircraft's row → its card ("Fighter squadron at Madrid") → `button` "Fly".
2. `list` "Fly": `button`s "Patrol", "Ground Support", "Raid", "Recon" (those the type flies), each with a hint.
3. A mission → heading and `list` named after it ("Patrol"); rows by place, numbered as the pins. A raid's rows are territories ("… · 9 districts"); one with several districts opens heading "Which district?" and its district rows.
4. Forecast "Patrol over Madrid" / "Ground Support over …" (with the attack's odds) / "Raid over Burgos, Castilla y León" (anti-air, fighters, the chances); `button` "Give the order".

## 7. The Orders list and ending the turn

1. Bottom bar `button` "Orders", or "End turn": card heading "Orders".
2. `list` "Still to do": `button`s such as "Madrid: 4 units, no orders", "31 Funds, 7k Manpower unspent", "Hispano-Nieuport Ni-52 Fighters on the ground at Madrid", and first, when it applies, "… short next turn. Units will lose men." A row opens its place's (or aircraft's) card. Places told to Dig in leave it.
3. Or "No orders yet. Tap a place."; else a `heading` and `list` per kind: "Moves and attacks", "Falling back", "Aircraft and generals", "Replenish", "Disband", "Recruits", "Builds"; a group move is one row with `button` "Remove <title>".
4. `list` "Everyone else": "7 units dig in: Cantabria, …", "6 units keep attacking: Asturias, …".
5. `button` "Send orders" (main, in the card's footer) ends the turn. There is no warning dialog.

## Both scenarios

Europe 1805: the same flows with its own colours and words; routes read "by sail" and "by ride"; no aircraft rows, no Fly.
