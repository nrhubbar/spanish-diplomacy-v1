# Balance report: Milestone 5 Revision 1, card `balance-tables`

Static pass only. No simulator run was made, and none was needed to write this. Every number below is arithmetic on the shipped scenario data, from the tests in `src/test/balance/`; `node scripts/audit-prices.mjs` prints the same tables (`prices`, `cross`, `pace`, `trust` as an argument for one section). The owner's simulator plan is `project/milestones/milestone-5-sim-plan.md`.

## 1. What I changed

Five prices in the Europe 1805 files, all for one reason: the price table's `recruit-slots` row says one slot is worth 1 Funds a turn, and the engine gives the extra Recruit order in **each territory the effect names** (`manifest/effects.ts`, `extra` for every territory in `territoryIds`). The content tests' price helper counted one slot however many territories were named, so these items were underpriced by the number of territories. The Spain test already did it right (that is why `regional-armies`, 2 territories, was priced 10). I fixed the helpers in `src/test/manifest/content/support.ts` and `europe1805b/c/d.test.ts` (one line each) and the data:

| Item | Side | Territories | Old price | New price | Reason |
|---|---|---|---|---|---|
| `ottoman-empire-trust-the-pashas` | Ottoman Empire | 3 | 5 | 14 | table: 3 x 1 x 4.5 = 13.5 |
| `ottoman-empire-tax-leases` | Ottoman Empire | 3 | 5 | 14 | same |
| `sweden-enlisted-regiments` | Sweden | 2 | 5 | 9 | table: 2 x 4.5 |
| `barbary-regencies-open-trade` | Barbary Regencies | 2, +2 each | 9 | 18 | table: 4 x 4.5 |
| `rivalry-command-of-sound` (contested, Denmark and Norway or Sweden) | both | 2, plus a +2 defence roll | 7 | 11 | table: 9 for the slots plus 2 for the defence |

The item notes were updated with the new price. `npm run manifest:build:1805` was rerun (drift test clean). `golden.json` and `goldenTreaties.json` did **not** change: no turn-1 purchase involves these items. Spain 1936 data did not change.

Added: `src/test/balance/` (price audit, cross-side check, pace, trust and trade arithmetic), `scripts/audit-prices.mjs`. The old `support.ts` helper is still the one source for the table's inputs; the audit calls it.

If you disagree with the slot arithmetic, undo is: the five `funds` values above and the helper lines. The doubt I have is that a slot in a poor territory is worth less than 1 Funds a turn. Nothing in the table knows that, so I followed the table.

## 2. Price audit (every item, both scenarios)

`suggestedPrice` recomputed for all 52 Spain 1936 and all 422 Europe 1805 items from their effects (grants at full worth, the content cards' shared input assumptions), tolerance 30%.

| | Items | Within 10% | 10% to 30% | Outside 30% |
|---|---|---|---|---|
| Spain 1936 | 52 | 51 | 1 (`regional-armies`, 10 against 9, over) | 0 |
| Europe 1805 | 422 | 410 | 12 (all under, below) | 0 (five were outside; fixed, section 1) |

**Under the table but inside the tolerance (left alone, for you to decide):** ten `grant-stock` items and two aid grants are priced at 71% to 77% of what they give: `hesse-lend-to-princes` 10 for 14, `hesse-soldier-trade` 12 for 16, `saxony-porcelain` 6 for 8, `saxony-mines` 12 for 16, `switzerland-capitulation` 10 for 14, `switzerland-bern-treasury` 6 for 8, `switzerland-zurich-merchants` 12 for 16, `papal-states-church-dues` 6 for 8, `papal-states-cardinals-loans` 12 for 16, `papal-states-volunteers` 3 for 4, `naples-allied-landing` 24 for 32 and `serbia-appeal-to-russia` 17 for 22 (the aid ones say the roll can send a unit short). Each note gives a reason ("the stock must first be made"). Decision 19 says grants are priced at full worth; these are one-shots, so the gain is 2 to 8 Funds each, not an engine. **Recommendation:** raise them to the table (a one-line rule: the 12 prices above are the table's), or keep and call it the "tied-up money" discount. The table does not have that discount, so the helper is right and the data is the exception.

**Class of items where the helper's assumption is shaky (not changed):**
- `recruit-slots`: 1 Funds a turn per slot, in every territory named. A slot only earns where the side recruits. Ottoman provinces and Barbary ports probably earn less. This is a guess, not an engine fact.
- `replenish-discount` (6 Funds a turn of replenishing for everyone), `cost-modifier` (half the units bought each turn), `battle-grade-modifier` (110 Funds of army, 20% of attacks): all assume a middling side. France spends many times Sardinia's 0.5 Funds a turn. The table prices an effect the same for every side; the payback rule would price it by what it returns to that side. This is the root of the starved and flooded sides in section 4.

## 3. Cross-side consistency

Items grouped by their full effect (kind, target, size; territories counted, not named). Only three groups hold more than one item at a different price by over 15%, and every cheaper member's note states the reason (the test requires "lowered", "set at" or "hand adjustment"):

| Effect | Items and prices | Gap | Reason in note |
|---|---|---|---|
| 2 light infantry granted | `ottoman-empire-ali-pasha-troops` 22, `serbia-appeal-to-russia` 17 | 29% | aid roll, -25% |
| 2 line infantry granted | `batavian-republic-french-aid` 32, `naples-allied-landing` 24 | 33% | aid roll, -25% |
| Stock of 8 Funds | `barbary-regencies-prize-cargoes` 8; `saxony-porcelain`, `switzerland-bern-treasury`, `papal-states-church-dues` 6 | 33% | "stock must first be made" |

I did not change them; if you raise the grants to the table (section 2) all three groups close. Shared items: each of the 9 common and 4 contested Spain items, the 6 Europe `common-*` items and the 11 `rivalry-*` items is one record with one cost, so every side that can take it pays the same (tested). No two common or contested items share a name. Same name, different effect (not a price fault, but a player will notice): Armed Neutrality (Prussia, Denmark and Norway, Hesse, Switzerland: four different effects, 3 to 10 Funds), Alliance with France (Bavaria, Swabian Electorates: different) and Army Reform (Spain and Batavia the same, Papal States different). Worth a rename pass by a content card.

## 4. Affordability and pace, statically

Method (`src/test/balance/pace.ts`): stock and income straight from the start position with the engine's own `incomeFor` (a territory pays only to the side that holds it whole, so contested ground pays nobody). The side's computer plan is walked turn by turn: an item starts when a slot is free, its earlier items have landed, its turn gate is open and the budget covers both prices. "All" means the Manifest may spend every Fund and Manpower the side has; "40%" means it spends 40% (the computer plans the Manifest **last**, after Recruit and Build, so 40% is a kind guess, not a measured number). Income is the start income held flat for 30 turns; real income moves with conquest and with upkeep, so these are bounds, not forecasts. One slot all game; a second slot (10 Funds) is reported separately.


## spanish-civil-war-1936: 10 territories win

| Side | Stock F/M | Income F/M a turn | First 1 item: cost, turn (all / 40%) | First 3 | First 5 | Plan: items, cost F/M, slot time | Plan cost / 30-turn Funds | Items landed by turn 30 (all / 40% / 2 slots) | Flag |
|---|---|---|---|---|---|---|---|---|---|
| republic | 40F/10M | 21.8F/16.2M (whole: 42.8F/21.6M) | 4F/0M, t1/1 | 15F/0M, t1/1 | 22F/0M, t1/2 | 15 items, 86F/9M, slot time 29 | 0.13 | 15 / 15 / 15 |  |
| north | 15F/10M | 9.0F/11.4M (whole: 16.5F/15.0M) | 6F/0M, t1/1 | 20F/0M, t2/5 | 31F/2M, t3/8 | 15 items, 90F/9M, slot time 30 | 0.33 | 14 / 14 / 15 |  |
| south | 15F/5M | 1.5F/0.0M (whole: 12.0F/7.2M) | 16F/4M, t2/never | 27F/4M, t9/never | 49F/10M, tnever/never | 14 items, 107F/16M, slot time 29 | 1.83 | 10 / 5 / 9 | STARVED |

## third-coalition-1805: 42 territories win

| Side | Stock F/M | Income F/M a turn | First 1 item: cost, turn (all / 40%) | First 3 | First 5 | Plan: items, cost F/M, slot time | Plan cost / 30-turn Funds | Items landed by turn 30 (all / 40% / 2 slots) | Flag |
|---|---|---|---|---|---|---|---|---|---|
| france | 60F/24M | 45.0F/14.8M | 5F/0M, t1/1 | 19F/0M, t1/1 | 35F/0M, t1/2 | 16 items, 144F/24M, slot time 29 | 0.11 | 16 / 16 / 16 | flooded |
| united-kingdom | 80F/10M | 21.5F/4.5M | 3F/0M, t1/1 | 15F/0M, t1/1 | 33F/9M, t1/4 | 16 items, 94F/29M, slot time 25 | 0.13 | 16 / 16 / 16 |  |
| prussia | 50F/18M | 18.5F/7.5M | 3F/0M, t1/1 | 19F/0M, t1/1 | 29F/0M, t1/3 | 16 items, 144F/22M, slot time 32 | 0.25 | 14 / 14 / 16 |  |
| russia | 55F/26M | 29.5F/18.5M | 8F/4M, t1/1 | 20F/4M, t1/1 | 29F/4M, t1/2 | 16 items, 134F/22M, slot time 29 | 0.15 | 16 / 16 / 16 |  |
| austria | 50F/20M | 28.5F/15.0M | 4F/0M, t1/1 | 16F/3M, t1/1 | 50F/13M, t1/4 | 16 items, 146F/34M, slot time 29 | 0.17 | 16 / 16 / 16 |  |
| ottoman-empire | 40F/18M | 22.5F/14.5M (whole: 23.0F/15.3M) | 10F/0M, t1/1 | 19F/0M, t1/2 | 33F/0M, t1/3 | 14 items, 118F/20M, slot time 27 | 0.17 | 14 / 14 / 14 |  |
| spain | 25F/10M | 18.5F/6.0M | 16F/0M, t1/2 | 25F/0M, t1/4 | 40F/0M, t2/6 | 14 items, 118F/23M, slot time 30 | 0.21 | 13 / 13 / 14 |  |
| portugal | 15F/5M | 5.0F/1.5M | 4F/0M, t1/1 | 28F/9M, t4/13 | 40F/9M, t6/18 | 13 items, 100F/19M, slot time 27 | 0.63 | 13 / 9 / 13 | STARVED |
| batavian-republic | 20F/4M | 4.0F/1.0M | 6F/0M, t1/1 | 15F/0M, t1/6 | 28F/6M, t3/14 | 14 items, 109F/22M, slot time 25 | 0.80 | 14 / 9 / 14 | STARVED |
| denmark-norway | 18F/6M | 9.0F/2.0M | 6F/0M, t1/1 | 21F/6M, t2/6 | 34F/6M, t3/9 | 13 items, 93F/19M, slot time 25 | 0.33 | 13 / 13 / 13 |  |
| sweden | 18F/6M | 9.0F/3.5M | 7F/0M, t1/1 | 21F/6M, t2/5 | 38F/9M, t4/10 | 14 items, 122F/23M, slot time 29 | 0.44 | 14 / 12 / 14 |  |
| bavaria | 18F/6M | 4.0F/2.0M | 5F/0M, t1/1 | 17F/0M, t1/8 | 24F/0M, t3/12 | 14 items, 100F/31M, slot time 29 | 0.75 | 14 / 9 / 14 | STARVED |
| swabian-electorates | 12F/4M | 2.0F/1.3M | 2F/0M, t1/1 | 15F/0M, t3/14 | 20F/0M, t5/20 | 14 items, 97F/34M, slot time 31 | 1.39 | 11 / 6 / 10 | STARVED |
| hesse | 14F/4M | 2.5F/1.0M | 7F/0M, t1/3 | 22F/0M, t5/18 | 31F/0M, t8/27 | 15 items, 105F/22M, slot time 32 | 1.21 | 13 / 6 / 11 | STARVED |
| saxony | 16F/5M | 4.5F/1.5M | 5F/0M, t1/1 | 14F/0M, t1/6 | 25F/0M, t3/12 | 14 items, 101F/11M, slot time 30 | 0.69 | 13 / 10 / 14 | STARVED |
| switzerland | 10F/4M | 2.5F/0.8M | 5F/0M, t1/2 | 12F/0M, t2/9 | 28F/10M, t9/29 | 14 items, 92F/23M, slot time 30 | 1.12 | 12 / 6 / 12 | STARVED |
| papal-states | 12F/3M | 2.5F/0.8M | 4F/0M, t1/1 | 11F/0M, t1/8 | 24F/10M, t11/31 | 14 items, 82F/18M, slot time 25 | 0.97 | 13 / 8 / 12 | STARVED |
| naples | 16F/6M | 5.5F/2.3M | 5F/0M, t1/1 | 19F/0M, t2/7 | 38F/0M, t5/16 | 15 items, 115F/5M, slot time 24 | 0.66 | 15 / 11 / 15 | STARVED |
| sardinia | 8F/2M | 0.5F/0.5M | 8F/3M, t3/25 | 20F/3M, t25/85 | 31F/3M, t47/never | 15 items, 107F/5M, slot time 24 | 4.76 | 5 / 3 / 3 | STARVED |
| barbary-regencies | 14F/5M | 2.0F/1.8M | 5F/0M, t1/1 | 14F/0M, t1/12 | 37F/0M, t13/41 | 15 items, 114F/5M, slot time 24 | 1.58 | 12 / 7 / 11 | STARVED |
| morocco | 10F/4M | 1.0F/1.3M | 11F/0M, t2/19 | 34F/0M, t25/76 | 47F/0M, t38/never | 15 items, 124F/8M, slot time 25 | 3.18 | 8 / 3 / 6 | STARVED |
| serbia | 24F/30M | 0.0F/0.0M (whole: 0.0F/0.5M) | 3F/2M, t1/1 | 10F/13M, t1/never | 12F/15M, t1/never | 15 items, 67F/44M, slot time 22 | 2.79 | 9 / 5 / 6 | STARVED |

Reading the tables:
- **No side lacks a starting item.** Every side can afford its cheapest item and its first plan item on turn 1 or 2, except Sardinia (first plan item turn 3 with all money) and Morocco (turn 2). The owner's worry holds for the South in Spain, but only partly: the South starts with 15 Funds and 5 Manpower and **no Manpower income at all** (2 small territories whole; Andalucía and the Balearics, where most of its ground lies, are contested and pay nobody). Airlift is 16 Funds + 4 Manpower, so it is affordable on turn 2 if the South spends everything, and never at 40% because 40% of 5 Manpower is 2. Condor Legion (16F+3M, contested) is the same story; International Brigades is the Republic's item and is no problem there. The South's plan costs 107 Funds, 16 Manpower: 1.8 times all the Funds it can earn in 30 turns **at the starting income**. If it takes Andalucía whole it would have 12 Funds and 7.2 Manpower a turn (the "whole" figure), and the picture reverses. So the South's whole Manifest rests on winning the contested ground early. Not changed; this is a design fact to confirm.
- **Starved (plan costs 60% or more of everything the side earns in 30 turns):** the South, and in Europe thirteen sides: Portugal, Batavian Republic, Bavaria, Swabian Electorates, Hesse, Saxony, Switzerland, Papal States, Naples, Sardinia, Barbary Regencies, Morocco, Serbia. Nine of the fourteen have a plan costing about as much or more than their whole 30-turn income (ratio of 0.97 or higher); Sardinia (0.5 Funds a turn, plan 107), Morocco (1.0, plan 124) and Serbia (0 Funds a turn, plan 67) cannot finish it in a game at any spend. If a side puts 40% of its money into the Manifest, the table shows what that buys by turn 30: Sardinia 3 items, Morocco 3, Serbia 5, the South 5, Swabian Electorates, Hesse and Switzerland 6, against 14 to 16 for the rich sides. That fits the proposal's "No faction finishes its tree", but not its "10 to 12 items in 30 turns": the plans of the poorest sides cannot be followed past a third of the way.
- **Flooded:** France (plan is 11% of its 30-turn Funds; completes in 30 turns with one slot, 17 with two), and near it the Republic (13%), United Kingdom (13%). Russia, Austria, the Ottomans are about 15% to 17%. The proposal's "about 15% of the game" payback is true for them and for no one else.
- **Manpower:** no single item costs more Manpower than its side can ever have. Closest: Serbia starts with 30 Manpower, earns none, and its plan needs 44. Whole-plan Manpower against 30-turn Manpower is a problem only for Serbia (1.47 times) and the South (3.2 times), the same starvation seen in Manpower.
- **Slot time:** a plan is 22 to 32 turns of slot time (sum of item turns) against a game of 24 to 40 turns. One slot cannot finish any plan inside 24 turns; two can for the rich sides (France, Russia, Austria, Ottomans 16 to 18 turns). The Foreign Office or War Ministry costs 10 Funds, which is 20 turns of Sardinia's income and a full turn of France's.
- **The table is side-blind.** That is the cause of both ends. The easy fixes are data and the owner's call: raise the small sides' starting stock or income; scale their Manifest prices by an income class; or shorten their plans to the items they can pay for. I changed none of them.

## 5. Treaty and trust numbers

All arithmetic with the engine's own `Ledger` (`drift` then the +2 for a kept promise, cap 90) and `tradeLinked`; no game was played.

### spanish-civil-war-1936: wary 20, friend 55, kept +2 cap 90, breach victim -40 others -15
start 35: out of wary kept 0 drift 0; friend kept 9 drift never; cap kept 44 | after a breach 0: out of wary kept 7 drift 21; friend kept 21 drift never
start 60: out of wary kept 0 drift 0; friend kept 0 drift 0; cap kept 30 | after a breach 20: out of wary kept 1 drift 1; friend kept 14 drift never
trade at 15%: 3 pairs, 3 linked at the start, 2 of them pay nothing, best 1 Funds a turn each
sides with a linked partner that pays: republic, north
sides with none: south
gift cap (Funds/Manpower in one treaty): republic 21/16, north 9/11, south 1/0

### third-coalition-1805: wary 20, friend 55, kept +2 cap 90, breach victim -40 others -15
start 10: out of wary kept 4 drift 11; friend kept 17 drift never; cap kept 52 | after a breach 0: out of wary kept 7 drift 21; friend kept 21 drift never
start 15: out of wary kept 2 drift 6; friend kept 16 drift never; cap kept 51 | after a breach 0: out of wary kept 7 drift 21; friend kept 21 drift never
start 20: out of wary kept 1 drift 1; friend kept 14 drift never; cap kept 49 | after a breach 0: out of wary kept 7 drift 21; friend kept 21 drift never
start 25: out of wary kept 0 drift 0; friend kept 12 drift never; cap kept 47 | after a breach 0: out of wary kept 7 drift 21; friend kept 21 drift never
start 30: out of wary kept 0 drift 0; friend kept 11 drift never; cap kept 46 | after a breach 0: out of wary kept 7 drift 21; friend kept 21 drift never
start 35: out of wary kept 0 drift 0; friend kept 9 drift never; cap kept 44 | after a breach 0: out of wary kept 7 drift 21; friend kept 21 drift never
start 40: out of wary kept 0 drift 0; friend kept 7 drift never; cap kept 42 | after a breach 0: out of wary kept 7 drift 21; friend kept 21 drift never
start 45: out of wary kept 0 drift 0; friend kept 6 drift never; cap kept 41 | after a breach 5: out of wary kept 6 drift 16; friend kept 19 drift never
start 55: out of wary kept 0 drift 0; friend kept 0 drift 0; cap kept 35 | after a breach 15: out of wary kept 2 drift 6; friend kept 16 drift never
start 60: out of wary kept 0 drift 0; friend kept 0 drift 0; cap kept 30 | after a breach 20: out of wary kept 1 drift 1; friend kept 14 drift never
start 65: out of wary kept 0 drift 0; friend kept 0 drift 0; cap kept 25 | after a breach 25: out of wary kept 0 drift 0; friend kept 12 drift never
start 70: out of wary kept 0 drift 0; friend kept 0 drift 0; cap kept 20 | after a breach 30: out of wary kept 0 drift 0; friend kept 11 drift never
start 75: out of wary kept 0 drift 0; friend kept 0 drift 0; cap kept 15 | after a breach 35: out of wary kept 0 drift 0; friend kept 9 drift never
trade at 20%: 231 pairs, 138 linked at the start, 83 of them pay nothing, best 5 Funds a turn each
sides with a linked partner that pays: france, united-kingdom, prussia, russia, austria, ottoman-empire, spain, portugal, denmark-norway, sweden, naples
sides with none: batavian-republic, bavaria, swabian-electorates, hesse, saxony, switzerland, papal-states, sardinia, barbary-regencies, morocco, serbia
gift cap (Funds/Manpower in one treaty): france 45/14, united-kingdom 21/4, prussia 18/7, russia 29/18, austria 28/15, ottoman-empire 22/14, spain 18/6, portugal 5/1, batavian-republic 4/1, denmark-norway 9/2, sweden 9/3, bavaria 4/2, swabian-electorates 2/1, hesse 2/1, saxony 4/1, switzerland 2/0, papal-states 2/0, naples 5/2, sardinia 0/0, barbary-regencies 2/1, morocco 1/1, serbia 0/0



What it says:
- **Trust climb.** A pair at 35 reaches friend (55, the line the computer's drafting uses) in 9 turns of kept promises; from 10 in 17; from 60 or 65 it is already there. Drift alone never takes a pair past 50, so "friend" needs kept promises in every case. Out of wary (20 or below) takes 1 to 11 turns by drift alone, so no treaty is permanently impossible: the worst start is Sardinia and France at 10, 11 turns. Nothing is "free": the cap is 90 and the highest start is 75.
- **A breach.** The victim's trust drops 40. A victim starting at 60 or less is at 20 or below (wary) afterwards and **refuses promises for 21 turns by drift alone** (7 if it keeps getting kept-promise credit, which needs new promises it will not now accept). In a 30-turn game a breach before turn 9 closes the promise door with that victim for the rest of the game; a breach of an ally starting at 70 to 75 only drops it to 30 to 35 and costs nothing in promises. That is plausible and sharp, and it also means the break-rate knob `breaks.trustPrice` (0.018 Funds per point per turn of a 5-turn horizon) prices a 40-point loss at about 3.6 Funds (more with friends of the victim), which is small next to a territory. Expect more breaks than the 15% to 30% target if nothing else brakes it; the simulator will tell. Flag for the owner.
- **Gift cap** is one turn of the giver's income, and for a subsidy it is the **whole lifetime total** (`amount x lifetime`, `clauses.ts`). So a subsidy can never bankrupt a giver. It is also near-useless for the poor: a subsidy of 2 a turn for 8 turns (the computer's drafting number) needs 16 Funds of income: seven sides can offer it. France can give 45 Funds in one treaty, the Swiss 2, Sardinia and Serbia 0. In Spain the South can give 1 Funds and the Republic 21.
- **Dominant gifts (not a bug in the cap, a gap in the guard).** The cap is on the giver, not the receiver: the Republic can give the South 21 Funds, 14 turns of the South's income and enough for the Airlift. France can give any small side 45. That is the guard the proposal described ("so a losing player cannot hand the game away"); it does not stop a rich side buying a poor one's Manifest. A receiver-side cap would be an engine change; I did not make one.
- **Trade.** The gain is the percent of the smaller partner's Funds income, rounded down, and it needs a link. Spain at 15%: only Republic with North pays (+1 each a turn); anything with the South pays 0. Europe at 20%: of 231 pairs 138 are linked at the start and **83 of those pay nothing**; eleven sides have no partner that pays: Batavian Republic, Bavaria, Swabian Electorates, Hesse, Saxony, Switzerland, Papal States, Sardinia, Barbary Regencies, Morocco, Serbia (all under 5 Funds of income). The best pair (France and Russia or Austria) gets 5 a turn each, about 11% to 17% of the smaller income, so trade is **never dominant**; at most two agreements are allowed. It is worthless for exactly the sides that need money most. The data note picked 20% so that income from 5 pays 1; raising it to 40% would make 2.5 Funds pay 1, to 30% 3.4 Funds. This is a number for the simulator round, not a change to make blind. The price helper's `tradeRate` (0.15) is the old default, not the Europe 20%, so a trade clause's suggested price is a little low there.

## 6. Found, not changed (with a recommendation)

| Finding | Numbers | Recommendation |
|---|---|---|
| South cannot pay for its tree | 15F/5M, +1.5F/0M a turn; plan 107F/16M | Confirm it is meant (the South wins by taking Andalucía), or give it Manpower income or 10 more Funds |
| Thirteen small Europe sides starved | section 4 table | Give each side an income class, or cut its plan to what it earns; or accept "poor sides finish a third of a tree" |
| Grants under the table | 12 items at 71% to 77% | Raise to the table or write the discount into the table |
| Trade pays nothing to small sides | 83 of 138 linked pairs at 0 | Test `trade.percent` 30 or 40 (and Spain 25) in the simulator |
| Gift cap does not protect a poor receiver | Republic to South 21F against 1.5F income | Receiver-side cap needs an engine card |
| Breach price is low | 40 points x 0.018 x 5 = 3.6 Funds | Run `breaks.trustPrice` 0.018, 0.03, 0.05 |
| The friend line 55 is a constant in `ai/diplomacy/draft.ts` | | Move it to the `ai.diplomacy` data |
| Same-name items with different effects | 3 names | A content rename |

## 7. Open questions for the owner

1. **Europe has 22 sides; "each seat wins 28% to 39%" only fits Spain (3 sides).** What is the Europe target (for example no side above 39%, and the five great powers together at about 70%)?
2. **The simulator does not count treaties or Manifest items.** `games.jsonl` has no field for them; `--record inventory` only totals treaty money. "Treaties in 60% or more of games", "15% to 30% of pacts broken" and "8 items by turn 25" cannot be read from it without a small change in `src/sim/`. Allow that card?
3. Europe games did not end in 20 to 80 turns in the content-merge measurements (the leader held 22 to 23 of the 42 territories needed after 20 turns). Median length 24 to 40 needs a lower victory line or a turn cap; see the plan.
4. Starved sides (section 4): income class, plan cuts or accept?
5. Grants at 75%: raise to the table?
6. Is the slot-per-territory price (the five changes) acceptable for the Ottomans at 14 Funds each?
