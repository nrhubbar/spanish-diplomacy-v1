# Milestone 5 hand-off (written 2026-12-04, to resume on another machine)

Branch `m5r1` is the integration branch of Milestone 5, Revision 1. Nothing is deployed. `main` is untouched; pushing `main` deploys production, so do not push it without the owner. Stage tags `m5r1-stage-5.1` and `m5r1-stage-5.2` are on this branch.

Per-card state and token estimates: `milestone-5-ledger.md`. Decisions made while the owner was away (31 so far, several need the owner's confirmation): `milestone-5-decisions.md`. Plan: `milestone-5-objectives.md`, `milestone-5-tasks.md`. Simulator plan (not run): `milestone-5-sim-plan.md`.

## Status of m5r1
Last full check before the final merges: lint and typecheck clean; about 4,400 unit tests pass (branches about 94%); API suite 92 pass (memory store and DynamoDB Local); infra tests 96; Playwright about 115 pass plus the two-browser online game; density 12; first load 98.8 kB gzip of the 155 kB budget (the game itself loads after first paint, about 190 kB gzip, information only).

Merged: Stage 5.1 (map levels, battle icons, Units fold, aircraft hold fix, report on phones, first-turn prompt, installable app, dev and prod stages, server authority, per-turn dice entropy) and 5.2 (store, turn service, API, socket, notifications, monitoring, lobby UI, headless API suite, thin Lambda entries over ports, reopen after sending). From 5.3 and 5.4: World tabs, price table, the Manifest engine, screen and content for both scenarios (Spain 52 items, Europe 422 items for 22 sides), the startup split, treaties, pacts, ultimatums and trust, treaties over the API, the diplomacy data for both scenarios, computer-player diplomacy, the Diplomacy screen, the chat engine (lies OFF by data, answers built from a "channel view"), the tutorial, and the static balance pass.

## Not done
- `chat-ui` (the chat screen): unfinished work on branch `m5r1-chat-ui-2` (a `wip` commit, not gate-verified).
- `server-chat` (chat in online games): unfinished work on branch `m5r1-server-chat` (a `wip` commit, not gate-verified).
- `e2e-and-captures` (specs and screenshots for every new screen; fix test reliability under load).
- Stage 5.3 and 5.4 reports and tags (`m5r1-stage-5.3`, `m5r1-stage-5.4`).
- Online chat and the online Diplomacy advice action (`advise-treaty`, described in `project/specs/ai-diplomacy.md`) are not built; online games show a quiet note instead.

## Known issues and risks
- Load-sensitive test flakes when many processes run: `pwa.spec.ts` ("browser context closed"), the API suite's ended-game wait, the Europe whole-game test against DynamoDB Local (connection reset), and the Europe break-rate test timeout. All pass alone.
- CI's test container (Java plus the pinned DynamoDB Local) has never been built.
- Linux visual baselines are stale (screens changed): regenerate with the "Update visual baselines" workflow (skill `ship-milestone`).
- `e2e/production.spec.ts` (the owner's smoke test) still asserts the old "×5 12-23 ✈︎2" marker text and will fail against this build. Do not edit it without the owner.
- Europe 1805 computer-only games do not end in 80 turns (42 of 105 territories needed; leaders hold 22 to 23); Spain 1936 games end by turn 6 to 30.
- Unproven until a deploy: tag-scoped IAM for Cognito and API Gateway, Google and Cognito first sign-in, the WebSocket authorizer passing identity to later messages, the first CloudFormation runs.

## Needs the owner (answers wanted)
- Decisions 8 to 30 (see the log); in particular 8 (Andalucía roles), 19 to 22 (Manifest grants, setbacks, subsidy), 25 (an offline player counts as refusing an ultimatum), 28 (traded items skip requirements), 29 (no computer lies this revision).
- Balance questions in `project/specs/balance-report-m5r1.md` (Europe's target, a small card so the simulator records treaties and items, starved small sides, twelve under-priced grants) and whether to run the simulator.
- The production smoke test's new assertion; whether to set a game-chunk budget (suggested about 270 kB for the whole first tap).
- Token budget: well past the 20M plan by the agents' own (incomplete) estimates. Decide whether to continue to the 5.3 and 5.4 tags or stop and deploy.

## Putting it on dev
Follow `infra/README.md` ("One-time bootstrap", "The game API", "Web push: the signing key", "Monitoring"). Summary of what the owner must supply (never commit any of it): AWS admin credentials; Google OAuth clients (site gate and Cognito); GitHub Environments `dev` and `production` with their rules and secrets; Secrets Manager entries for the Cognito Google client secret and the notification signing key per stage; SSM parameters for the gate; the allowed-email lists and alarm email as environment secrets. Safe order: push this branch only (checks run, nothing deploys), do the bootstrap, regenerate baselines, then fast-forward `main`.

## Resuming locally
- Create sibling worktrees with `mise x -- git worktree add ...` (git-lfs); symlink `node_modules`; add every dependency to `package.json` (a plain `npm install` removes anything added with `--no-save`).
- Playwright on WSL needs `libxdamage1 libgbm1 libxkbcommon0`. Use your own `E2E_PORT` and `ONLINE_API_PORT` per run, and check `pgrep -af vite` afterwards.
- Rules in `CLAUDE.md` still apply: no simulator runs without the owner, never push `main`, never use bare `git stash`, stage files by path, do not touch the Linux baselines or the production smoke test.
- Every card went through: brief, tests first, gates, Opus review of anything touching hidden information, security or storage, fixes, then a focused re-check (re-checks found real flaws in most fix rounds; keep doing them), merge `--no-ff`, ledger update.
- Local-only, not in git: the agents' transcripts, `build/logs/` (journals, check logs, screenshots), and the assistant's memory notes. The ledger and decisions log carry what matters.
