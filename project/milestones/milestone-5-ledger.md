# Milestone 5 Revision 1 ledger

Budget: 20M tokens in all, 5M per stage. States: queued, running, review, fixing, merged.

| Stage | Card | State | Developer tokens | Review rounds | Review tokens | Notes |
|---|---|---|---|---|---|---|
| 5.1 | infra-stages | merged | ~400k | 2 | ~155k | not deployed; owner bootstrap needed; README lists what dev and prod still share |
| 5.1 | entropy | merged | ~200k | 1 | ~93k | bytes passed as data; record version 2 |
| 5.1 | map-levels | merged | ~280k | 1 | ~130k | three rounds; smoke test needs the owner (asserts the old ×N text) |
| 5.1 | air-ground | merged | ~215k | 1 | ~131k | the review found the real Andalucía deadlock; decision 8 |
| 5.1 | pwa | merged | ~210k | 1 | ~68k | hand-written worker; kill switch; no new dependency |
| 5.1 | authority | merged | ~200k | 2 | ~255k | attacker-style audit; submissions bounded; expire is host-only |
| 5.1 | battle-icons | merged | ~125k | coordinator (screenshots) | 0 | icons are fixed obstacles in the placement |
| 5.1 | units-fold | merged | ~150k | 1 (Sonnet) | ~60k | density 5 / 4 / 2 rows |
| 5.1 | report-phone | merged | ~150k | coordinator | 0 | outcome and whole table fit at 390; die and table together do not |
| 5.1 | first-prompt | merged | ~450k | coordinator (screenshots) | 0 | South is prompted at Ceuta: its main army is in contested ground |
| 5.2 | store | merged | ~300k | 1 | ~88k | port changed after review: optional turns, deadline in the save, contention retried |
| 5.2 | api | merged | ~390k | 1 | ~135k | 15 actions; Cognito + allow-list; split dev exec policy; decisions 14, 15 |
| 5.2 | turn-service | merged | ~400k | 1 | ~110k | one-minute sweep; idle stop; decisions 9 to 11 |
| 5.1 | fixes-51 | merged | ~235k | coordinator (screenshots) | 0 | play-test findings: ×N on routes, stars over names, prompted place boxed, flags, chevron |
| 5.1 | play-test | done | ~112k | | | no blockers; 5 should-fix, all in fixes-51 |

**Stage 5.1 closed 2026-12-03** (tag `m5r1-stage-5.1`): 11 cards merged. Checks on the merged branch: lint 0, typecheck clean, unit 2522/2522, branches 94.32%, build ok, bundle 144.79 kB of 155, density 12/12, Playwright 72 passed with one load-sensitive flake (`e2e/pwa.spec.ts` offline start: passes alone 3 of 3; to be made robust in card `e2e-and-captures`). Tokens for the stage: about 4.4M (developers about 3.1M, reviews and play-test about 1.3M).

Open for the owner: the production smoke test asserts the old "×5 12-23 ✈︎2" marker text; `infra/README.md` bootstrap; the first push of the pipeline change.
| 5.2 | dev-modes | merged | ~127k | coordinator (diff) | 0 | local server runs the real handlers; fake sign-in only in the script |
| 5.2 | observe | merged | ~150k | coordinator (report, tests) | 0 | 12 alarms a stage, one budget, dashboard, RUM; about $6.50 a month at list price; `startRumFromEnv` not yet called |
| 5.2 | socket | merged | ~210k | 1 | ~97k | content-free pushes; hand-written token check reviewed sound; identity on later messages unproven until a deploy |
| 5.2 | api-integration | merged | ~300k | coordinator (report, run) | 0 | owner request; 63 tests in about 17 s; found one server race; dev-stage sign-in design awaits the owner |
| 5.2 | notify | merged | ~300k | 1 | ~99k | hand-written Web Push checked against the RFC vector; button not yet placed (lobby-ui) |
| 5.2 | remote-client | merged | ~280k | 1 (+1 focused re-check) | ~113k | five lost-orders and reconnect faults fixed after review |
| 5.2 | server-ports | merged | ~330k | 1 | ~139k | owner request; five 4-line Lambda entries; ten ports; local server gains the socket |
| 5.3 | price-table | merged | ~134k | coordinator (report) | 0 | six proposed numbers for the owner in spec section 7; type names to align with the two engines |
| 5.3 | manifest-engine | merged | ~2M | 1 | ~141k | exclusion hole and AI faults fixed; setbacks need a fought side by land; first load +4 kB; decisions 16 to 18 |
| 5.3 | treaty-engine | merged | ~1.6M | 1 | ~140k | six cheats closed; limits 6 treaties a side, byte budgets; give-item still uses a stand-in ledger, not Manifest items |
| 5.3 | world-tabs | merged | ~100k | coordinator (screenshot, report) | 0 | default tab is Standing until the Manifest screen lands; the strip costs about 0.8 row at 320 |
| 5.4 | tutorial | handed back; merge waits for the stage 5.2 play-test to finish | ~800k | coordinator (screenshots) | 0 | six one-line steps; name constant on Start, tab title and media title; fixed the preview-server leak in pwa.spec |
| 5.3 | manifest-1936 | merged | | | | ~236k | shared content review | ~173k | grants at full worth put the Airlift at 20 against a 15 Funds start (for the owner) |
| 5.3 | manifest-1805-a | merged | | | | assembled with the others: 422 items, 22 plans | ~400k | shared content review | (shared) | assembler merges rivalry files and per-file sources; a trial merge of all four cards gives 422 items, 22 plans |
| 5.3 | manifest-1805-b | merged | | | | assembled with the others: 422 items, 22 plans | ~265k | shared content review | (shared) | no cash grants left; no book sources added |
| 5.3 | manifest-1805-c | merged | | | | assembled with the others: 422 items, 22 plans | ~400k | shared content review | (shared ~173k) | six trees rebuilt; fortresses now sit at capitals because the engine builds in the capital part |
| 5.3 | manifest-1805-d | merged | | | | assembled with the others: 422 items, 22 plans | ~230k | shared content review | (shared) | tone fixes; three standard works cited |
| 5.3 | pacts-trust | merged | ~1.7M | 2 (+1 focused re-check) | ~280k | nine cheats closed; attached orders indistinguishable once run; decisions 24 to 26 |
| 5.3 | bundle-split | merged | ~1.2M | 1 | ~120k | first load 147.8 to 98.5 kB; guards; Reload after a second failure |
| 5.2 | play-test | done | ~239k | | | two blockers, many confusing items; fixes-52 started |
| 5.2 | fixes-52 | merged | ~1.95M | 1 | ~138k | reopen after send (StartSeat reopen, revision-guarded, 5 a turn); sheet marks you; read-only place card after sending; play-test items 3 to 13 |
| 5.3 | diplomacy-data | merged | ~250k | | | both scenarios have a diplomacy block; 1805 start values are proposed history; for the owner |
| 5.3 | manifest-ui | merged | | | | first load 98.74 kB after the split | ~1.5M | coordinator (screenshots) | 0 | tree, eight states, panel, list, report links; +0.84 kB first load is chunk splitting, expected to vanish after the split |

**Stage 5.2 closed 2026-12-03** (tag `m5r1-stage-5.2`): 13 cards merged (store, turn-service, api, dev-modes, observe, socket, notify, remote-client, lobby-ui, api-integration, server-ports, fixes-52, plus tutorial, world-tabs and price-table from later stages merged on the way). Checks on the merged branch: lint 0, typecheck clean, unit 3398/3398 at 93.89% branches, build ok, first load 152.81 kB of 155, API suite 78/78 (both stores), infra 95/95, Playwright 79 passed plus the online game, density 12/12. Not deployed. Process note: a plain `npm install` in the main checkout prunes packages added with --no-save; every dependency now lives in package.json.
| 5.3 | ai-diplomacy | merged | ~1.1M | 1 + 2 focused re-checks | ~350k | extortion, secret-pact leak, duty and advice fixes; decisions 24 to 26 |
| 5.3 | content-merge | merged | ~190k | coordinator (log) | 0 | nine outdated tests fixed, no code bug; goldens regenerated and explained; Europe computer-only games do not end in 80 turns |
| 5.3 | diplomacy-ui | merged | ~1.2M | coordinator (screenshots) | 0 | Diplomacy tab, builder, marks, demands, breach warning, real computer advice; host opens a sole human's seat |
| 5.3 | server-diplomacy | merged | ~820k | 1 | ~129k | five treaty actions; ultimatum leaks closed; stored items gzip (337 kB report to about 30 kB); too-large parks the game; chat part still to do |
| 5.3 | give-item-wire | merged | ~160k | coordinator (diff, tests) | 0 | traded items land next turn; refuses grant-bearing tradeables; requirements not checked (owner may prefer the proposal) |
| 5.3 | chat-engine | merged | ~2.3M | 1 + 4 re-checks | ~620k | channel view as the secrecy mechanism; lies OFF by data (a gate for a later design); caps and tone per seat |
| 5.3 | chat-ui | waiting for the chat-engine merge of m5r1 | | | | |
| 5.4 | balance-tables | merged | ~260k | coordinator (report) | 0 | static audit of 474 items; five 1805 prices fixed; pace tables; sim plan; open questions for the owner |
| 5.3 | server-chat | running | | | | the chat actions of server-diplomacy |

## Revision 1, attempt 2 (2026-12-04 to 2026-12-05)

Owner limit for the last day: under 2M tokens from the resume. Figures for cards that started before the session summary are in the coordinator's transcript, not repeated here.

| Stage | Card | State | Developer tokens | Review rounds | Review tokens | Notes |
|---|---|---|---|---|---|---|
| 5.3 | lies-on, server-chat, win-goals, goals-1805, chat-ui | merged | | 1-2 each | | owner answers of attempt 2 (decision 32) |
| 5.4 | e2e, ci | merged | ci ~271k | 1 | | Java and DynamoDB Local in mise; the 77 skipped store tests now run; infra checks in verify |
| 5.4 | playtest-quick | merged | | 1 | | pre-ticked invasions, Air Support default and name, disabled look |
| 5.4 | rail-reasons | merged | | 1 | | blocked units greyed with the reason; shared IconTip in the top layer; Recruit/Build info |
| 5.4 | map-forecast | merged | ~135k | 1 | | attack box and four colour bands (scenario data) |
| 5.4 | ai-orders-safe | merged | ~157k | 1 | ~30k | the frozen-game bug: a computer's duty march by an aircraft; computer orders now dropped, never thrown |
| 5.4 | start-diplomacy | merged | ~522k | 1 | ~42k | starting wars and treaties as data; 1805 sources in `project/specs/start-diplomacy-1805.md` |
| 5.4 | battle-sides | merged | ~364k | 1 (Opus) | ~97k | the several-sides rule, crises, guests, computer players; goldens regenerated |
| 5.4 | battle-story | merged | ~334k | 1 | ~46k | story card, retreat lines, rule disclosure, crisis banner |
| 5.4 | coordinator fixes | merged | | | | Recruit list width at 320 px; Europe trade limit 10; battle story on the final rule |
