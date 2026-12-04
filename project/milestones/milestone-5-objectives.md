# Milestone 5 objectives: Multiplayer, Diplomacy, Manifestation

**Final for Revision 1, 2026-12-03.** The high-level features, functions and fixes of the milestone, with the owner's answers to both question rounds folded in (`milestone-5-ideation/`). How it is built: `milestone-5-tasks.md`. Design detail: `milestone-5-initial-proposal.md` (Manifesting, Diplomacy), `project/multiplayer-design.html` and `project/multiplayer-readiness-audit.md` (server).

## Tenets

The Milestone 4 tenets stand (phones first, players of 55 and over, three patterns, accessibility, words in catalogs, rules as data, the computer player can use every order). Milestone 5 adds one, and it outranks feature completeness:

- **Show less; let players intuit.** A new player reads the first screen in five seconds: where am I, what is mine, what do I do next. Detail appears when asked for (zoom, tap, open). Guidance points; it does not lecture.
- **No made-up performance requirements.** No SLO, time, latency, speed or size target is added without the owner's approval, and no test measures wall-clock time (owner, 2026-12-04).

Standing constraints: the place card shows about 4.5 rows on a phone (3.75 at Large text); tap targets 56/64 px touch, 44/48 px mouse; the first-load bundle stays within `project/budgets.json`; **no simulator run without the owner's say-so each time**; AWS spend stays under **$50 a month**.

## How the milestone runs

- **Revision 1 attempts everything,** in four stages on one integration branch, with almost no oversight: the owner is asked only if work is stuck. Later revisions are focused rework from playtests.
- **Screens get full polish now,** even though Milestone 7 is a ground-up rewrite.
- **Nothing reaches production until the owner says so.** Revisions deploy to the dev stage. Production deploys from a release tag.
- **Budget:** 20M tokens for the milestone, 5M per stage, tracked in a ledger.

## Decided

| Topic | Decision |
|---|---|
| Backend | AWS only: Cognito, API Gateway (HTTP and WebSocket), Lambda, DynamoDB, EventBridge Scheduler, in the existing CDK app |
| Dice | Truly random: 32 fresh bytes from KMS GenerateRandom when a turn resolves, used for that turn only; no game-long seed. Stored with the turn for our own replay and debugging, **never exposed** to any player or host. Local games draw per turn from the device's secure source. The engine stays deterministic given its entropy |
| Live updates | WebSocket push (it also carries chat and treaty drafts), with a version check on reconnect |
| Sign-in | Google, only for emails on the owner's list. The whole dev site sits behind Google sign-in with its own short list, separate from production's |
| Stages | dev and prod in the same AWS account. dev deploys from `main`; prod from a release tag |
| Online games | Asynchronous, everyone plans at once. Timers offered: none, 10 and 30 minutes, 24 hours, 3 days. A missed deadline: last saved orders stand, others dig in. A player may take over a computer seat mid-game if the host allows |
| Saves | Online games live on the server; local games on the device only. Finished online games are deleted 90 days after their last turn |
| Chat between people | Free text, with report and mute |
| Computer chat | Stock lines only; no language model |
| Scenarios | Both Spain 1936 and Europe 1805 get Manifest trees and diplomacy data: **a full tree of about 24 items for every side**, all 22 of 1805 included. 1805's computer sides share six chat voices by temperament |
| Monitoring | Alarms (API errors, Lambda failures, stuck turns), cost alarms at $25, $40 and $50 (alarms only: nothing is switched off), a dashboard, CloudWatch RUM for client errors, performance and product analytics. Alarms go to the owner by email |
| Scale | About 10 players, no more than 20; about 10 hosted games in the first month |
| Name | The game is moving away from "Spanish Diplomacy", since Spain is one scenario of several. Working name for the installed app: **Spirit of Hegemony** (short name "Hegemony"), held in one place so the owner can change it; the owner is still choosing |
| Local commands | `npm run dev` (in-process), `npm run dev:server` (local API), `npm run dev:remote` (local UI against dev) |

## Objectives

### O1. Clear the table (stage 5.1)
1. **Map detail by zoom.** Four levels, chosen per territory by its size on screen: (4) nothing but who holds what; (3) one pip per side, sized by its attack and defence strength; (2) a box with attack-defence only, no "×N" count; (1) full detail. Sides are marked by their **flag** at levels 1 and 2, and flag-pips are tried at level 3, since colours alone confuse people. City names appear only at the closest zoom, after district names. It must read well on a phone at full zoom-out and on a 3440×1440 monitor.
2. **Battle outcome icons are never overlapped.** The icon keeps its spot; a unit box moves to its side (touching is fine, overlapping is not).
3. **Units is one section,** closed when a place opens, its heading just the infantry marker and the word "Units", with Revision 4's design inside.
4. **Aircraft cannot hold or contest ground** (bug: Andalucía contested only by aircraft cannot be taken). When the ground under their airfield is taken they fly to their side's nearest airfield in range, and are destroyed if there is none.
5. **The turn report gets a fuller screen on a phone,** so the die and the whole 0 to 20 table show. Its look, feel and table stay exactly as in Milestone 4; only the box it lives in changes.
6. **Turn 1 opens with one prompt** (a ring on the place that most needs orders, one line). Later turns open on the bare map. Nothing is hidden from new players; the guide only points.
7. **Install as an app (PWA):** manifest, icons, a service worker; an Install button on Start and in Menu, with two-step instructions on iPhone; full screen when installed. Local games work offline. Updates apply quietly on the next launch with a "New version" note.
8. **Server authority** (audit S1 to S4, B1 to B5): every order checked against its sender, input parsed at the boundary with limits, views built by allow-list, no dice source in any client view. Each closed with a test that fails closed.
9. **Per-turn entropy** in the engine's turn resolver, replacing the game seed.

### O2. Online play (stage 5.2)
1. **Sign in** with Google (allow-listed), create a game, invite by code or link, choose seats; open seats become computer players.
2. **Asynchronous turns** with the timers above; the turn resolves when all have sent or the deadline passes; orders stay editable until then; an "orders sent" view shows who is still planning.
3. **Server-side resolution** with KMS entropy; the server owns the clock; versions pinned per game; small records; 90-day retention.
4. **WebSocket push** for game changes; **notifications** ("Your turn", "Report ready") by web push, asked for at the first online game.
5. **Local games** unchanged for the player and playable offline.
6. **dev and prod stages;** the pipeline deploys dev from `main` and prod from a release tag; the three local commands.
8. **Headless API integration tests** (owner request): a maintained suite that plays whole games through the public API with no browser, against the local server in CI and against the dev stage after a deploy.
7. **Monitoring and logs:** the alarms, dashboard, cost alarm and RUM above; structured server-side game logs (one line per action: who, what, game, turn, result, duration; no chat text; kept 30 days).

### O3. Manifesting (stage 5.3)
1. The `manifest` scenario block and schema; the Manifest order with slots, requirements, exclusions, bypass and setback items; unique, common, contested and repeatable items; the seven new effect types; the slot building.
2. **Content for both scenarios:** the 1936 trees (about 24 items per faction, six common tradeable ones, a shared foreign-aid branch) and a full tree for each of 1805's 22 sides, each with sources.
3. **The Manifest screen is a drawn tree you pan and zoom,** on phone and desktop, drawn with React Flow (loaded only when Manifest opens), reached from World; report lines; the computer player follows seeded plans.

### O4. Diplomacy (stage 5.3)
1. **Treaties:** drafts with any number of parties, eleven clause types, public or secret, marks (Signed, Refused, Abandoned) revealed at results; binding clauses carried out by the engine; promises recorded, checked and reported.
2. **Pacts as groups,** ultimatums with optional attached orders, paid-on-delivery actions, trade agreements, the gift cap, the leader brake.
3. **Trust and stance:** a public per-pair ledger of named entries; marks hidden until results; breach detection at resolution.
4. **Computer players:** motives as data for both scenarios; a treaty score with reasons and "What would it take?", shown **behind a drop-down**; keep-or-break with reason records, tuned to break 15% to 30% of pacts.
5. **Talk:** table, pair and group channels; the stock-line chat engine with voices; report and mute for people.
6. **Screens:** World gains tabs with icons, in the order Manifest (selected by default), Diplomacy, Standing; the bottom bar stays fixed; treaty builder, marks, trust ledger, the breach warning before any breaking order, chat; all live over the WebSocket in online games.

### O5. Teach and tune (stage 5.4)
1. **The tutorial is a guided first turn of the real 1936 game:** about six pointed steps, one line each, skippable, after which the player keeps playing that game.
2. **Balance:** prices from the payback table; targets (each seat wins 28% to 39%, median length 24 to 40 turns, treaties in 60% or more of games) are checked only with simulator runs the owner allows.
3. **The owner's playtest** on the dev stage.

## Not in Milestone 5
A language model deciding or wording anything; shared coalition victory; staged public ultimatums; favours and traded units; the Milestone 7 rewrite; app-store builds; syncing local games to an account.

## Done means
- Every objective's acceptance tests, named in the tasks doc, pass in CI.
- `npm run verify` passes on each stage's commit; the density check holds its floors; the bundle budget holds.
- A three-player online game with one computer seat runs to its end on the dev stage, with dice no client could predict.
- A first-time player completes the guided first turn and one further turn without help (play-tester agent, then the owner's friends).
- The audit's rubric rows B1 to B12 read "Meets".
- Spend on the dev stage is on course for under $50 a month.
