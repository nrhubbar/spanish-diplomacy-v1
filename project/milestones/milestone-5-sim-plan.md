# Milestone 5 Revision 1: simulator plan for the balance round

Written by card `balance-tables`. **Nothing here has been run.** Every command below is for the owner to run, or to allow a later card to run, one run at a time ("no simulator run without the owner's say-so each time"). The static checks that can be made without a simulator are in `project/specs/balance-report-m5r1.md`.

## 0. Two problems to settle before any run

1. **Europe 1805 may not end.** In the content-merge measurements, computer-only Europe games took 3.5 to 6 seconds a turn and **did not end in 20 to 80 turns**. The win line is 42 of 105 territories (`/victory/territoryShare` 0.4) or 52 of 103 cities, and the leader held only 22 to 23 territories after 20 turns. The simulator's default turn limit is 66 (`defaultTurnLimit`, `src/sim/run.ts`; `--turns`), and a game that reaches it is a "freeze" with no winner. If most Europe games freeze, the median game length (target 24 to 40 turns) and the win shares are not measurable at all. Do the pilot in section 2 first. If more than about a third of pilot games freeze, lower the win line (variants `europe-line-33` and `europe-line-30` below) before spending hours. There is no in-scenario turn cap; only `--turns` and the victory line end a game.
2. **The simulator does not count treaties, breaks or Manifest items.** `games.jsonl` and `summary.json` carry win credit, game length, battles, losses and quiet turns. `--record inventory` adds a per-turn account that includes the net money treaties moved (`treaties` in `economy.csv` and `finals.csv`), which only shows money treaties (trade, subsidy, transfer). **"Treaties in 60% or more of games" and the proposal's "15% to 30% of pacts broken" and "8 or more items by turn 25" cannot be read from a run today.** Either allow a small card in `src/sim/` to count signed treaties, breaches and finished Manifest items per game, or accept the proxy "games in which any treaty money moved". Nothing in this plan fakes it.

Also: **"each seat wins 28% to 39%" can only hold for Spain 1936** (three seats, 33% on average). Europe has 22 sides: 28% for each would be 600%. For Europe read the target as the owner's choice (for example no side above 39% and the five great powers together near 70%); see the open questions in the balance report.

## 1. What the simulator reads

- Entry: `npm run sim -- <options>` builds `build/sim-cli/sim.mjs` with `vite.sim.config.ts` and runs it; options are in `src/sim/args.ts` and `project/specs/sim-harness.md`. `--scenario` is **required** because two scenarios ship (`defaultScenarioId` fails with more than one).
- Every faction is the computer player, through the app's own submission coordinator, so the new Manifest plan follower, the diplomacy AI (drafting, scoring, keep or break, the leader brake) and the trust ledger all play. Randomness comes from the game seed (`src/sim/entropy.ts` injects fixed bytes per turn), so the same seeds give the same results, whatever the worker count.
- A variant is a JSON patch over the raw `scenario.json` (`add`, `remove`, `replace`, `test`; `src/sim/patch.ts`), played on the same seeds as the baseline and compared seed by seed (95% interval on the paired difference). Files go in `src/sim/variants/`.
- Output: `build/sim/<run>/` with `games.jsonl`, `summary.json`; with `--record inventory` also `report.json`, `economy.csv`, `finals.csv`, `games.csv`, `timings.csv`, `units.csv`, `buildings.csv`, `land.csv`.

## 2. The runs, in order

Each command is run from the card's or integration worktree. `--workers` is left at its default (one per core less one: 31 on this 32-core machine).

| Step | Command | Why |
|---|---|---|
| A. Smoke (Spain) | `npm run sim -- --scenario spanish-civil-war-1936 --games 5 --record inventory --run m5-pilot-spain` | Does it run; read `timings.csv` for the real seconds a turn |
| B. Pilot (Europe) | `npm run sim -- --scenario third-coalition-1805 --games 8 --turns 66 --record inventory --run m5-pilot-europe` | Do games end; how long a turn takes; `games.csv` `end` and `turns`; `land.csv` for the leader's count |
| C. Spain baseline | `npm run sim -- --scenario spanish-civil-war-1936 --games 400 --record inventory --run m5-spain-base` | The three targets for Spain |
| D. Europe baseline | `npm run sim -- --scenario third-coalition-1805 --games 200 --turns 66 --record inventory --run m5-europe-base` | Freeze rate, length, win spread |
| E. Variants | the same command with `--variant src/sim/variants/<file>.json` (repeatable; each plays every seed again) | One knob at a time, section 5 |
| F. Confirm | the winning variant, `--games 1000`, both scenarios | Final numbers (H7 reads 1000 games) |

Games and seeds: seeds run from `--first-seed` (default 1) up. 400 games give a 95% interval of about plus or minus 4.6 points on a 33% win share (plus or minus 2.9 at 1000), which is smaller than the 11-point target band (28% to 39%). Variants reuse the baseline's seeds, so differences are paired and tighter than that. Use `--seeds 1-400` to be explicit. Keep one set of seeds for the whole round.

## 3. What each target reads from a run

| Target (O5.2) | Where to read it | Note |
|---|---|---|
| Each seat wins 28% to 39% | `summary.json` `cells[].metrics.wins[faction].shareOfDecided` (with its Wilson interval); console table | Spain only (see section 0). Also freezes at most 15%, early wins (before turn 4) at most 5% (`sanity.earlyWinRate`) |
| Median game length 24 to 40 turns | `metrics.length.decided.median` (decided games only); `length.histogram`; `freezeRate` says how many games are missing from the median | In Europe a high freeze rate makes the median meaningless: report both |
| Treaties in 60% or more of games | Not measured (section 0). Proxy: share of games whose `finals.csv` `total-treaties:funds` is not 0 (money treaties only) | Needs a `src/sim` card |
| Manifest finished 8+ by turn 25 (A1 exit) | Not measured | Same card |
| Breaks 15% to 30% of pacts | Not measured | Same card |

## 4. How long it will take

Measured by the content-merge cards: Europe computer-only games cost **3.5 to 6 seconds a turn** on one worker. Spain 1936 (3 sides instead of 22) was not timed in this card; I expect about a tenth of that (0.4 to 0.9 s a turn) and the pilot (step A) will say.

| Run | Games x turns | One game, one worker | With 31 workers (no contention) | With contention, memory and a cold start (x1.5 to x2) |
|---|---|---|---|---|
| Europe pilot (B) | 8 x up to 66 | 4 to 6.6 min if undecided | 4 to 7 min (one worker a game) | up to 15 min |
| Europe baseline (D) | 200 x up to 66 | 4 to 6.6 min | 26 to 43 min | 40 to 85 min |
| Europe, one more variant | +200 | | +26 to 43 min | +40 to 85 min |
| Europe confirm (F), 1000 games | 1000 x up to 66 | | 2.2 to 3.6 h | 3 to 7 h |
| Spain baseline (C) | 400 x up to 66 | 0.5 to 1 min | 7 to 13 min | 10 to 25 min |
| Spain, per variant | +400 | | +7 to 13 min | +10 to 25 min |

Games that end by victory in 30 to 40 turns take half of that. A worker is a Node thread; memory per worker was not measured (62 GB here). If the pilot shows more than 6 s a turn, use `--workers 16` and run the Europe rounds overnight, or cut Europe variants to 100 games each and read only the paired differences.

## 5. The knobs, by failing target

Everything is scenario data; a variant changes it by JSON pointer. A faction or item is found by array index, so guard it with a `test` operation on its `id` (see `src/sim/variants/digging-in-cap-2.json`). Spain is `spanish-civil-war-1936`, Europe `third-coalition-1805`.

| Target failing | Likely cause | Fields to turn (JSON pointer in `scenario.json`) |
|---|---|---|
| A seat wins too much or too little | Start money, income, Manifest grants, plan prices | `/factions/N/startingStock/{funds,manpower}`; `/development/N/yieldPerLevel`; `/manifest/items/N/cost` and the grant sizes in `/manifest/items/N/effects/M/@data`; `/manifest/slots/max`; the slot buildings' cost `/buildings/N/cost` (Foreign Office 1936, War Ministry 1805); the computer's Manifest appetite `/ai/profiles/<id>/builds/{spendShare,reserveShare,itemsPerEmptyQueue}` |
| Games too long, or never end (Europe above all) | Win line too high; no one can take enough ground | `/victory/territoryShare` (Spain 0.51, Europe 0.4), `/victory/cityShare` (0.75, 0.5), `/victory/tieBreak`; the run's `--turns`; the computer's push `/ai/profiles/<id>/offensive/*` and `/victoryAlarm/*` |
| Games too short (wins before turn 8) | Grants or treaties make a snowball; leader brake too weak | Manifest grant sizes and costs (as above); `/ai/diplomacy/leader/{margin,full,gain,coldness,aimed}` |
| Treaties in too few games | Computers refuse or never draft | `/ai/diplomacy/drafting/{perTurn,cooldown,partners,lifetime,minScore,subsidy}`; `/ai/diplomacy/scorer/{closeCall,promiseWeight,warPenalty,veto,...}`; `/diplomacy/trust/wary` (20); the start trust `/diplomacy/trust/start`; `/diplomacy/trade/percent` (Spain 15, Europe 20) and `/diplomacy/trade/maxPerFaction`; `/diplomacy/giftCap/turnsOfIncome` (1); `/diplomacy/limits/*` |
| Too many or too few breaks (target 15% to 30% of pacts) | The price of trust against the gain | `/ai/diplomacy/breaks/{trustPrice (0.018), horizon (5), earlyTurns (6), earlyBonus (10), noticeBelow (-2), oddsFloor (0.2)}`; `/diplomacy/trust/broke/{victim (40), others (15)}`, `/kept/{amount (2), cap (90)}`, `/notice (5)`, `/ultimatum (10)`, `/defenceTurns (2)`; per side `/ai/diplomacy/factions/<id>/temperament/{promises,margin,breakThreshold,deception,candour}` |
| Poor sides cannot use the Manifest | The table is side-blind (report section 4) | `/factions/N/startingStock`, `/development/N/yieldPerLevel`, or the item costs of the starved sides (Sardinia, Morocco, Serbia, Swabian Electorates, Hesse, Switzerland, Papal States, Barbary Regencies; Spain's South) |

"Idle" limits: a game is called stalled after 5 quiet turns in a row (`metrics.stalled`, a measure not a knob); the only hard limit is `--turns`. The server's idle-stop (online games) is outside the simulator.

## 6. Variant files to write when the owner allows (not written here)

Save each as `src/sim/variants/<name>.json`.

`europe-line-33.json` (the win line down to 35 of 105):
```json
{ "name": "europe-line-33", "description": "Europe: territory share 0.33.", "patch": [ { "op": "replace", "path": "/victory/territoryShare", "value": 0.33 } ] }
```
`europe-line-30.json`: the same with `0.3` (32 of 105). The `cityShare` can be lowered the same way (`/victory/cityShare` 0.4) since either condition wins.

`trade-30.json` (both scenarios; Spain's file uses 25):
```json
{ "name": "trade-30", "description": "Trade agreements pay 30% of the smaller income.", "patch": [ { "op": "replace", "path": "/diplomacy/trade/percent", "value": 30 } ] }
```
`trust-price-3.json` and `trust-price-5.json`: `/ai/diplomacy/breaks/trustPrice` to 0.03 and 0.05 (fewer breaks).
`trust-price-1.json`: 0.008 (more breaks), for the other side of the bracket.
`no-gift-grants.json`: raise the 12 under-priced grants (balance report section 2) to the table, one `replace` each on `/manifest/items/N/cost/funds` guarded by a `test` on `/manifest/items/N/id`.

Read each against the baseline's paired comparison (`summary.json` `comparisons[]`); a difference inside its interval is noise.

## 7. What a later card should do first

1. Decide the Europe target and whether to count treaties in `src/sim/` (section 0).
2. Run steps A and B and report the freeze rate and seconds a turn before anything else.
3. Only then spend the long runs: C and D, then at most four variants, then F.
