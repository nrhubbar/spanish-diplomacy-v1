# Milestone 5 Revision 3: tasks

**2026-12-12.** Revision 3 works through the owner's seventeen notes from the v1.0.x playtest, plus the quality audit from after Revision 2. It runs in waves:

1. **Wave 0:** the words. Factions, Back, Occupying forces, and tests that assert wording through catalog keys.
2. **Wave 1:** menus, buttons, credits, earnings, diplomacy, display names, the asynchronous server, the build and CI, test health, tuning data, and the monorepo evaluation.
3. **Wave 2:** Smithy, the sea engine, and the Manifest's new effects.
4. **Wave 3:** the 1805 sea data and map, and the deeper 1805 cards.
5. **Last:** e2e.

**Inputs:**
- The question page and its sources: `milestone-5-rev-3-ideation/`. The owner's answers are in the choices table below.
- The audit: `milestone-5-rev-2-audit.md`.

**Base:** `m5r3`, branched from `main` at `b5273717` (= `v1.0.2`). Read `CLAUDE.md`, `project/coding-principles.md`, this file and the audit.

**Limits:**
- **Tokens:** 10M, soft. The coordinator reports the running total after every merge.
- **Sims:** none. Tune the sea and the cards by hand. Unit tests check that the computer player builds, moves and fights with ships, and that it values the new card effects.
- **Judging play:** at most 50K tokens. Record suspicions for the playtest rather than investigating them.

**Rules for every worker:**
- Stay inside your Owns list.
- No sub-agents. No `npm run sim`. No Playwright unless your card says so; only one Playwright run on this machine at a time.
- Never push. Never use bare `git stash`. Stage files by path.
- Player-facing strings go in the i18n catalogs. Tests assert wording through `t(key)`, never pinned English (the wave 0 check enforces it).
- Tests never measure wall-clock time; use fake timers or an injected clock. No assertions that depend on real dice: use the seeded seams from `test-health`.
- Shell commands that could hang get `< /dev/null` and a bound.

**Gates:**
1. `npm run lint` with 0 errors, and `npm run typecheck`.
2. `(cd infra && npm run typecheck && npm test)` if you touch anything infra compiles.
3. While iterating: focused `npx vitest run <files>`.
4. Once at the end: `npm run test:unit -- --coverage.reportOnFailure`. Branches must stay at 93% or above.
5. `npm run build` and `npm run budgets:check`. A miss is reported to the owner; never raise a budget to pass.
6. After a schema change: `npm run spec:build`, then `spec:check`.

**Commits:** commit on your branch (`feat(<card>): ...` or `fix(<card>): ...`, ending with `Co-Authored-By: Claude <model> <noreply@anthropic.com>`). Then report: files, behaviour, tests, gate numbers, small fixes made in passing, and anything left.

## Device constraints

- Phones: 390×844 at Standard and Large text, and 320×640.
- Buttons are at least 56 px tall on touch (64 px at Large text) and 44/48 px with a mouse.
- `npm run e2e:density` checks the place card. Nothing in this revision may reduce its rows in view; this includes a sea zone's card.
- **Bundle budget** (`project/budgets.json`): the initial chunk must stay at or under 155 KB gzip. The Smithy client counts against it.

## The owner's notes (verbatim)

1. Make the entire credits section more self consistent; each modality of credit (music, font, code, map, etc) seems to use a different UI pattern. Make it consistent.
2. In the earnings dropdown, we should keep the existing territories section, but we should also add a Trade section. each row is a different faction and their flag and how much their trade contributes to the economy. there should be a expand button to see how that faction is contributing.
3. Remove "Rules", "Legend", and "Briefing" from ingame menu. Setting should have a gear icon, it looks like a sun/brightness icon now
4. move map layers to settings, units should be a toggleable layer
5. Diplomacy: 1/ Each option should be a single word; 2/ rename ground to territories 3/ instead of selecting districts(sub-terrs) in menu players should select territories. 4/ Military Access shouldn't specify territory
6. Sea revamp, this doesn't really apply to the spanish scenario. 1/ Naval Units trainable in terrirtoies with dockyards 2/ SeaZones, right now london is 1 turn away from gibraltar, this should take 2-3 turns, or atleast 1 of travel. We should have seazones, different types of boats, mostly follows the same rules as land combat. Some ships(maybe only for ww1/ww2) can provide shore support negating some of the amphibious penalty. SeaZones are like Terrs that don't belong to anyone and can't and don't provide resources. 3/ Units can walk on water, lets not implement troop transport limits right now.
7. Factions is the term for players. I read "sides" earlier, that should be "Factions". "Enemy" -> Occupying Forces. "<- all sides" should be "Back" in the diplomacy tab
8. Every button should be 1 word, most should be 1 icon + 1 word. We should aim to minimize the glossary/iconagraphy of our game and menus.
9. Treaty terms should be more tabularly formated.
10. The manifestation system is too shallow in napoleon, I want it to go 4-5 cards deep. Also, we should avoid cards like "pay 4 funds get 1 infantry" when thats how much the unit friggin costs. There should be other perks, get 1 unit AND get a discount or bonus. Or other consequenses, yes you get 2 units, but you'll lose trust with faction X or you won't be able to manifest this other card.
11. Players should be able to register a Display Name, they should be unique, this is what shows up in chat with their faction's flag in parens next to it.
12. Create game, and any loading text should have a small animation; maybe Creating your game. -> Creating your game.. -> Creating your game... -> etc.
13. Lets evaluate Moon and Proto for monorepo technologies, I think we may want to adopt something for stronger patterns and maintaining separation of concerns.
14. I want us to leverage Smithy, amazon's typing idl, for types that exist on the server and in the client; as well as for client/sdk generation
15. Our game should be bunlded and minified in dev and prod; I opened up prod and can our app.tsx in sources.
16. CreateGame should be asynchronous; it should return an ID that the player can then use to query/poll GetGame. Whatever CreateGame is doing, I think its timing out. Turn evaluation may need to be similarly async; so the lambda can run longer than API-G's limit.
17. Very very light logs in our servers, I'd like a little more verbosity.

On 16, the owner added: "we don't need to even verify; because it's just straight up the wrong architecture."

## The owner's choices (2026-12-12)

| # | Choice |
|---|---|
| L1 | 10M tokens, soft, reported at each stage. |
| L2 | The sea and the deeper 1805 cards are a second wave in this revision. |
| L3 | No sims. Tune by hand, and unit-test the computer's naval moves. |
| C1 | **A card per work**, in every Credits section. |
| E1 | An expanded trade partner reads, one line each: `10% × Spain's income = 3`, `Expires in 5 turns`, `Connected by the border at Pyrénées`. |
| E2 | Trade shows in the Manpower view only where the scenario trades manpower. **Territories and Trade fold, and a folded section shows its sum.** |
| M1 | **Rules, Legend and Briefing are removed from the game entirely.** |
| M2 | Layer presets dropped: just the switches. |
| D1 | The fourteen kinds: Payment, Subsidy, Territories, Item, Access, Trade, Peace, Defence, Coalition, Join, Attack, Service, Withdraw, Books. |
| D2 | **Only territories the giver holds whole** can be handed over. A territory can be given even if the giver has units in it; those units start a crisis (O2). |
| T1 | Terms as a table, From, Gives, To: one row per term. |
| W1 | "Occupying forces" on the place card's forces heading and counts. Other sentences name the faction. |
| W2 | One word on every button. Icon plus word on main actions and menu rows. Close is the × alone. |
| W3 | Icons: a written guideline only (`project/icons.md`), no check. |
| S1 | **Fine zones, about 25.** A zone is about what a flotilla sails in one turn (1805 turns are a fortnight). |
| S2 | **Speed by type**, in scenario data. Start with: armies at sea 1 zone a turn, gunboats 1, ships of the line 2, frigates 3. The numbers are tunable. |
| S3 | Ship of the line, Frigate, Gunboat. |
| S4 | **An army can't enter a zone holding a fleet of a faction it is at war with.** |
| S5 | Shore support is scenario data. For 1805, see O4: small, Ships of the line only. |
| S6 | **Port** trains Gunboats. Upgrading to **Dockyard** allows Frigates; **Dry dock** allows Ships of the line. A port can also become a **Commercial port**, which raises sea trade from 10% to 20%. Trade: see O1. Exclusive lines: see O3. |
| S7 | Spain 1936 keeps today's direct sea links. |
| F1 | **Common trees go 4–5 deep, so every faction has at least one deep tree. The seven great powers each have 3 or 4 trees that deep.** Minor factions keep their other trees at 2–3. |
| F2 | Units plus a discount or bonus. Trust lost with a named faction. Trust gained with a named faction. Shuts another card. A later cost (income or manpower over some turns). |
| N1 | 3 to 20 letters, numbers, spaces or hyphens. Unique, ignoring case. Can be changed any time; the old name is freed. |
| N2 | Names show in chat, lobby seats, the games list (host) and the turn report (who played each faction). |
| N3 | A short blocklist; refused with a plain message. |
| A1 | **Step Functions, as API → DynamoDB → EventBridge Pipe → Step Functions. The APIs only talk to the data store.** |
| A2 | The existing socket pushes "ready" and "resolved". GetGame polling is the fallback when the socket is down. |
| A3 | A log level per stage: debug in dev, info in prod. |
| X1 | **Smithy, full adoption in this revision:** all actions modelled, client and server generated, Zod API shapes removed. |
| X2 | Moon and proto: an evaluation doc only. |
| Q1 | Audit findings taken on: 1 (seeded dice, invariants), 2 (wording through keys), 3 (request timeout), 4 (prod needs dev), 8 (phone Playwright), 9 (tuning into data), 10 (dropped server failures, purge backoff), 13 (test hygiene). |
| Q2 | No dev test users. A skipped dev API run prints a `::warning::`. |
| Q3 | The tutorial's goal holds only from the end of turn 3. |
| Q5 | Map labels are measured in the browser, once per font. |

### Follow-ups (answered 2026-12-12)

| # | Question | Answer |
|---|---|---|
| O1 | The trade formula. | **Each partner earns 10% of the partner's income** (asymmetric; the percent is scenario data). A Commercial port raises it to 20% for sea-linked trade. |
| O2 | A territory is handed over while the giver has units in it. | **A crisis** (`engine/d20/crisis.ts`), the same as after a combined attack without Military Access. The receiver is the holder, the giver the other faction. Next turn the players either sign Access or move the units out; otherwise the crisis runs its course as today. |
| O3 | Are Commercial port and Dockyard exclusive? | **Exclusive:** a port follows the naval line (Dockyard, then Dry dock) or the commercial line. |
| O4 | Shore support in 1805. | **Small, Ships of the line only:** a Ship of the line in the zone next to a landing cancels 1 of the −4 amphibious penalty. Historically, ships did support landings in this era (Aboukir in 1801; Copenhagen in 1807, with bomb vessels), with short-ranged guns and a modest effect. |

## Owner steps

1. **After `async-infra` merges, at the computer:** apply the updated dev policy files. They gain EventBridge Pipes, Step Functions and DynamoDB Streams, scoped to `SpanishDiplomacyDev*`.
   - `aws iam create-policy-version --set-as-default --policy-arn arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-cfn-exec --policy-document file://infra/bootstrap/dev-cfn-exec-policy.json`
   - The same command for the boundary (`spanish-diplomacy-dev-boundary`, `dev-boundary-policy.json`), which also changed. The `-data` policy is unchanged.
   - Then `STAGE=dev AWS_PROFILE=<admin profile> mise run infra:policies` should report every policy live as committed.
   - Delete the oldest non-default version first if a policy already has 5.
2. **At the end:** playtest on dev, then tag `v*` from `origin/main`. Check `mise x -- git log -1 origin/main` first.

## Cards

Worktrees sit beside the repo as `../spanish-diplomacy-v1-m5r3-<card>`, on branches `m5r3-<card>`. Each wave branches from `m5r3` after the previous wave has merged. Wave 1 cards branch together; where two cards touch the same file, the table says who owns it.

### Wave 0

| Card | Model | Owns | Build |
|---|---|---|---|
| `words` | Sonnet | `src/main/i18n/en/*` (text only), and the wording assertions in `src/test/`, `e2e/` and `integration/`. New: `scripts/check-test-wording.mjs` and its `package.json` script, added to `verify`. | 1. "side"/"sides" meaning a player becomes "faction"/"factions" in every catalog string (about 240 lines). `shell.turn.allSides` becomes "All factions". `diplomacyScreen.back` and `chatScreen.back` become "Back". 2. W1: `card.enemyTitle` becomes "Occupying forces"; `card.enemyUnits`, `card.enemyCount` and `card.fighters` read the same way. The other "enemy" strings (`air`, `goals.enemyNext`, `manifestScreen.setback`, `refusals.enemyGroundOnTheWay`) take a `{faction}` parameter: update their callers and tests. 3. Audit finding 2: every test assertion that pins an English sentence of 3 or more words (about 240 in client tests, about 67 in engine tests) asserts through `t(key, params)` or a refusal code instead. Engine tests stop importing presentation describers to do it. 4. `check-test-wording.mjs` fails on a string literal of 3 or more words inside `expect(...)`, `getByText(...)`, `getByRole(..., { name })` or `toHaveText(...)` in `src/test/**` and `e2e/**`. Allow the ones that are not player text (ids, file names) by a short inline marker, `// wording-ok: <reason>`. |

### Wave 1: parallel

| Card | Model | Owns | Build |
|---|---|---|---|
| `menu-settings` | Sonnet | `screens/shell/useMore.tsx`, `MoreList.tsx`, `MenuDialog.tsx`, `LayerSwitches.tsx`, `SettingsScreen`, `components/header/ShellIcon.tsx`, `presentation/board/layers.ts`, `state/mapLayersSlice.ts`, `map/MapLayers.tsx`, `map/detail.ts`, the Rules, Legend and Briefing screens (deleted) and their catalogs, a new `components/LoadingText.tsx` | 1. Delete Rules, Legend and Briefing (M1): screens, routes, catalog keys and tests. 2. The Settings icon becomes Lucide's `settings` cog, everywhere ShellIcon `gear` is used. 3. A **Map** section in Settings holds the switches (M2, no presets), in this order: **Units** (new layer, default on; when off, `MarkerLayer` unit stacks and `UnitStackLayer` are not drawn; battle marks follow Battles), Districts, Rail (only if the scenario has rail), Roads, Orders, Battles. The menu's "Map layers" row goes. The chosen layers persist as today; a stored preset maps to its switches. 4. `LoadingText`: the catalog sentence without its full stop, plus dots cycling `.`, `..`, `...` (CSS animation, 1.2 s cycle). Under `prefers-reduced-motion` it shows `…` and holds still. The accessible text is the sentence with `…`. Use it for every loading string the UI explorer listed: `online.new.creating`, `home.loading.board`, `app.loadingMap`, `shell.world.loading`, `manifestScreen.loading`, `online.loading.screen`, `online.games.loading`, `online.lobby.loading`, `home.credits.softwareLoading`, `online.join.finding`, `online.join.asking`, `online.join.taking`. 5. Q5: `map/detail.ts:164` measures each label with canvas `measureText`, cached by font and size, instead of `length × px × 0.68`. jsdom has no canvas, so tests inject the measurer. Run `e2e/mapClutter.spec.ts` locally on this Mac (Playwright allowed, chromium): it must pass. |
| `buttons` | Sonnet | Button labels and icons in `screens/` and `components/`, **except** `screens/diplomacy/` (owned by `diplomacy`) and the menu rows (owned by `menu-settings`); a new `project/icons.md` | W2: every button label is one word. Main actions and menu rows get icon plus word, through `MenuButton` or `ShellIcon`. Close is the × alone, with an aria-label. Where one word loses meaning, the heading or the plain-words line carries it; buttons never do. Examples: "Give the order" → **Order**; "Join the fight" → **Join**; "Join with a code" → **Code**; "Install the app" → **Install**; "Try again" → **Retry**; "Create game" → **Create**; "Delete game" → **Delete**. `project/icons.md` (W3) lists one icon per verb (Send, Back, Close, Order, Join, Create, Delete, Retry, Install, Save, Settings, Exit, Pause, ...); keep to it. |
| `credits-earnings` | Sonnet | `screens/CreditsScreen.tsx`, `screens/shell/MapCredits.tsx`, `SoftwareCredits.tsx`, `audio/credits.ts`, `styles/_credits.scss`, `components/header/Ledger.tsx`, `presentation/economy/ledger.ts`, a new engine export `tradeBreakdown` in `engine/diplomacy/income.ts` (that function only), the `home` and `app.ledger` catalogs | 1. C1: every Credits section (Music, Sound effects, **Fonts** as its own section, Icons, Maps, Software) is a list of cards. Each card shows the work's name (serif), "author · licence", and a Source link. Software cards fold their licence text under a "Licence" toggle. Fonts has one card: "Your device's fonts", "Not bundled". The audio credit text moves from `credits.ts` into the `home` catalog. 2. Earnings (E1, E2): the Funds view is titled **Earnings**. It has a **Territories** section (today's territory rows), a **Trade** section and **Spending** (Raids, Carried over, Builds, Replenish, Upkeep), then Next turn. Territories and Trade fold, and a folded section shows its sum on its heading. Trade has one row per partner: flag, name and amount. Expanding a row shows one line each: `{percent}% × {partner}'s income = {amount}`, `Expires in {turns} turns` (or "No end"), `Connected by the border at {territory}` / `by sea from {port}`. 3. `tradeBreakdown(scenario, state, factionId)` returns `[{ partner, treatyId, percent, basis, gain, expiresInTurns, link }]`. `income.ts`'s payment uses it, so the view and the payment can't drift. The formula stays today's until `sea-engine` changes it (O1); the view only prints what the function returns. Manpower shows Trade only if the scenario trades manpower. |
| `diplomacy` | Sonnet | `screens/diplomacy/` (Builder, ClauseRow, DraftCard, SideCard and the rest), `presentation/screens/diplomacy/clauseKit.ts`, the passage and hand-over parts of `engine/diplomacy/` and their AI counterparts in `ai/diplomacy/`, the `diplomacyScreen` and `diplomacy` catalogs | 1. D1: the fourteen choice labels as listed, one word each. 2. "Ground" becomes **Territories** in labels and clause sentences. 3. D2: the hand-over clause offers only territories the giver holds whole (every district). The clause stores `territoryId` only: drop `subTerritoryId` and bump the save version with a migration. With units of the giver inside, the hand-over starts a crisis (O2): call the existing crisis start in `engine/d20/crisis.ts` with the receiver as holder and the giver as the other faction. Add an engine test, and one that granting Access settles it. 4. Access (passage) names no places: it covers every territory the giver holds for the treaty's length. Remove `territoryIds` and the `refuseTooManyPlaces` limit, and update the engine's crossing check and the AI's drafting and valuation. Schema: `spec:build`. 5. T1: terms as a table (From, Gives, To) in `DraftCard` and the treaty view; duration as the table's caption. 6. This screen's buttons: one word with icons per `project/icons.md`. |
| `names` | Sonnet | New `src/server/http/profile.ts`; profile and name items in `src/server/store/` (both platforms); `src/main/game/api.ts` (new actions only); the online screens' name prompt and Settings entry; chat `Message.tsx`; lobby seats; games list; report "played by" | N1–N3. Store: a `PROFILE#<playerId>` item and a `NAME#<lowercased name>` item, written in one transaction with `attribute_not_exists(PK)` (the invite-code pattern). Changing a name deletes the old NAME item in the same transaction. Actions: `GetProfile` and `SetName` (refusals: `name-taken`, `name-invalid`, `name-blocked`). Rules: 3–20 characters `[A-Za-z0-9 -]`, trimmed, single spaces, unique ignoring case. Blocklist: `src/server/app/nameBlocklist.ts`, matched after lowercasing with spaces and hyphens removed. The first time a person goes online with no name, a "Your name" screen asks for one; Settings can change it. Shown as "Name (flag)" in chat, on lobby seats, as the host in the games list, and in the report's "played by". Computer factions keep the faction name with "computer". Integration tests: taken, blocked, change frees the old name. |
| `async-app` | Opus | `src/server/http/lobby.ts`, `play.ts`, `src/server/app/` (turn, compose, ports), `src/server/turn/`, a new `src/server/worker/` (the work functions), the local platform's job runner, `src/main/game/online.ts`, `src/main/remote/` (client and transport), and server logging | A1: the APIs only write the data store. 1. **CreateGame** writes the game with status `SETTING_UP` and replies at once with `{ gameId, status }`. The setup work (everything that ran in the request: scenario load, the first plans) moves to `worker/setupGame(gameId)`, which ends by writing status `LOBBY`. 2. **End Turn:** the last `StopSeat` writes the turn as due and returns; nothing resolves in the request. `worker/resolveTurn(gameId, turnNumber)` wraps today's `resolveIfReady`, which is already idempotent. The scheduled sweep stops resolving: it marks overdue turns due, and the same path picks them up. 3. A `Jobs` port: cloud is a no-op (the stream drives the work); local runs the same worker functions in process after the write, asynchronously. Local integration suites then poll. 4. A2: after the work, the existing socket notify pushes `game-ready` and `turn-resolved`. The client follows CreateGame by waiting for the push, falling back to polling GetGame. Polling backs off from 2 s to 10 s; no test asserts timing. `LoadingText` shows meanwhile. 5. Audit finding 3: `transport.ts` uses `AbortSignal.timeout(15 000)`; a timeout takes the existing "network" retry path, except CreateGame, which still is never retried. 6. Audit finding 10: `resolve.ts:310-315` checks the save result, the `after-commit-failed` log carries `describeError`, and the purge's resend gets jittered backoff through the injected `sleep` and `random`. 7. A3: the log port gains a level (`debug`, `info`, `error`) and `LOG_LEVEL` (default `info`). Info lines add the request id, a cold-start flag, retries, and step timings: scenario load, planning, store. Debug adds each computer faction's planning summary as counts by order kind. Never emails, player ids, orders, chat or dice. Coordinate with `async-infra` on the stream filters below. |
| `async-infra` | Opus | `infra/lib/` (the game-api, turn and monitoring stacks, plus a new workflow stack if cleaner), `infra/test/`, `infra/bootstrap/*.json`, `infra/README.md` | A1 in CDK: 1. **DynamoDB Streams** on the table (`NEW_IMAGE`). 2. **An EventBridge Pipe** from the stream to a **Standard Step Functions** state machine. It filters to game items with status `SETTING_UP`, and to turns newly marked due; agree the exact attribute names with `async-app`. The pipe's dead-letter queue is alarmed. 3. **The state machine:** a Choice on the job kind, then a Task invoking the worker Lambda (`setupGame` or `resolveTurn`, 2-minute timeout, today's turn-function size). Retry with backoff on errors; on final failure, Catch writes status `STUCK` and fails, which an alarm on `ExecutionsFailed` reports. 4. The API Lambda loses any right to the worker and to Step Functions: it only reaches the table, KMS and the socket. 5. `LOG_LEVEL` per stage: dev `debug`, prod `info`. 6. Dashboard widgets for executions started, failed and duration. 7. The dev exec and data policies gain exactly what the new resources need (`pipes:*` on `SpanishDiplomacyDev*` pipes, `states:*` on its state machines, `dynamodb:*Stream*`, and `iam:PassRole` for the pipe and state-machine roles). `infra/test/policy-coverage.test.ts` must pass with no new exclusions. Owner step 1 applies the policies. 8. Audit finding 6 is not in scope. |
| `build-ci` | Sonnet | `vite.config.ts` (build block), the static-site stack's asset upload (the `exclude` only), `.github/workflows/ci-cd.yml`, `vitest.integration.config.ts`, `package.json` scripts `test:e2e`, `playwright.config.ts` | 1. Item 15: `sourcemap: "hidden"`. Maps are built but not referenced; the site upload excludes `*.map`, and CI uploads them as an artifact kept 30 days. Same in dev and prod. Add a test (or a build check) that no shipped JS ends with a `sourceMappingURL` comment. 2. Audit finding 4: `deploy-prod`'s first step requires a successful "Verify dev" job for `$GITHUB_SHA` (`gh api`), and fails with a plain message otherwise. 3. Q2: a skipped dev API run prints `::warning::` and says why. 4. Audit finding 8: `test:e2e` also runs the phone specs (`reportPhone`, `mapClutter`, `economy`, and any tagged `@phone`) on `mobile-chromium`. |
| `test-health` | Sonnet | `integration/`, the local platform's dev seams (`x-dev-*`), `e2e/tutorial.spec.ts`, `src/main/game/localHost.ts` (the e2e entropy hook only), the tutorial scenario's victory goal, and the test files named below | 1. Audit finding 1: an `x-dev-seed` request seam on CreateGame (local platform only, refused elsewhere), so each test game gets its own seeded entropy. Playwright: in `MODE === "e2e"`, expose a seeded entropy for local games, the way `__e2eStore` is exposed. 2. Turn the chance assertions into invariants: `lifecycle.api.ts:124` and `190-212`, Europe in `wholeGame.api.ts` (`mayEnd`, no pinned turn 4), "some seat attacked", `contract.api.ts:570-577`. 3. The tutorial spec becomes pinned tests on fixed seeds: one that plays turn 1 and meets turn 2's first lesson (after Q3 no game can end before turn 3), and one that holds Sevilla and Córdoba at the end of turn 3 and sees the win. 4. Q3: the tutorial goal adds the condition "turn 3 or later". Check that the goal language supports `turn-at-least`, and add it if not. 5. Audit finding 13: strip revision and rule codes from test names and files (`combatAirFixes`, `review.test.ts`, "U-5, Revision 2", "B4, M2, D17"). Delete or replace `engine/pipeline.test.ts:58-77` with a behavioural time-ran-out test. Make `ai/memory.test.ts` read memory through a public seam, without mocking planners. In `pwa/pushButton.test.tsx:97`, await the probe instead of sleeping. Move the hottest single-rule engine suites (d20 sides, movement rules) to the `tiny` or `battlefield` fixtures. |
| `tuning-data` | Sonnet | `src/main/scenarios/schema/` (new optional blocks), `engine/economy/pricing.ts`, `ai/diplomacy/value.ts`, `draft.ts`, `crisis.ts` (constants only), `keep.ts`, `ai/chat/plan.ts` (constant reads only) | Audit finding 9, with no behaviour change: the defaults equal today's numbers, and the golden and AI tests stay green unchanged. 1. An optional `pricing` block in the scenario schema, read through one `priceConstantsOf(scenario)`. `gameTurns` comes from `victory.endTurn`. Delete the stale "when those cards merge" comment. 2. An optional `ai.diplomacy.thresholds` block, read through one helper: trust cut-offs (55, 35/65), hostility levels (0.3/0.5/0.7), odds (0.35/0.25), and the transfer cap of 30. `spec:build`. |
| `monorepo-eval` | Sonnet | New `project/monorepo-evaluation.md` only | X2: evaluate moon (task runner, project graph, dependency constraints by tag, caching, CI) and proto (versions) for this repo. Compare with what exists: npm scripts, the ESLint layer fences, mise. Also weigh npm workspaces and Turborepo or Nx as baselines. Propose a project split (engine, scenarios, ai, client, server, infra) and say what it would enforce that the ESLint fences don't. Recommend: adopt, adopt part, or don't, with a migration cost and a step plan. No code changes. |

### Wave 2: after wave 1 merges

| Card | Model | Owns | Build |
|---|---|---|---|
| `smithy` | Opus | New `model/` (Smithy IDL), `smithy-build.json`, `mise.toml` (Smithy CLI, Java and Gradle if needed), a codegen script and npm script, the generated client and server packages, `src/server/http/` (handlers re-signed), `src/main/remote/` (calls through the generated client), and `src/main/game/api.ts` (removed) | X1, full adoption. 1. Model every HTTP action, including `names`' and `async-app`'s, in Smithy: RPC as `POST /{Action}` with JSON bodies, so routes and infra stay the same. Model constraints (lengths, patterns, enums) and the refusal codes as errors. 2. Generate the TypeScript client and the server SDK (smithy-typescript). Handlers implement the generated operation interfaces, and the server validates through the generated validators. Zod's API request schemas go, and `remote/` calls the generated client; reply validation comes from the generated deserializers. 3. The infra action list derives from the model. 4. Socket messages stay as they are (not in scope); note it for later. 5. **Bundle:** measure the initial chunk. If the generated client takes it over 155 KB gzip, lazy-load the client with the online screens. If it is still over, stop and report to the owner with the numbers. 6. CI builds the model and checks the generated code is current (as `spec:check` does). Integration suites unchanged and green. |
| `sea-engine` | Opus | `src/main/engine/` (movement, combat sites, recruitment by building, visibility, trade income), `src/main/ai/` (naval planners), the scenario schema for sea zones, ships, buildings and shore support, and their tests | S1–S7, the engine only, general across scenarios. 1. **Sea zones:** a territory kind `sea`. Held by nobody, pays nothing, no districts. Zones connect to zones and to coastal territories through their ports. 2. **Ships:** a unit kind `naval`, with `seaMoves` per type in data; armies at sea use `movement.armyAtSea` (S2). Ships move only through zones and their own or allied ports. 3. **Armies at sea** walk zone to zone, with no transport limit. They can't enter a zone holding a fleet of a faction they are at war with (S4). An army in a zone when such a fleet arrives fights at the scenario's `atSeaDefence` modifier (1805: −4) and can't attack ships. Landing works as today (port or amphibious). 4. **Naval battles:** in a zone, under the d20 land rules, between fleets at war. 5. **Shore support:** a per-type value in data that cancels part of the amphibious penalty for a landing from an adjacent zone. 1805: a Ship of the line cancels 1 point (O4). 6. **Buildings** (S6, O3): Port (the existing improvement, level 1 or more) trains Gunboats; Dockyard (needs a Port) trains Frigates; Dry dock (needs a Dockyard) trains Ships of the line. Commercial port (needs a Port; exclusive with Dockyard per O3) raises that faction's sea-linked trade percent. A ship is raised in its port's territory and moves out to an adjacent zone; ships in a port whose territory is taken are destroyed. 7. **Trade (O1):** each partner earns `percent` of the partner's income (10%, scenario data), 20% for sea-linked trade through the faction's Commercial port. Change it in `tradeBreakdown`, so the Earnings view follows. 8. **The computer** builds ships where it has the buildings, escorts or blocks armies at sea, and fights for zones. Unit tests show each on a small fixture. Spain 1936 is unchanged (S7). Its existing direct sea links keep working; test it. |
| `manifest-effects` | Sonnet | `src/main/scenarios/schema/manifestSchema.ts`, `engine/manifest/`, the loader's manifest checks, the AI's manifest valuation, their tests | F2: 1. New effects: `trust-change` (`{ factionId, amount }`, positive or negative) and `later-cost` (`{ resources, turns }`, paid each turn). The engine applies both; tests for each. 2. The chain cap rises from 3 to 5. 3. The break-even check: a card with `grant-units` must cost less than the units' recruit price, or carry a bonus effect besides the units, or carry a trade-off (`trust-change` below zero, `later-cost`, or `excludedBy`). The loader fails with the card's id. Today 1805 fails this check by design; `cards-*` fix the data. Until they merge, gate the check behind a schema flag on 1805, so the main branch stays green. 4. The computer values `trust-change` (by the named faction's importance to it) and `later-cost` (discounted by turns). |

### Wave 3: after wave 2 merges

| Card | Model | Owns | Build |
|---|---|---|---|
| `sea-data` | Sonnet | `src/scenarios/third-coalition-1805/scenario.json` (sea parts), its sea-zone list | About 25 zones (S1), each about a fortnight's sailing for a flotilla. For example: North Sea N and S, Skagerrak, Baltic W and E, Dover Strait, Western Channel, Irish Sea, Biscay N and S, Finisterre, Lisbon coast, Strait of Gibraltar, Alborán, Balearic, Gulf of Lion, Ligurian, Tyrrhenian N and S, Adriatic N and S, Ionian, Aegean, Levant. The 90 direct sea links become zone connections. Starting fleets roughly as at Trafalgar (October 1805) for the United Kingdom, France and Spain, plus the Russian, Ottoman and Danish fleets. Ship stats and costs tuned by hand; Ports, Dockyards and Dry docks as history suggests (Portsmouth, Plymouth, Brest, Toulon, Cádiz, Ferrol, Cartagena, Kronstadt, Copenhagen). London to Gibraltar for a ship of the line takes 2–3 turns. |
| `sea-map` | Sonnet | The map source and build scripts for 1805's sea zones (geojson in LFS), the sea zone's look on the map, and its place card | Zone shapes drawn from the zone list, light and dashed like the mockup, tappable. A zone's card shows the fleets and armies in it and the moves out, with no economy rows. Density: `npm run e2e:density` must not lose rows. |
| `cards-a` | Sonnet | 1805 manifest parts for France, United Kingdom, Austria, Russia, plus `common` | F1, F2 and the break-even check. The common trees go 4–5 deep (every faction gets at least one deep tree). Each of these four powers gets 3–4 trees 4–5 deep, with perks and trade-offs (discount, trust lost or gained with a named faction, later cost, exclusions). Fix every break-even card in these files. `npm run manifest:build:1805`. |
| `cards-b` | Sonnet | 1805 manifest parts for Prussia, Spain, the Ottoman Empire, and every minor faction's break-even cards | The same for Prussia, Spain and the Ottomans. Minors: fix break-even cards only. Then remove the schema flag from `manifest-effects`, so the check runs on 1805. |

### Last

| Card | Model | Owns | Build |
|---|---|---|---|
| `e2e` | Sonnet | `e2e/` | Specs and captures: Settings › Map, the Earnings sections, Credits cards, the diplomacy one-word builder and terms table, the name prompt and chat names, creating a game asynchronously (the loading text), and a sea zone's card and a ship moving. Visual baselines through the CI workflow. |

## Coordinator (this session)

- The owner steps, and checking the policies were applied.
- One `diff-reviewer` review per card.
- Merges in wave order, with the full checks after each wave.
- The token total after each merge.
- Then the dev deploy (the Step Functions path included), the owner's playtest, and the release.
