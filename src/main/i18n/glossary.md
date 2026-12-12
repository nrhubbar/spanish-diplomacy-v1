# Glossary

One word for each thing, in every catalog. Taken from the text audit (`project/milestones/milestone-4-ideation/research/02-text-audit.md`) and the owner's answers (U-22 to U-27). `src/test/i18n/catalogs.test.ts` checks the banned column.

## Things

| Say | Not | Notes |
|---|---|---|
| district | sub-territory, province, site | The parts of a territory. |
| territory | region, area | The places on the map. "Place" in running text is fine. |
| unit, units | army, armies, formation, counter, stack | A named unit keeps its own name ("Durruti Column"). |
| faction | side, player, power | In player text. The faction's own name comes from the scenario, with no article. |
| general | commander, leader | |
| aircraft | plane, squadron (unless in a unit's name) | Only in an era that has them. |
| treasury | balances, stock | What a faction holds. Resource names (Funds, Manpower) come from the scenario. |
| build, builds | queue, project, slot | "It starts after 2 other builds." |
| recruit, training | queue, slot | |
| dig in, dug in | entrench, works, fortify | "Dug in 2 (+4)" on a chip. "Trenches" only where the era has them. |
| attack, defence | strength, value, power | "attack 12, defence 23" in words; `12-23` on the map. |
| the odds | the column, the table | Written `≈ 2:1 · 25%`. The `≈` says the odds are a guide; say it nowhere else. |
| the die, the roll | d20, dice table | |
| fatigue, fatigued | tiredness, exhaustion (as a state) | A number: "fatigue 2". |
| demoralized | broken, routed, shaken (as a state) | "Shaken" is fine in a dispatch. |
| contested | disputed, shared | Ground more than one faction holds part of, or where units of factions that are not each other's guests stand. |
| Military Access | passage, safe passage, right of way | The treaty clause. The faction granted it may march through the giver's ground and stay there as a guest. |
| guest | visitor, ally inside | Units standing in another faction's ground under its Military Access: no battle, no contest. |
| crisis | standoff, dispute | Two factions in one place without Military Access between them, after a combined attack. Settled by Military Access or by one faction leaving; otherwise war. |
| Air Support, Patrol | support mission, CAP | Mission names, capitalised. |
| recon | reconnaissance, scouting | |
| turn | round, phase | |
| Order, Send, End | Submit, Confirm, OK | The main buttons: give the order, send the orders, end the turn. |
| Plan, Dig, Sack, Move, Support | | The one-word order buttons; the card's heading carries the longer name (Dig in, Sack general, Move or attack, Air Support). |
| Login, Logout | Sign in, Sign out | The button words for signing in and out; headings and sentences may say sign in. |
| Code, Grant, Notify, Silence, Understood | | One-word buttons: join with a code, grant Military Access, turn notifications on or off, acknowledge a notice. |

## Spelling and form

- British spelling: defence, colour, travelled, neighbouring, armour, manoeuvre. Keep the `-ize` the game already uses: demoralized, recognize.
- Numbers as digits, with the language's grouping (1,480). Signed modifiers with a true minus (`−2`) from `presentation/words/glyphs.ts` or `signed()`.
- Words for a thumb: tap, drag, pinch. Never click, hover, press or a key's name.
- Era words (Motor, Rail, lorries, aircraft) come from scenario data. Text shared by every scenario uses none of them: Europe 1805 has no aircraft, trucks or rail.

## Voice

A staff officer's note: say what is so, once, in short sentences.

- Reports are past tense ("Durruti Column, Cataluña to Aragón."). Orders are imperatives ("Fall back to ground you hold.").
- Numbers before words: `2:1 · 60%`, not "approximately two to one".
- No colon-and-clause, no semicolons: two short sentences. A colon after a label is fine ("Weather on turn 2: Meseta Rain.").
- A row never repeats its heading.
- Give the reason that applies, not the rule ("No trucks.", not the whole rule for Motor).
- Budgets: a hint is 8 words or fewer, a refusal 6, a report line 12.
- Dispatches are restrained: no gore, no triumph, no exclamation marks, no faction named in the line itself.
