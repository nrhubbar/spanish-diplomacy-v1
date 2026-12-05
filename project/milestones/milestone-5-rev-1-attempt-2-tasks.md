# Milestone 5 Revision 1, attempt 2: tasks

**2026-12-04.** Attempt 2 finishes Revision 1 and puts it on the dev stage for the owner's playtest. The owner's answers: `milestone-5-rev-1-attempt-2-planning/owner-answers.md`. Base: `m5r1` at `1d50b4c` (today's CI fixes). Read `CLAUDE.md`, `milestone-5-objectives.md`, `milestone-5-tasks.md` (sections 3 and 4 still apply) and this file.

**Merge cutoff:** whatever is not reviewed and merged by about 2.5 hours after the start (about 17:00 PST) waits for the next push, so CI, the visual baselines and the dev deploy keep their time. Token budget 4M; estimates are fine.

**Rules for every worker:** stay inside your Owns list; no sub-agents; no `npm run sim`; no Playwright unless your card says so (only one Playwright run on this machine at a time); never push; never bare `git stash`; stage by path; strings in i18n catalogs; tests never measure wall-clock time (fake timers or an injected clock). Shell commands that could hang get `< /dev/null` and a bound; never wait on a background process with no end. Gates: `npm run lint` 0 errors, `npm run typecheck`, `(cd infra && npm run typecheck)` if you touch anything infra compiles (the engine is compiled by infra too), focused `npx vitest run <files>` while iterating, then the full `npm run test:unit -- --coverage.reportOnFailure --testTimeout=60000` once at the end (branches must stay at or above 93%), `npm run build`. Schema change: `npm run spec:build`, then `npm run spec:check`. Commit on your branch (`feat(<card>): ...`, ending with `Co-Authored-By: Claude <model> <noreply@anthropic.com>`), then report: files, behaviour, tests, gate numbers, anything left.

**Size:** make it work, then right, then fast. No size cap blocks this revision. The server bundle cap becomes 10 MB. Report where sizes grew.

## Cards

| Card | Model | Owns | Build |
|---|---|---|---|
| `ci` | Sonnet | `package.json` scripts, `vitest*.config.ts`, `playwright.config.ts`, `.github/workflows/`, `infra/test/` bundle-size guard, `e2e/production.spec.ts`, `e2e/pwa.spec.ts`, `integration/`, the long tests listed | `npm run verify` also runs infra's typecheck and tests. Shrink the long whole-game tests (fewer games or turns) while keeping what each proves: `src/test/ai/diplomacy/harness.test.ts`, `src/test/manifest/computerGames.test.ts`, `src/test/server/worstCase.test.ts`, `src/test/serbianRising.test.ts`, `src/test/ai/diplomacy/draft.test.ts`. Root cause and fix each load flake: `e2e/pwa.spec.ts` offline start ("browser context closed"); the API suite's ended-game wait; the Europe whole game on DynamoDB Local (connection reset; needs `npm run verify:linux` in Docker, no Java on this Mac). The production smoke test's check becomes today's marker (the attack-defence box); the owner approved. Server bundle cap 10 MB |
| `chat-ui` | Sonnet | `src/main/screens/diplomacy/chat/`, `_chat.scss`, `i18n/en/chatScreen.ts`, the chat parts of `DiplomacyScreen`, `SideCard`, `SideList`, `ResultPanels`, `report/groups.ts`, `state/gameActions.ts` chat actions, `e2e/chat.spec.ts`, `src/test/ui/chat/` | Finish branch `m5r1-chat-ui-2` (its WIP commit): the chat screen in the Diplomacy tab for local games, and **for online games through the remote GameClient** once `server-chat` exports its client calls (see below). Density check (`npm run e2e:density`) is allowed for this card |
| `server-chat` | Sonnet | `src/server/` chat and advice actions, `src/main/remote/` chat and advice calls, `src/main/game/` chat commands, `integration/` chat tests | Finish branch `m5r1-server-chat` (its WIP commit): chat over the online API and the socket (content-free pushes; views from the channel view only). Build the online Diplomacy advice action `advise-treaty` (`project/specs/ai-diplomacy.md`), importing from `src/main/ai/diplomacy/` without changing it. Export the client calls `chat-ui` uses: `client.chat.send`, `client.chat.read`, `client.diplomacy.advise` (names may change; tell the coordinator) |
| `lies-on` | Sonnet | `src/main/ai/chat/`, the `voices` blocks of both scenarios, `src/test/ai/chat/` | Undo decision 29: computer players may lie. Set `lies: true` in both scenarios; turn the `it.fails` gates into ordinary tests of what lying does; keep the "a computer that changes its mind is reported" rule. The owner accepted that lies are detectable; don't fund fixing that |
| `win-goals` | Opus | `src/main/engine/victory.ts`, `engine/phases/12-victory.ts`, `engine/manifest/conditions.ts`, victory types, `scenarios/schema/` victory and condition schemas, `src/main/ai/alarm.ts`, `ai/assessment.ts`, every victory read in `src/main/ai/diplomacy/`, the Spain goals, `presentation/` and screens that show a goal, a winner or standings | Per-faction goals (contract below), the British Subsidy trust requirement's leaf, the computer players reading goals, and the words. Golden and whole-game tests will move: regenerate and explain them |
| `goals-1805` | Sonnet | Europe 1805's `victory` block, the British Subsidy item's `requires`, `project/specs/goals-1805.md` (sources) | Twenty-two historically grounded goals for Europe 1805, written to the contract; an `endTurn`. Waits for `win-goals` to commit the schema before it validates; drafts in the spec file first |
| `e2e` | Sonnet | `e2e/` except the files `ci` owns, captures | Last: Playwright specs and captures for every new screen (Manifest, Diplomacy, chat, lobby, tutorial, goals); runs after the merges |

## The goal contract (frozen; decision 31)

One condition language for Manifest requirements and goals: the `ManifestLeaf` union gains these leaves, valid in both.

| Leaf (`@type`) | Fields | Holds when |
|---|---|---|
| `holds-count` | `count`, `of?: territoryId[]` | the side holds at least `count` whole territories of `of` (absent: every territory that counts for victory) |
| `side-holds-at-most` | `faction`, `count`, `of?` | the named side holds at most `count` of them (borders shrunk) |
| `side-alive` | `faction?` (absent: self) | the side holds any ground (any territory or part of one) |
| `side-gone` | `faction` | the side holds no ground |
| `treaty-in-force` | `with`, `clause` (a clause type) | a treaty in force between this side and `with` has a clause of that type binding both of them |
| `trust-at-least` | `with`, `value` | the trust `with` has in this side (the ledger's `with>self`) is at least `value` |

`any-of` stays one level deep, so "if Austria is still in play, a non-aggression clause with it" is `any-of [side-gone austria, treaty-in-force austria non-aggression]`.

```
victory: {
  territoryShare, cityShare, tieBreak,      // unchanged; the goal of a side with no goal of its own
  endTurn?: number,                          // the game ends after this turn at the latest
  goals?: { [factionId]: { requires: Condition[], ends: boolean } }
}
```

- A goal **holds** when every condition in `requires` holds at the end of a turn.
- A goal with `ends: true` **ends the game** at the end of the first turn it holds. `ends: false` goals (survive, hold out) never end the game.
- **When the game ends** (a goal with `ends: true` holds, or `endTurn` is reached), **every side whose goal holds wins**. Several may win; none may win at `endTurn` (a draw). Tie-breaks no longer pick one winner.
- A side with no goal keeps today's rule as its goal (`ends: true`).
- Spain 1936: every side's goal is `requires: [holds-count 10, holds-territory madrid]`, `ends: true`.
- The computer player reads goals: the ground a rival's goal names raises that ground's stake as today's victory alarm does, and "steps short" counts the rival's unmet territory conditions.
- Words: the goal panel (turn chip) lists your goal's conditions with a tick for each that holds; the results screen names every winner; Sides shows each side's goal in one line.

## Coordinator (this session)

Owner steps 6 and 7 of the dev setup (the owner signs in to AWS in this session); reviews (`diff-reviewer`, Sonnet) per card; merges; stage 5.3 and 5.4 reports and tags; the full checks; the visual baselines (skill `ship-milestone`); the squash into the one Milestone 5 commit; the push to `main` once CI is green and the owner's setup is done.

## Milestone 4 playtest notes added on 2026-12-04 (owner, verbatim)

1. When giving units orders; at the right zoom level we should create a new att sum - def sum box for units that are moving to the new territory, it'll appear along the order line partway between territories. We should also show the odds if those units are moving to a new territory (these odds should be the entire battle logs, e.g. show the invasion outcome %)
2. If I move units to an enemy destination, in the invasion view they should show as pre-ticked as having orders apart of that invasion
3. It's not always obvious that units are being limited by train capacity or some other reason, so they can't join the group move. How can we make capacity more obvious
4. Ground Support should be the default action for Fighters and Bombers in Spanish scenario. The icon should be plane dropping bomb. A player thought "Ground Support" meant "grounding the support" e.g. landing or crashing the support planes.
5. Disabled button background should be more different. Disabled buttons don't show as contrasted from normal buttons as they should
6. I'd like to color code the order lines during the planning phase based on the outcome.
7. 3 way/N way battle outcomes are really confusing, and I don't think they're fair.

Notes 2, 4 (default and icon; the name waits for the owner) and 5 are built as written by card `playtest-quick`. Notes 1, 3, 6 and 7 wait for the owner's answers on the question page in `milestone-5-rev-1-attempt-2-playtest/`; their cards are written once the answers are in.

8. (owner, 2026-12-04, verbatim) the recruit and build page, units and buildings should have an i icon that shows bonues and stats in a tabular format. basically, help the players understand the stats and effects better.

Note 8 goes to card `rail-reasons`, which owns the unit info pane and the shared tooltip.

## Battles with several sides (note 7): the rule as answered

Source: `milestone-5-rev-1-attempt-2-battles/owner-answers.md`. This replaces the 18 November 2026 rule (Milestone 2 Revision 6, section 1.6) for assaults, entries and standing battles alike.

1. **Grouping.** In one battle, the attacking sides are grouped. Two attackers are in the same group unless they are formally at war (`diplomacy.wars`). A group of several sides is a **combined operation**: one attacker whose attack is the sum. A combined result applies to every unit in it alike (10% losses means 10% of each side's units). Every member's planned Air Support on the place counts toward the one roll (up to the scenario's cap) and faces interception; the members' faction modifiers do not stack: the best member's count. Each side's army keeps its own morale and retreat.
2. **Split defence.** With two or more groups, the defender's defence is split across the groups in proportion to their attack (rounding in the defender's favour, as the odds do), and each group fights its share in an ordinary two-sided roll. The defender takes every result, but each result hits only the share of the defence that group fought: its losses are scaled by that share, and it is broken only by a group that fought more than half of it. Splitting never costs the defender more than one combined attack would.
3. **Who holds.** Of the groups that win, the one with the most attack left holds the place. Other winning groups stay, and the place is contested between them and the holder: a standing battle next turn, under this same rule. A tie is decided as standing roles already decide one.
4. **Inside a winning combined operation**, the side that brought the most attack holds the place.
   - Other sides with **Military Access** from the holder (the Passage clause, renamed) stay as guests: no battle, no contest.
   - Other sides without it make the place contested and start a **crisis**.
5. **Crisis.** In the next turn's planning, the two sides either sign Military Access (the holder grants it to the other) or one side moves all its armies out. Otherwise, in that turn's resolution, they are at war: trust falls as for a declaration, and they fight there as a standing battle. The deadline in turns is scenario data, defaulting to the next turn.
6. **Military Access** is the Passage clause renamed in every player-facing word. It now also lets the grantee's armies stand in the grantor's ground as guests, as well as march through. Internal ids stay `passage`.
7. **Starting diplomacy.**
   - Spain: every pair of sides starts formally at war.
   - Europe 1805: starts with the historical treaties, coalitions and wars of autumn 1805, with sources.
   - Starting wars, treaties and pacts become scenario data.
8. **Readable results.**
   - A story card per battle: each side, alone, combined or split, its share of the defence, its roll and losses, and where its army ended up.
   - A map line for every army sent home or pushed back.
   - An info button explaining the rule with the battle's numbers.
   - A crisis banner on the turn results saying what to do and by when.
9. **Computer players** use all of it: they forecast split and combined battles, join or avoid combined operations, settle or fight crises, and grant or ask for Military Access. Battle goldens are regenerated. No sims unless the owner asks.

Cards:
- `battle-sides` (Opus): items 1 to 6 and 9, in the engine and AI. It freezes the battle outcome shape early for the UI card.
- `start-diplomacy`: item 7.
- `battle-story`: item 8. It starts once `battle-sides` freezes the outcome shape.

## Open notes for the owner (from reviews)

- A computer that promised a joint attack but has no unit that can legally make it (e.g. only an aircraft with no airfield in reach) records the promise as broken, with the usual trust cost. This was already the rule for a side with no route.
- The deadline sweep records only the error's type, never its message, on purpose: a store error's message can hold secrets (`src/test/server/turn.test.ts`, "one failing game blocks no other"). A computer's refused orders are no longer an error at all: they are dropped and kept in the host-only `dropped` record.
- `reachOf` in `src/main/ai/diplomacy/facts.ts` uses raw `legalMoves`, so a computer may count an aircraft's reach when proposing a joint attack. Passed to `battle-sides`.
