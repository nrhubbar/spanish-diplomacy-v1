# Milestone 5 Revision 2: tasks

**2026-12-09.** Revision 2 has two parts:

1. **A total refactor**, done first and bottom up, so that playtest feedback and new scenarios land faster.
2. **Then the features on clean code:** the main menu, the online lobby, a tutorial scenario with a longer guide, and one Credits page.

Alongside both, the dev workarounds come out and every stack deploys, so the revision ends with a build that can go to production after the owner's playtest on dev.

**Inputs:**
- The question page and its sources: `milestone-5-rev-2-ideation/`.
- The code review the refactor works from: `milestone-5-rev-2-ideation/code-review.md`.

Base: `m5r2`, branched from `main` at `66f0bb8`. Read `CLAUDE.md`, `project/coding-principles.md`, the code review and this file.

**Limits:**
- **Tokens:** 6M, soft, including the code review's 0.7M. The coordinator reports the running total after every merge.
- **Sims:** none.
- **Judging play:** at most 50K tokens. Record suspicions and gaps for the owner to look for in the playtest, rather than investigating them.

**Rules for every worker:**
- Stay inside your Owns list.
- No sub-agents. No `npm run sim`. No Playwright unless your card says so; only one Playwright run on this machine at a time.
- Never push. Never use bare `git stash`. Stage files by path.
- Player-facing strings go in the i18n catalogs.
- Tests never measure wall-clock time; use fake timers or an injected clock.
- Shell commands that could hang get `< /dev/null` and a bound.

**Gates:**
1. `npm run lint` with 0 errors, and `npm run typecheck`.
2. `(cd infra && npm run typecheck)` if you touch anything infra compiles.
3. While iterating: focused `npx vitest run <files>`.
4. Once at the end: `npm run test:unit -- --coverage.reportOnFailure`. Branches must stay at 93% or above.
5. `npm run build`.
6. After a schema change: `npm run spec:build`, then `spec:check`.

**Commits:** commit on your branch (`refactor(<card>): ...` or `feat(<card>): ...`, ending with `Co-Authored-By: Claude <model> <noreply@anthropic.com>`). Then report: files, behaviour, tests, gate numbers, small fixes made in passing, and anything left.

## Device constraints

- Phones: 390×844 at Standard and Large text, and 320×640.
- Buttons are at least 56 px tall on touch (64 px at Large text) and 44/48 px with a mouse.
- `npm run e2e:density` checks the place card. Nothing in this revision may reduce its rows in view.
- Bundle budget: `project/budgets.json`. The icons and the click sound fit inside it. Menu music streams like the game's music and stays out of the first load.

## The owner's notes (verbatim)

1. Rework main menu: Add music and sfx on button click; every button 1 word "Create a Game" -> {desktop/phone icon depending on users device} Local (this button remains red) and new button {world icon} Online; this includes the lobby CX, ability for user to share an invite link that will deeplink players into the lobby or share a code that allows people to join a lobby. Lobby should have a chat between human players. Players need to be able to "ready up". Players choose which faction they want to play as. The main menu is offcenter on landscape screens. There should also be a {teacher icon} Tutorial button that puts a player into a tutorial spanish diplomacy game. Lets add a new scenario for Spanish War 1936 Tutorial, reduce starting forces of Northern and Southern forces, update their AI to make them really passive. Give Republic +3 Roll bonus.
2. Whats the difference between Credits and Map Sources, there should be a single "Credits" button on the main menu that shows Depedent Libraries, Map Sources, Music, etc. everything that needs a source and license listed. Remove credits from settings. Add "back" button for settings at top of menu. Settings should have a gear icon
3. Since I am now at my computer, the first thing I want to do is undo all the hacks we did to get Dev working and I want to get all the stacks working (alarm and dashboards). Hopefully by the end of Rev2 we'll have a build we can push to prod
4. Most importantly I want to do a bottom up review of our architecture and code. I've taken a peak at a few files and all of them were below my bar. Please use the rubric and grade the code base, when implementing rev2 we'll do a total refactor to clean things up. This will help us implement playtesting feedback faster and add new scenarios more effeciently, with a cleaner codebase.

## The owner's choices (2026-12-10)

| # | Choice |
|---|---|
| L1 | 6M tokens, soft, reported at each stage. |
| L2 | No sims; unit tests check the tutorial's passive sides. At most 50K tokens on judging play: record suspicions and gaps for the playtest. |
| M1 | Landscape menu: **one centred column** (the phone column, truly centred). |
| M2 | Lucide SVG icons (ISC), credited. |
| M3 | Menu music: one of the four Scott Buckley tracks. It starts on the first tap, plays on the menu, lobby and setup screens, then gives way to the game's playlist. |
| M4 | Click: Kenney Interface Sounds (CC0), at the Effects level. |
| M5 | The click plays on menu and screen buttons only. Game controls keep their own sounds. |
| O1 | Lobby on a phone: tabs (Sides, Chat with an unread count), with Ready and the host's Start in a bar that never scrolls. |
| O2 | The host presses Start once every person is ready. Changing side clears Ready. |
| O3 | Sides nobody took are played by the computer. |
| O4 | The lobby chat carries on as the table's chat in the game. |
| T1 | Tutorial package: **a full copy of Spain, edited**. |
| T2 | **A longer guide:** one or two mechanics a turn, taking the player through to winning. It teaches by problem solving, showing a mechanic when the player needs it: Air Support when they need it, building farms when manpower runs low, negotiating a peace with the North, and the Manifest cards. |
| T3 | The North's and South's units are halved. |
| T4 | The computer sides never attack; they hold and defend. |
| T5 | The Republic gets +3 attacking and defending. |
| T6 | A short goal: take two named cities in about 5 turns, then a win screen. A simpler win threshold for the Republic. |
| C1 | Software libraries are generated at build from what the app ships. |
| C2 | Credits is one page of closed sections: Music, Sound effects, Maps (per scenario), Icons and fonts, Software. |
| I1 | An offline policy coverage test, plus a check before deploying that the live policy versions match the files. |
| I2 | Not answered. The coordinator's default: the raised test caps and the 60-minute CI job limit are revisited with the test-speed work. The deadline and early-win API test changes stay; they are correct behaviour. |
| I3 | Production at the end of Revision 2, after the owner's playtest on dev, with a release checklist in the README. |
| R1 | **Total refactor: the must and nice lists**, except that CSS follows R7. |
| R2 | Refactor first, bottom up; then the features on clean code. |
| R3 | No sample first; work from the review's list. |
| R4 | Ticket and milestone codes come out of comments; the reason stays in plain words. |
| R5 | **Small behaviour fixes are allowed in passing**, each logged in the card's report and in its own commit. |
| R6 | Guardrails: **only Prettier, checked in CI.** "We don't need to go overboard with the guardrails and checks": no new function-length, file-length or ticket-name lint rules. |
| R7 | Stylesheets: dead styles out and tokens in (spacing, z-index, breakpoints); layout untouched; baselines unchanged. |
| R8 | Not answered: nothing to add. |

## Owner steps

1. **Now, at the computer:** apply both dev policy files. They already hold the stream-mapping tag grant and the `cloudformation:DescribeStacks` grant. From `spanish-diplomacy-v1`, run:
   - `aws iam create-policy-version --set-as-default --policy-arn arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-cfn-exec --policy-document file://infra/bootstrap/dev-cfn-exec-policy.json`
   - the same command for `spanish-diplomacy-dev-cfn-exec-data`, using `dev-cfn-exec-data-policy.json`.

   Delete the oldest non-default version first if a policy already has 5.
2. Run this read-only check of prod's CloudFormation role: `aws iam list-attached-role-policies --role-name cdk-hnb659fds-cfn-exec-role-756988898359-us-east-1`.
3. The one-time deploy-role change the pre-deploy check needs: `iam:GetPolicy` and `iam:GetPolicyVersion` on the three dev policies, in the hand-deployed GithubDeploy stack. Card `infra` writes it and the owner deploys it.
4. At the end: playtest on dev, then tag `v*` from the release checklist.

## Cards

Worktrees sit beside the repo as `../spanish-diplomacy-v1-<card>`, on branches `m5r2-<card>`. Each wave branches from `m5r2` after the previous wave has merged.

### Wave 0

| Card | Model | Owns | Build |
|---|---|---|---|
| `surface` | Sonnet | Every file, for formatting and comments only; `.prettierrc`, the `package.json` scripts, the `ci-cd.yml` format check, `vitest.config.ts` and the `src/test/` layout | 1. Add Prettier (printWidth 120). Format the whole repo in one commit, with a CI check. 2. Strip ticket and milestone codes (U-29, Q-D20-7, "Revision 3 (item 11)", "m3r1-...") from comments in `src/`, `infra/`, `integration/` and `e2e/`, keeping each reason in plain words, in a second commit. 3. Run Vitest in Node by default and jsdom only for `.tsx` and DOM tests. Revisit the raised caps (hidden diplomacy, computer games) and the 60-minute CI job limit. 4. Make `src/test/` mirror `src/main/`, rename revision-named tests (`m3r2-probe/`, `m3r2Contract`, `*R3`, `revision3.spec`), and fix the two `battleSides.test.ts` files. Moves only, no test logic changes. |

### Wave 1: parallel, disjoint folders

| Card | Model | Owns | Build |
|---|---|---|---|
| `engine` | Opus | `src/main/engine/`, `src/main/ai/`, `src/main/scenarios/`, the scenario JSON packages and schemas, and their tests | Review items: generals get their own rule area, and 1805's fake air block goes (keep the roll-stream tags so the golden game matches); one unit-lookup module (five type lookups, `subTerritoriesOf` ×3, `capitalOf` ×2), with `require*` in place of `index.get()?.`; split the six functions over 120 lines; `describeRoute` takes an options object; exhaustive order privacy (`never`), with a test per kind; `recruitment/rules.ts` split by job; an `omit()` helper and non-empty arrays in place of casts; compile-time checks that the schemas and engine types agree (drop the loader's `as unknown as`); a raised unit carries its faction and type instead of parsing them from the id (with a version bump); Manifest and treaties become pipeline modules; rename `ruleset: "m3-modular"` and `SystemState`; small synthetic fixtures where engine tests lean on Spain data; `lazySources.ts` stops importing `presentation`. Assessment memo keys become typed. |
| `server` | Opus | `src/main/game/`, `src/main/remote/`, `src/server/`, `integration/` and their tests | Seat, lobby, pause and clock rules move from `server/http/actions.ts` into `game/` service commands; HTTP becomes table-driven (schema plus handler per action, no `as FactionId`); one action list exported for infra and integration; request bodies typed from one shared contract on both sides; advice and chat go on `GameClient` (async, both hosts), deleting `adviceSeam.ts` and the screens' import of `RemoteClient`; `remote/client.ts` split into drafts, adopt, lobby and talk, with an injected clock (tests on fake timers); `dynamoStore.ts` gets typed row decoders and readable lines; the server's scenario map is generated; missing settings fail at cold start; empty catches log; the sweep reports real failures; fixed sleeps in `reopen.api.ts` become polling. |
| `client` | Opus | `src/main/state/`, `src/main/presentation/`, `src/main/i18n/`, `src/main/runtime/`, `src/main/notifications/`, `src/main/tutorial/` (code only) and their tests | `proposal.ts` split into queries and transitions, with typed memo keys; one `placeCardView` view model; finish i18n in `ledger.ts`, `rollLedger.ts` and notifications (store a key and params); typed tables (`Record<ActionKind,…>`); one `groundOf` (the engine's); `presentation/` grouped into subfolders (battle, economy, diplomacy, card, ...); `gameSlice` cleaned up (no re-export shim, no one-line nested-ternary reducers); the `notificationMiddleware` global goes; tests assert wording through `t(key)`, not pinned English; dead catalog keys removed. |
| `infra` | Opus | `infra/`, `.github/workflows/` except the format check, `mise.toml` deploy tasks, `infra/README.md` | 1. **Offline policy coverage test:** every resource type, tagging action and `Fn::ImportValue` in the synthesized dev templates is checked against the two exec policies (vendored resource-schema permissions); it fails today on nothing, and would have failed on all three past gaps. 2. **Pre-deploy check:** the live default policy versions must match the files (plus the deploy-role grant in owner step 3). 3. **Undo the workarounds** once owner step 1 is done: tags back on the stream mapping and the stack; `ALARM_EMAIL` restored; the snapshots regenerated. 4. A shared `gameLambda` construct (one bundler and defaults); the action list imported from the server; targeted assertions replace the 3,600-line snapshots; Monitoring gets its names without 58 imports where that is simpler; one reusable deploy workflow; infra tests run once. 5. A prod release checklist in the README: secrets, Secrets Manager entries, Cognito prefix, Google redirect, `ALARM_EMAIL` checked by the job, and an API suite in the prod smoke test. |

### Wave 2: after `client` merges

| Card | Model | Owns | Build |
|---|---|---|---|
| `ui` | Opus | `src/main/screens/`, `src/main/components/`, `src/main/map/`, `src/main/audio/`, `src/main/pwa/`, `src/main/styles/`, `main.tsx`, a new `state/uiSlice.ts`, new view models under `presentation/screens/`, `src/test/ui/`, `e2e/` locators | The nine module stores and two module Sets fold into one Redux `ui` slice, reset on a game or viewer change. The Orders card host becomes a reducer with a pure screen model, and nothing runs in render. Colocated `.ts` models move to `presentation/`, and the render-only rule covers them. Path builders; the guard routes after `exitGame` (no `setTimeout` navigate); no navigation after server results where the guard can route. Split `Builder` into sections with a model; `MapLayers` becomes a pure layout with a ref for hysteresis. The English aria-label and the concatenated labels go. A shared `BackButton` and a `useRemoteAction` hook. CSS (R7): dead families out, spacing, z-index and breakpoint tokens (breakpoints shared with `dockedQuery`), colours into tokens, layout untouched. e2e: no `waitForTimeout`; class locators become roles. The map-load failure notice shows a plain sentence, not the loader's own error text; screen tests still pinning English assert through `t(key)`. |

### Wave 3: features, parallel

| Card | Model | Owns | Build |
|---|---|---|---|
| `menu` | Sonnet | `StartScreen`, `SettingsScreen`, `CreditsScreen`, `shell/ScenarioSources`, a new `components/icons/` (Lucide, ISC), `audio/` menu music and click, the `home` catalog, a Vite licence plugin, `assets/audio/ATTRIBUTION.md` | One-word buttons: Local (red; phone icon on touch, desktop with a mouse, by pointer type), Online, Tutorial, Settings, Credits, and Install where offered. One centred column at every width (M1), with the off-centre bug reproduced by a test first. Menu music (M3) and the click (M4, M5), with the click level under Effects. Credits as one page of closed sections (C2), with libraries generated at build (C1) and map sources moved from Settings. Settings: gear icon, Back at the top, Credits removed. Playwright: the menu at 390, 320 and landscape. |
| `lobby` | Opus | Ready and lobby chat across `game/`, `server/`, `remote/`, `screens/online/Lobby*`, the `online` catalog, `integration/` | Ready per seat (cleared on a side change); Start enabled once every person is ready; open sides go to the computer. Chat in the lobby between people, carried on as the table chat in the game (O4). The phone layout is O1: tabs with an unread count, and a bar that never scrolls. The deep link, opened signed out, lands in the lobby after sign-in (test). API tests for ready, start and chat. The Playwright online spec gains ready and chat. |
| `tutorial` | Opus | `src/scenarios/spanish-civil-war-1936-tutorial/` (a full copy of Spain, edited), `src/main/tutorial/`, the tutorial catalog, the menu's Tutorial wiring | The scenario: North and South units halved; their computer profiles never attack (hold and defend); the Republic +3 attacking and defending; the goal is two named cities, then a win screen. The guide (T2): one or two mechanics a turn, through to the win, each shown when the player meets the problem: first orders, then Air Support when an attack needs it, farms when manpower runs low, a peace negotiated with the North, and the Manifest cards. Unit tests: the passive sides never attack over the first turns; each lesson fires on its trigger. Played as the Republic, local only. Record the playtest suspicions (L2). |

### Last

| Card | Model | Owns | Build |
|---|---|---|---|
| `e2e` | Sonnet | `e2e/` specs and captures for the new screens | Captures and specs for the menu, lobby, tutorial and credits; the visual baselines through the CI workflow. |

## Coordinator (this session)

- The owner steps and the policy apply checks.
- One `diff-reviewer` review per card. The refactor cards' reviews also check the code against the review's criteria, not only for correctness.
- Merges in wave order.
- The full checks after each wave.
- The token total after each merge.
- Then the dev deploy (alarms and dashboard included), the owner's playtest notes, and the release checklist.
