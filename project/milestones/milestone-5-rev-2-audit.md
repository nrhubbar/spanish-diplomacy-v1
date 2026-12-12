# Code and test quality audit after Milestone 5 Revision 2

State audited: `main` at `b5273717` (after the v1.0.2 test fixes), 2026-12-11. Read-only.

- **How:** three Opus reviewers each sampled about 30 files in one area: engine and AI; client UI; server, online client, infra and CI. I measured the rest (sizes, lint and type settings, coverage, CI history and timings) and spot-checked the top findings against the code.
- **Not done:** the full suites weren't run for this audit; the numbers come from the last green CI run, `48694608777`. Findings marked *suspicion* follow a strong chain of reasoning but weren't confirmed.

## The rubric

Each dimension is scored 1 to 5 against a production codebase of this size:

| Score | Meaning |
|---|---|
| 5 | Exemplary. Nothing to fix beyond nits. |
| 4 | Good. Isolated debt, cheap to fix. |
| 3 | Adequate. Clear debt that costs time now. |
| 2 | Weak. Debt that causes failures or blocks work. |
| 1 | Poor. |

**Code dimensions**

| Dimension | What it covers |
|---|---|
| C1 Correctness and robustness | Edge cases, failure paths, concurrency, idempotency. |
| C2 Architecture and boundaries | Seams, dependency direction, and the project rules: a pure engine, ports and adapters, rules as data, AI parity. |
| C3 Readability | Naming, plus comments that are accurate and in proportion. |
| C4 Size and complexity | File and function size, nesting, effect chains. |
| C5 Type safety and error handling | Domain types, narrowing without casts, validation at the edges, errors surfaced. |
| C6 Duplication and dead code | Rules written twice, unused exports. |
| C7 Accessibility and i18n | Client only. |
| C8 Security and operability | Server only: authorization, least privilege, logs, alarms. |

**Test dimensions**

| Dimension | What it covers |
|---|---|
| T1 Behaviour coverage | Rules and what a player relies on, not just lines. |
| T2 Coupling | Tests pin behaviour, not internals, call order or wording (the project rule). |
| T3 Determinism | Seeded dice, fake clocks, no assertions that depend on chance. |
| T4 Test readability | Fixtures and builders, size, behavioural names. |
| T5 Layering and cost | The right level for each test, no redundant slow runs. |

**Delivery dimensions**

| Dimension | What it covers |
|---|---|
| D1 Static guardrails | Type settings, lint fences, coverage gates. |
| D2 CI signal | A red run means a real problem; a green run means it's safe to ship. |

**Grade scale** (on the mean score):

| Mean | Grade |
|---|---|
| 4.5 and up | A |
| 4.0 to 4.49 | A− |
| 3.5 to 3.99 | B+ |
| 3.0 to 3.49 | B |
| 2.5 to 2.99 | C+ |
| 2.0 to 2.49 | C |
| below 2.0 | D |

## Scores

| | Engine, AI, scenarios | Client UI | Server, online, infra |
|---|---|---|---|
| C1 Correctness | 4 | 4 | 4 |
| C2 Architecture | 4 | 4 | 5 |
| C3 Readability | 4 | 4 | 4 |
| C4 Size and complexity | 4 | 3 | 4 |
| C5 Types and errors | 3 | 4 | 4 |
| C6 Duplication | 4 | 4 | 4 |
| C7 Accessibility and i18n | – | 5 | – |
| C8 Security and operability | – | – | 4 |
| **Code mean** | **3.8** | **4.0** | **4.1** |
| T1 Behaviour coverage | 4 | 4 | 4 |
| T2 Coupling | 3 | 2 | 4 |
| T3 Determinism | 5 | 3 | 3.5 (unit 5, integration 2) |
| T4 Test readability | 4 | 4 | 3 |
| T5 Layering and cost | 3 | 3 | 3 |
| **Test mean** | **3.8** | **3.2** | **3.5** |

| Delivery | Score | Evidence |
|---|---|---|
| D1 Static guardrails | 5 | Fully strict TypeScript, including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. ESLint `strictTypeChecked`. Layer fences in `eslint.config.js`. No real `any` and no `@ts-ignore`. Coverage gate at 93/92. |
| D2 CI signal | 2 | 22 of the last 39 runs failed. Some were work-in-progress branches, but on `main` and tags: 3 releases were blocked by tests that fail on chance, and 5 dev deploys failed on IAM or service rules the offline checks couldn't see. |
| **Delivery mean** | **3.5** | |

### Grades

| | Mean | Grade |
|---|---|---|
| Code | 4.0 (3.8, 4.0 and 4.1 by area) | **A−** |
| Tests | 3.5 (3.8, 3.2 and 3.5 by area) | **B+** |
| Delivery | 3.5 | **B+** |
| **Overall** | 3.7 | **B+** |

**In one line:** the code is well built: clean boundaries, a deterministic engine, careful storage, and strict types and lint. The tests are broad but too tied to wording, and some still assert outcomes of real dice. That makes CI the weakest part: it fails too often for reasons that aren't bugs.

## Measurements

- **Size:**
  - App code (`src/main`): 92.8K lines in 742 files.
  - Unit tests (`src/test`): 105K lines in 374 test files, a ratio of 1.13.
  - Server: 5.9K lines.
  - Integration suites: 4.5K lines, 96 tests.
  - Playwright: 38 files.
  - CDK: 1.7K lines, plus 2.5K lines of tests.
- **Coverage on the last green CI run:**
  - Overall: statements 98.1%, branches 94.2%, functions 98.1%, lines 98.9%.
  - Weakest files: `EconomyIcon.tsx` (branches 33%), the PWA install store and `install.ts` (40% and 50%), `telemetry.ts` (statements 40%), `names.ts` (55%), map `...AttackLayer.tsx` (64%).
- **CI time, as recorded (not a target):**
  - The "Verify game" job takes about 40 minutes.
  - The unit suite takes 18 minutes, 12 of them spent importing modules.
  - Playwright takes 10.6 minutes, and the API suite runs twice at about 2 minutes each.
- **Escape hatches:**
  - `src/main` and `src/server`: 11 `eslint-disable`, 8 `as unknown as`, 1 TODO.
  - Tests: 124 `as unknown as`, 70 `toHaveBeenCalledTimes` or `NthCalledWith`, 13 `vi.mock`.
- **Playwright:**
  - No `waitForTimeout`.
  - 667 role-based queries against 177 CSS-class locators.

## Findings, ranked by impact

Each has a suggested card sized for one worker.

1. **Tests that assert on real dice make CI fail by chance** (D2, T3). The local API server and the Playwright tutorial use real entropy. Assertions that remain:
   - `integration/suites/lifecycle.api.ts:124` (`toBe(3)`, though `untilTurn` also returns when the game ends);
   - `lifecycle.api.ts:190-212` (a passive game must reach turn 5);
   - the Europe game in `wholeGame.api.ts:107-115` (no `mayEnd`, pins turn 4);
   - "some seat attacked" in `wholeGame.api.ts`;
   - `contract.api.ts:570-577` (Europe lasts 11 turns);
   - the tutorial spec (`e2e/tutorial.spec.ts`), which covers only whichever branch the dice pick.

   *Cards:* (a) a per-game seeded-entropy test seam on the local server, beside the existing `x-dev-*` seams; one global seed isn't enough because suites run in parallel. (b) The same for Playwright through `game/localHost.ts:23`'s `entropy` port, exposed when `MODE === "e2e"`, so the tutorial gets a pinned "won on turn 1" test and a pinned "next turn" test. (c) Turn the remaining assertions into invariants ("turn ≥ n or ended").
2. **Tests pin English wording against the project rule** (T2).
   - About 240 assertions in client tests match literal sentences, led by `src/test/orders/cards.test.tsx` (42, e.g. `:139` `/^No order yet · they dig in7$/`), the chat flows (17) and `pushButton` (10).
   - About 67 in engine tests, which import presentation describers to do it (`movementRules.test.ts:239-253`, `networkEngine.test.ts:183`).

   *Card:* convert them to `t(key, params)` or to refusal codes, worst files first. Add a grep check that fails on new sentence literals in test assertions.
3. **The online client has no request timeout, and every call waits in one queue** (C1).
   - `src/main/remote/transport.ts:84-89` calls `fetch` with no signal.
   - `client.ts:93-95` runs every call one at a time: End Turn, draft saves, lobby and chat. A request that hangs on a phone's dropped connection blocks every later action.
   - The token calls in `cognito.ts:101` have no timeout either.

   *Card:* `AbortSignal.timeout` in the transport, mapped onto the existing "network" retry path. CreateGame stays not retried.
4. **A prod release doesn't depend on dev** (D2, C8). `deploy-prod` needs only `[verify, infra]` (`.github/workflows/ci-cd.yml:208-211`), so a tag on a commit whose dev deploy or dev smoke test failed still ships. *Card:* a first step in `deploy-prod` that requires a successful "Verify dev" for `$GITHUB_SHA`.
5. **The deployed API is barely tested** (T1, T5).
   - The dev API suite skips and exits 0 (`vitest.integration.config.ts:11-15`), because the test users are still a proposal (`integration/README.md:112`).
   - Prod is checked only for a 401.

   *Card:* a visible `::warning::` on skip. *Owner decision:* whether to create test users for dev.
6. **The offline IAM policy test can't see what deploys catch** (T5).
   - Its exclusions are assumptions; the RUM failure was one.
   - Handler actions are checked by name, not by resource or condition.
   - Service-side validation is out of its reach, as with the alarm metric math (`6b1b85b1`).
   - The Lambda role boundary tests compare action names only, and the socket stack has none.

   *Card:* mark each exclusion "deployed" or "assumed" and print the assumed ones. Check resources where the sample ARNs are known.
7. **Map label sizes are estimated, not measured** (C1, T3; *suspicion*). Labels are sized as `name.length × px × 0.68 + 4` (`src/main/map/detail.ts:164-165`). The map font stack starts with "Iowan Old Style", which ships only on Apple devices, and there's no `@font-face`. That fits `mapClutter.spec.ts:63` failing every time on your Mac while passing on Linux CI, and it suggests labels may overlap on real iPhones. *Card:* measure label widths with canvas `measureText` (cached), or self-host one font. Don't just limit the test to Linux.
8. **The phone-shaped Playwright projects never run in the gate** (T1). `test:e2e` runs desktop Chromium and `online` only (`package.json:18`). `mobile-chromium` and `mobile-webkit` exist in `playwright.config.ts:65-66` but aren't run, in a phone-first game. *Card:* run the phone specs (`reportPhone`, `mapClutter`, `economy`) on `mobile-chromium` in `test:e2e`.
9. **Tuning numbers live in code, not scenario data** (C2).
   - `engine/economy/pricing.ts:10-11` says scenario data can override the price constants, but the schema has no such field, and `gameTurns: 30` ignores `victory.endTurn`.
   - The AI's trust cut-offs are hard-coded (55 at `ai/diplomacy/draft.ts:229`, 35 and 65 at `value.ts:72`), while the trust scale itself is scenario data. A scenario with a different trust base would mislead the AI.

   *Card:* an optional `pricing` block and AI diplomacy thresholds in the schema, with defaults, read through one helper each.
10. **The server drops two failures; one retry has no backoff** (C1, C8).
    - `src/server/turn/resolve.ts:310-315` ignores the result of the save that stops an oversized game.
    - `after-commit-failed` is logged without the error text.
    - The purge resends unprocessed deletes 5 times back to back (`platform/cloud/dynamoStore.ts:232-238`).

    *Card:* check the result, log `describeError`, and add jittered backoff using the store's injected `sleep` and `random`.
11. **Client seams that leak** (C2, C6).
    - The tutorial reads the report screen's DOM (`tutorial/Tutorial.tsx:26-40` queries `.report-battle-list details[open]`), so a CSS rename silently breaks a lesson.
    - The World-tab fallback rule is written twice (`OrdersScreen.tsx:121-127` and `shell/WorldTabs.tsx:36-43`).
    - A planning thunk returns worded sentences (`state/planning/dragOrder.ts:101,237`).
    - `OnlineLayer.tsx:21-34` syncs an external store by hand where `useSyncExternalStore` fits.
    - The membership check and the entropy guard are each written twice on the server (`load.ts:54-58` and `socket/handlers.ts:103-106`; `load.ts:170` and `chat.ts:73`).

    *Cards:* one per item, all small.
12. **Type shortcuts in the engine and AI** (C5).
    - 10 casts on optional diplomacy rules that rely on guards in other files (`ai/diplomacy/value.ts`, `answer.ts`, `engine/diplomacy/start.ts`, `engine/chat/rules.ts`).
    - `as never` in `manifest/effects.ts:332-346`.
    - An untagged union in `engine/d20/front.ts:219`, which callers tell apart with `typeof` and `in`.

    *Card:* narrow once at the guarded entry, and give the front's site a `kind` tag.
13. **Test hygiene** (T4, T5).
    - About 120 test titles and some file names carry revision or rule codes ("U-5, Revision 2", "B4, M2, D17", `combatAirFixes`, `review.test.ts`).
    - `engine/pipeline.test.ts:58-77` is stale: it calls the weather step a pass-through, but it has real logic.
    - `ai/memory.test.ts:29-50` mocks internal planners.
    - `pwa/pushButton.test.tsx:97` asserts after a 20 ms real-time wait.
    - Single-rule engine tests run whole turns on full Spain (124 `resolveTurn` calls in 24 files).
    - 18 test files mount the whole `<App>` in jsdom.

    *Cards:* rename the tests and remove the codes; fix or delete the three named tests; move the hottest rule suites to the `tiny` or `battlefield` fixtures.

### Suspicions worth a look (unconfirmed)

- **Server:**
  - WebSocket connection rows live 6 hours, and expired rows aren't filtered, so stale ones may count toward the 5-watch limit (`table.ts:102`, `socket/handlers.ts:107-112`).
  - One game that always fails could make every minute's sweep throw and dead-letter, which would be alarm noise (`app/turn.ts:69`).
  - The socket post-back endpoint is built from `domainName/stage`, which would break behind a custom domain (`events.ts:86`).
- **Engine and AI:**
  - Several memo caches are keyed by `GameState` alone but depend on the scenario (`ai/planningView.ts:4`, `ai/reach.ts:67`, `engine/diplomacy/breach.ts:87`). That's harmless unless one state object meets two scenarios, which tests may do.
  - AI parity for treaty and chat actions wasn't checked.
- **Design (from the v1.0.0 run):** the tutorial is often won on turn 1. Its goal is Sevilla and Córdoba, and the first attack can take both. Players then never reach the later lessons.

## Strengths

- **Boundaries enforced by tooling, not convention.**
  - ESLint fences the layers (`i18n → engine → … → screens`), keeps React and Redux out of pure layers, and keeps the AWS SDK inside `platform/cloud`.
  - `shape.test.ts` bans clocks and `Math.random` on the server.
  - The engine imports nothing from outer layers.
- **Deterministic engine by construction.** Tagged seeded dice streams per kind, and exhaustive `never` switches that make every new outcome or order kind decide its privacy (`engine/visibility.ts`).
- **Careful storage.**
  - Every write is conditional on a version, and saves that span items are transactions.
  - Retries are bounded and jittered.
  - Writes are idempotent where it matters: revisions, request ids, a safe repeated End Turn.
  - One store contract suite runs on both memory and DynamoDB Local.
- **Thin Lambdas.** Each entry is a few lines, and the local server runs the same `createApp`.
- **i18n and accessibility discipline.** No string or colour literals in TSX, a test that checks catalog imports, and a map that works by keyboard and screen reader.
- **Good test support.** `pinned()` keeps engine tests stable when you retune numbers, and the fixtures and builders are good. Playwright waits for frames to settle, never for fixed times.

## Suggested shape for Revision 3's quality work

In order of payoff:
1. Seeded entropy for the local server and Playwright, plus the invariant fixes (finding 1). This stops the chance failures in CI.
2. Request timeout in the online client (finding 3). This is the one player-facing risk.
3. Gate prod on dev, and the dev API skip warning (findings 4 and 5).
4. Wording to catalog keys, with the grep check (finding 2). This is the biggest token saver over time, because copy edits stop breaking tests.
5. Map label measurement (finding 7), then phone Playwright projects in the gate (finding 8).
6. The rest as small cards when their files are touched anyway.

**Owner decisions:** the dev API test users (finding 5); whether the tutorial should be winnable on turn 1.

## Cost of this audit

| | Tokens |
|---|---|
| Engine and AI reviewer | about 139K |
| Client reviewer | about 131K |
| Server and infra reviewer | about 183K |
| Measurements, spot-checks and this write-up | about 70K |
| **Total** | **about 520K** |
