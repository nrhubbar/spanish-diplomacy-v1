# Milestone 5 Revision 1: tasks

**Final, 2026-12-03.** The instruction set for the agents that build Milestone 5 Revision 1. What is built and why: `milestone-5-objectives.md`. The owner said go on 2026-12-03: all four stages run, with a short report at each stage tag.

Read before any work: `CLAUDE.md`, `milestone-5-objectives.md`, this file, and the documents your card names. Start Claude Code in the repository, not its parent.

**Revision 1 attempts the whole milestone with almost no oversight.** The owner is asked only when work is stuck (section 8). Nothing goes to production: stages deploy to dev. No simulator run without the owner's say-so each time. Budget: 20M tokens for the milestone, 5M per stage.

## 1. Roles

| Role | Model | Agent | Does | Never |
|---|---|---|---|---|
| Coordinator | Fable | main session | Owns this doc, the decisions log and the ledger; creates branches and worktrees; briefs developers; merges; deploys dev; reports to the owner | Writes feature code |
| Supervisor | Sonnet | `supervisor` | Reads each hand-back against its card: pass, continue (with a note), or redirect | Reads the codebase beyond the diff |
| Frugality monitor | a script, then Haiku | `scripts/m5-monitor.sh`; a read-only Haiku agent when it flags something | Every 30 minutes: checks each running card's journal and `git log`; flags cards that are stalled or looping. The coordinator checks budgets at every hand-back | Edits anything |
| Developer | Sonnet (Haiku for cards marked *mechanical*) | general-purpose, one per card | Builds one card in its own worktree, tests first, keeping its journal | Touches files its card doesn't own; spawns agents |
| PE reviewer | Opus | `diff-reviewer`, high effort | Reviews a finished card's diff for correctness, security, the project rules and the tenets | Edits files |
| Principal engineer | Opus | `principal-engineer` | Unblocks a card that failed the same gate three times; settles a design question between cards | Takes over a card that is merely slow |
| Play-tester | Sonnet | general-purpose with Playwright | Plays each stage's build as a person would (section 6); files findings | Fixes what it finds |

## 2. Branches, stages and deploys

- Integration branch `m5r1` from `main`. One stage branch at a time is not needed: cards merge straight into `m5r1` in dependency order, and a stage is "done" when its cards are in and its stage check passes (tagged `m5r1-stage-5.<n>`).
- Card branch `m5r1-<card>` in worktree `../spanish-diplomacy-v1-m5r1-<card>` (`mise x -- git worktree add`, then symlink `node_modules`).
- **The pipeline changes first** (card `infra-stages`): today a push to `main` deploys production. Until that card is live, nothing from `m5r1` is merged to `main`. After it, `main` deploys dev only and a release tag deploys prod; the coordinator merges `m5r1` to `main` at each stage tag so the owner can play it on dev. **That first push of the pipeline change goes out through today's pipeline, which deploys production, so it waits for the owner to be present.** Until then stages are checked on the local API (`npm run dev:server`).
- Cards within a stage run in parallel when their **Owns** lists don't overlap; at most five developers at once.

## 3. The loop for one card

1. **Brief.** The coordinator gives the developer its card (verbatim from section 5), worktree, branch, and the rules in section 4.
2. **Red.** The developer writes the card's acceptance tests first and shows them failing for the right reason.
3. **Green.** It writes code until they pass, running only the tests it touches while iterating.
4. **Gates.** `npm run lint` (0 errors), `npm run typecheck`, the full `npm run test:unit -- --coverage.reportOnFailure --testTimeout=60000`, `npm run build`, `npm run budgets:check`; for a card that changes a screen, `npm run e2e:density` and its Playwright spec; for a schema change, `npm run spec:build` and `spec:check`; for `infra/`, its synth tests. The same failure three times: stop and hand back with what was tried.
5. **Hand-back.** Commit on the card's branch; report with the template in section 7.
6. **Supervise.** The supervisor answers pass, continue or redirect. A third failure of one gate goes to the principal engineer.
7. **Review.** The PE reviewer reviews `git diff m5r1...m5r1-<card>` with the card as its spec. Findings of medium confidence or above go back to the same developer (step 3). At most three rounds; then the principal engineer decides what ships.
8. **Merge.** The coordinator merges `--no-ff` into `m5r1`, typechecks, removes the worktree, keeps the branch, and updates the ledger.

## 4. Rules for every developer

- Stay inside your card's **Owns** list. Need a change elsewhere? Ask the coordinator; don't make it.
- The engine (`src/main/engine/`) is pure: no clocks, no `Math.random`, no input or output. Randomness comes only from the roll streams, fed entropy from outside.
- Rules and numbers are scenario data, validated by the Zod schemas; `npm run spec:build` after a schema change. Content cards cite a source or a design note for every number.
- Every new order kind ships with its computer-player path and a test.
- The engine explains in codes; `src/main/presentation/` words them. Player-facing strings live in `src/main/i18n/en/`; no "and" in headings or buttons; no internal ids or rule codes on screen.
- Colours are `hsla(...)`. Tap targets and the 4.5-row phone pane are requirements. Screens get full polish.
- Server code never trusts a player, faction or game id from a request body; identity comes from the verified token. A new field on game state is private by default: views list what a seat may see.
- **Journal as you go** (section 9). **No simulator runs. No pushing. No bare `git stash`. Stage files by path.**
- For a bug: first the test that would have caught it.

## 5. Cards

Each card: **Owns**, **Build**, **Accept** (tests that must pass), **Needs** (cards merged first, if any).

### Stage 5.1: clear the table

| Card | Owns | Build | Accept |
|---|---|---|---|
| `infra-stages` (first) | `infra/`, `.github/workflows/ci-cd.yml` | Stage-aware CDK app: dev and prod stacks and domains in one account; `main` deploys dev, a release tag (`v*`) deploys prod; the whole dev site behind Google sign-in (CloudFront with a sign-in check at the edge) with its own allow-list; alarm email and allow-lists come from deploy-time parameters, never from the repository | Synth snapshot tests per stage; workflow dry-run on a branch; prod stack's template unchanged |
| `entropy` | `engine/dice.ts`, `engine/rolls.ts`, `engine/resolution.ts`, `game/service.ts`, `game/localHost.ts`, sim wiring | The turn resolver takes 32 fresh bytes from an injected source each turn; no game-long seed in state or records; bytes recorded with the turn, in no view; local host draws from `crypto`; simulator and tests inject fixed bytes | Same bytes give the same turn; no two turns share a stream; no seed or bytes in any view; golden games regenerated once, reason in the commit |
| `authority` | `src/main/game/` (`commandSchema.ts`, `service.ts`, `projection.ts`, `types.ts`) | Audit S1 to S4, B1 to B5, B7: sender checks, parsed commands with limits, allow-list views, game and turn ids on submissions, idempotent lock, all humans planning at once | The audit's forged, duplicate, malformed and leak tests fail closed |
| `map-levels` | `map/markers.ts`, `map/MarkerLayer.tsx`, `map/detail.ts` (new), label layers, `presentation/` marker text, `_map.scss` | Four detail levels per territory by on-screen size; pips sized by attack and defence strength; no "×N"; flags on boxes at levels 1 and 2 and flag-pips at level 3; crowding rule; city names after district names | Pure tests of level choice at 390, 1440 and 3440 wide across the zoom range, both scenarios; captures at each; play-tester compares flag-pips with colour pips |
| `battle-icons` | `map/BattleIconLayer.tsx`, `map/callouts.ts` | Outcome icons reserve their spot; unit boxes move to the side, never overlapping | Placement test: no icon box intersects a marker, pin or unit column in both scenarios' turn-1 results |
| `units-fold` | `screens/cards/UnitsSection.tsx`, `PlaceCard.tsx`, `_cards.scss` | Units as one fold, closed on opening; heading is the infantry marker and "Units" | Card tests; density floors hold with the fold opened |
| `air-ground` | `engine/partition/`, `engine/d20/`, `engine/air/`, `ai/orders/` | Aircraft never contest or hold ground; when their airfield's ground is taken they rebase to the nearest own airfield in range, else are destroyed; report lines | Failing test first: Andalucía held only by enemy aircraft is taken by a ground move; rebase and destroyed cases; AI test |
| `report-phone` | `shell/CardHost.tsx` (report mode), `_layout.scss` report rules | The report's box on a phone grows to (near) full screen; its contents and table untouched | Playwright at 390 standard, 390 Large, 320: the die and all of 0 to 20 visible; desktop baseline unchanged |
| `first-prompt` | `presentation/turnPrompt.ts` (new), `screens/OrdersScreen.tsx` | Turn 1 opens with a ring and one line on the place that most needs orders; no prompt on later turns | Pure test of the place chosen; component test for turn 1 against turn 2 |
| `pwa` | `vite.config.ts`, `public/` manifest and icons, `src/main/pwa/` (new), Start screen and Menu button | Installable app; service worker with versioned cache (local games offline); Install button hidden once installed; iPhone instructions; quiet update with a "New version" note; app name "Spirit of Hegemony", short name "Hegemony", from one constant | Install-state machine tests; offline start of a local game in Playwright; installability audit in CI |

### Stage 5.2: online

| Card | Owns | Build | Accept | Needs |
|---|---|---|---|---|
| `store` | `src/server/store/` (new) | DynamoDB single-table store: games, seats, orders, turns, entropy, chat, treaties; conditional writes; versions pinned per game; 90-day TTL | Tests on DynamoDB Local: lost update refused; per-turn record under the audit's size bound; TTL set | `authority` |
| `api` | `infra/lib/game-api-stack.ts` (new), `src/server/http/` (new) | Cognito with Google and the allow-list; HTTP API with JWT authorizer; the design's 13 actions as handlers over the game service; rate limits; take over a computer seat with host approval | Handler tests with a fake store; a contract test per action and per refusal; no identity from a body | `store`, `infra-stages` |
| `turn-service` | `src/server/turn/` (new), scheduler wiring in `infra/` | Turn Lambda: resolves when all have sent or at the deadline (timers none, 10 and 30 minutes, 24 hours, 3 days); KMS GenerateRandom entropy; missed deadline rule | Fake KMS and clock: exactly one resolve per turn under retries; deadline path; entropy stored and in no response | `store`, `entropy` |
| `socket` | `infra/lib/` WebSocket API, `src/server/socket/` (new) | Push-only WebSocket: "game changed" with a version; connect check; later carries chat and draft changes | Connect refused without a token; a change fans out to that game's seats only | `api` |
| `remote-client` | `src/main/remote/` (new), `game/client.ts` | The GameClient port over HTTP and the socket: sign-in, retries, reconnect with a version check | Client tests against the local API; a dropped socket recovers with one GetGame | `api`, `socket` |
| `lobby-ui` | `screens/online/` (new), Start and Setup screens, catalogs | Play online, create, invite code and link, seats, timers, the "orders sent" view | Component tests; a two-browser Playwright game through two turns on the local API; density check | `remote-client` |
| `dev-modes` *(mechanical)* | `package.json`, `scripts/dev-server.mjs` (new), env files, `readme.md` | `dev`, `dev:server` (handlers on a local port with DynamoDB Local), `dev:remote` (local UI against dev) | Each command starts and plays a turn; documented | `api` |
| `observe` | `infra/lib/monitoring-stack.ts` (new), `src/main/remote/rum.ts` | Alarms (API errors, Lambda failures, stuck turns), dashboard, cost alarms at $25, $40 and $50 (alarms only), all alarms to an email given at deploy time, CloudWatch RUM (errors, performance, named product events), structured game logs kept 30 days | Synth snapshot; an injected failing turn raises the alarm on dev; RUM events carry no personal data (test) | `api`, `turn-service` |
| `notify` | `src/server/notify/` (new), `src/main/pwa/push.ts` | Web push for "Your turn" and "Report ready"; permission asked at the first online game | Fake push service tests; no prompt before an online game | `pwa`, `turn-service` |
| `api-integration` | `integration/` (new), `vitest.integration.config.ts`, `package.json` script, CI job | **Owner request, 2026-12-03.** A maintained headless suite that plays the game purely through the public API over real HTTP, with no browser: one target-agnostic client (base URL plus a token provider), run against the local server on every CI run and against the deployed dev stage after each dev deploy | Whole games through the API on both scenarios; every action and every refusal code reached over the wire; two and three players with a computer seat; deadline and idle-stop paths; no dice bytes in any reply; `npm run test:api` documented | `api`, `dev-modes`, `socket` |
| `server-ports` | `src/server/app/` and `src/server/platform/` (new), every `lambda.ts`, `scripts/dev-server.ts`, eslint fence | **Owner request, 2026-12-03.** Lambda entry points are thin adapters (translate the event, call the application, translate the reply) with no rules in them. Every downstream dependency (table, random bytes, clock, secrets, socket push, web push, logs, scenarios) is a port, wired in one place per platform: `cloud` (AWS) and `local` (in-memory or emulators). The local server runs the same application code as the Lambdas, including the socket, the sweep and push | A test fails if a Lambda entry holds logic or if the AWS SDK is imported outside `platform/cloud`; the whole server test suite and the API integration suite pass on the local platform; the local server serves HTTP, the WebSocket and the sweep | `api`, `turn-service`, `socket`, `notify`, `dev-modes` |

### Stage 5.3: Manifesting and Diplomacy

| Card | Owns | Build | Accept | Needs |
|---|---|---|---|---|
| `price-table` *(mechanical)* | `project/specs/` price table, a pure helper in `engine/economy/` | Extend the price-per-roll-point table to items and clauses, so first prices follow the payback rule | Table tests | |
| `manifest-engine` | `engine/manifest/` (new), schemas, order kind, `ai/manifest/` | Proposal phase A1: the `manifest` block, the Manifest order, slots, requirements, exclusions, bypass, setback and contested items, the seven effect types, the slot building, the seeded plan follower | A test per condition and effect; same entropy gives the same result; AI finishes items | `entropy` |
| `manifest-1936` | `src/scenarios/spanish-civil-war-1936/` manifest data | About 24 items per faction in five or six branches, six common tradeable, the shared foreign-aid branch, sources | Loader checks; every item reachable; no chain deeper than three | `manifest-engine`, `price-table` |
| `manifest-1805-a` to `-d` | `src/scenarios/third-coalition-1805/manifest/` (one file per side) | A full tree of about 24 items for every one of the 22 sides, in four cards of five or six sides each (a: France, United Kingdom, Austria, Russia, Prussia; b: Ottoman Empire, Spain, Portugal, Batavian Republic, Denmark and Norway, Sweden; c: Bavaria, Württemberg and Baden, Hessian States, Saxony, Swiss Confederation, Papal States; d: Naples, Sardinia, Barbary Regencies, Morocco, Serbian Rising). A common technology branch shared by all (written by card a), a slot building, sources or design notes for every item | As above, per side | `manifest-engine`, `price-table` |
| `manifest-ui` | `screens/manifest/` (new), its catalog and styles | A drawn tree you pan and zoom, built with React Flow (`@xyflow/react`), loaded lazily so the first-load budget holds, restyled to the game's look: four item states, the detail panel (price, arrival turn, needs, gives, opens), slots; keyboard and screen-reader path as a list | Component tests; Playwright: start, switch, locked, excluded; density and tap sizes on a phone | `manifest-engine`, `world-tabs` |
| `treaty-engine` | `engine/diplomacy/` (new: drafts, marks, clauses), schemas, order kinds | Proposal phase B1, first half: drafts with any parties, the eleven clauses, public or secret, marks and reveal, binding clauses at reveal, passage, trade agreements, subsidies, paid on delivery, the gift cap | A test per clause; forged and malformed drafts refused; unmarked counts as refused | `authority`, `entropy` |
| `pacts-trust` | `engine/diplomacy/` (pacts, ultimatums, breach, trust), report outcomes | Second half: pacts as groups, ultimatums with attached orders, breach detection from orders, the trust ledger and stance, expiry and notice | Breach tests per promise; an ultimatum refused runs its orders, signed drops them; ledger entries named | `treaty-engine` |
| `ai-diplomacy` | `ai/diplomacy/` (new), `ai.diplomacy` data for both scenarios | Motives as data; the scorer with reasons; "What would it take?"; drafting; keep-or-break with reason records; the leader brake | No computer treaty fails its own score from another party's side; score reasons add up; break rate checked by test fixtures (simulator only if the owner allows) | `pacts-trust` |
| `chat-engine` | `ai/chat/` (new), `voices` data for both scenarios (three voices for 1936; six shared by temperament for 1805: imperial, mercantile, cautious court, zealous, opportunist, rebel) | Proposal phase B2: grammar and word list, the answer planner, tell, hedge or lie, stock lines with variants, the log of stated intentions, sway | A scripted conversation per intent; same question and entropy give the same answer | `ai-diplomacy` |
| `world-tabs` | `screens/shell/TopCards.tsx`, World card, navigation | World gains tabs with icons, in the order Manifest (selected by default), Diplomacy, Standing; the bottom bar stays fixed | Component tests; keyboard order; density | `units-fold` |
| `diplomacy-ui` | `screens/diplomacy/` (new), its catalog and styles | The treaty builder (you ask, you offer), marks, the score behind a drop-down, the public trust ledger, the breach warning before any breaking order, report lines | A player builds a treaty, sees why it would be refused and fixes it (Playwright); warning before every breaking order (test per order kind) | `pacts-trust`, `ai-diplomacy`, `world-tabs` |
| `chat-ui` | `screens/diplomacy/chat/` (new) | Table, pair and group channels; persona and trust under the name; report and mute for people | Component tests; mute hides, report records | `chat-engine`, `world-tabs` |
| `server-diplomacy` | `src/server/http/` diplomacy actions, `src/server/socket/` | Proposal phase C3: drafts, marks and chat as server actions; live over the socket; marks hidden until results; abandoned drafts removed live | Two browsers negotiate, sign and see the same results (Playwright on the local API); a seat never receives another's secret clause (test) | `socket`, `diplomacy-ui`, `chat-ui` |

### Stage 5.4: teach and tune

| Card | Owns | Build | Accept | Needs |
|---|---|---|---|---|
| `tutorial` | `src/main/tutorial/` (new), its catalog | A guided first turn of the real 1936 game: about six pointed steps (open a place, tick units, attack, recruit, end the turn, read a battle), one line each, skippable, remembered | Step machine tests; play-tester completes it on a phone reading one line per step | `first-prompt`, stage 5.3 |
| `balance-tables` | scenario numbers only | Prices from the payback table for every item and clause; trust and trade numbers from the proposal | Loader and table tests. Simulator targets are checked only if the owner allows a run | stage 5.3 |
| `e2e-and-captures` | `e2e/`, `project/testing-screenshots.md` | Specs and captures for every new screen; the two-browser online game against dev | `npm run verify` green; captures list complete | all |

## 6. Stage checks (play-tester)

On the `m5r1` build at each stage tag:
- `npm run e2e:density`; screenshots of every new screen at 390 standard, 390 Large and 320, read by eye; desktop at 1440 and 3440 wide for the map.
- **The five-second test:** on a fresh game, say where you are, what is yours and what to do next, from the first screen only.
- From 5.2: a two-browser online game on the local API, then on dev: create, join, play three turns, miss a deadline, reconnect, install the app.
- From 5.3: build a treaty the computer refuses, fix it with "What would it take?", break a promise and read the report; start, switch and finish a Manifest item in both scenarios.
- Findings (what a person would trip on, where, a screenshot) go to the coordinator, who turns them into fix cards in the same stage.

## 7. Hand-back template

```
Card: <id>      Branch: <name>      Commit: <sha>
Built: <what now works, in player terms>
Tests: <new and changed test files; the card's acceptance tests: pass/fail>
Gates: lint <n errors> · typecheck <ok> · unit <passed/total> · coverage <branches %> · build <ok> · budget <kB> · density <rows per setting, if a screen>
Outside my card: <files touched outside Owns, and why; or none>
Decisions I made: <choices the card left open>
Left: <anything unfinished or uncertain>
Tokens: <your total so far>
```

## 8. Oversight, frugality and when to ask the owner

- **Decisions log.** The coordinator records every decision made without the owner (what, why, how to undo) in `milestone-5-decisions.md`.
- **Ledger.** `milestone-5-ledger.md`: per card, tokens used, review rounds, gate failures, state. Caps: 5M per stage, 20M in all; a card that passes 400k tokens is examined.
- **Frugality monitor.** Every 30 minutes while developers run, a script reads each running card's journal and `git log` and reports: no journal entry or commit for 30 minutes (stalled), or the same failing gate named three times (looping). At every hand-back the coordinator checks the ledger: a card over its share, a stage over 80% of its cap. The coordinator acts: a note, a redirect, the principal engineer, or stopping the card.
- **Ask the owner only when the wheels are spinning:** a card the principal engineer could not unblock, two approaches both failing their acceptance tests, a stage that will exceed its cap, or a choice that changes cost beyond the $50 budget. Everything else is decided and logged.

## 9. Logs

- **Agent journals.** Each developer appends to `build/logs/<card>/journal.md` in its worktree as it works (nothing under `build/` is committed; the coordinator copies a card's logs to the main checkout's `build/logs/m5r1/<card>/` before removing its worktree): a timestamped line for each step taken, each test run with its result, each decision and why, each dead end. One line per entry; written before moving on, so a stalled card shows where it stopped.
- **Command logs.** Long commands write their full output to `build/logs/<card>/<timestamp>-<command>.log` (`npm run ... 2>&1 | tee`), and the journal names the file. Nothing is summarised from memory.
- **Server-side game logs.** Every server action logs one structured line (JSON) to CloudWatch: time, stage, action, game id, turn, seat, outcome or refusal code, duration. No tokens, no email addresses, no chat text. Kept 30 days. Turn resolution logs its step timings and the count of orders, battles and refusals.
- **Client logs.** CloudWatch RUM: errors, page performance, named product events (game created, turn sent, tutorial step, install pressed).
