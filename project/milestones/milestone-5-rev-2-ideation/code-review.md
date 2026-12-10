# Code review: Milestone 5 Revision 2 baseline

Graded: `main` at `66f0bb8`, 2026-12-08. Four read-only reviewers, one per slice. Rubric: section 3 of
`project/multiplayer-readiness-audit.md` (A1 to A13, B1 to B12), regraded from the code. Quality criteria are
graded A to F. Paths are under `src/main/` unless they start with another folder.

## Verdict

**Overall: C+. The architecture is sound and the bar falls at the surface.** Milestone 5 moved most of the
multiplayer rubric from Fails to Meets:

- the server checks who sends what;
- input is parsed once;
- the dice are unpredictable;
- players get a projected view;
- records carry versions.

The engine is pure and well typed. What a reader sees first is below the bar:

- no formatter: about 1,350 lines run past 160 characters, and lines up to 494;
- nested ternaries;
- about 1,700 design-ticket codes in comments (U-29, Q-D20-7, "Revision 3 (item 11)");
- a handful of very large functions and components;
- a second state system of nine hand-rolled stores beside Redux;
- CSS organised by revision rather than by component.

## Rubric (regraded)

| Id | Grade | Note |
|---|---|---|
| A1 Engine pure, deterministic | Meets | No randomness, clocks or browser APIs. |
| A2 Engine imports no app layer | Meets | Lint fence. |
| A3 One-way layers | Partial | `remote`, `runtime`, `tutorial`, `notifications`, `audio` and `pwa` are outside the lint layer list. `scenarios/lazySources.ts:25` dynamically imports `presentation`. `runtime/install.ts` imports `screens`. |
| A4 Engine explains in data | Meets | Was Fails. A lint rule bans sentences. |
| A5 State holds intent | Meets* | *Notifications still store English text. |
| A6 Components only render | Partial | The `renderOnly` lint rule covers `.tsx` only. Colocated `.ts` models under `screens/` and `map/` call engine rules. `PlaceCard.tsx` composes about 15 presentation functions itself. |
| A7 One copy of each rule | Partial | 5 unit-type lookups, `subTerritoriesOf` written 3 times, `capitalOf` twice, `groundOf` twice. |
| A8 Trust data past the loader | Partial | 41 `index.get(id)?.` in the engine against 19 `require*`. 3 fallbacks to an id in presentation. |
| A9 Rules are data | Meets* | *Generals live in the air module, so 1805 ships a fake air block. |
| A10 AI can use every order | Meets | 11 planners. |
| A11 One routing point | Partial | Was Meets. Navigation after server results; `setTimeout` navigate races the guard; the Diplomacy tab hand-rolls a route switch. |
| A12 Type safety | Partial | 0 `as any`, but 20 `as unknown as` and about 70 id casts. Request bodies are untyped on the client. |
| A13 Docs agree with code | Partial | Milestone names in comments; stale comments (`adviceSeam.ts`, `actions.ts:21`, README policy size). |
| B1 to B11 | Meets | Sender checks, parse once, turn and revision checks, field-by-field projection, KMS dice, pure service, simultaneous planning, server clock, JSON round trips, pinned versions, outcomes stored once. |
| B4 (new order kinds) | Partial | `isPublicOrder` ends in `default: return true`: a new order kind is public by default. |
| B12 Scenario on a server | Partial | The server lists scenario ids in code (`server/turn/scenarios.ts`). |

## Quality grades

| Area | Engine, AI, scenarios | Game, state, presentation | Screens, map, CSS | Server, infra, tests |
|---|---|---|---|---|
| Readability, formatting | C | D | D+ | C |
| Function and component size | C | C | C | C |
| Naming | B | C+ | B- | B |
| Duplication | C | C | C | C |
| Cohesion | C- | C | C | C |
| Types | B+ | B | B | B |
| Comments | B- | D+ | C | B- |
| Dead code | A- | B- | B- (11 dead CSS families) | B |
| Error handling | B | B+ | - | B |
| State architecture | - | B (Redux) | D (9 module stores) | - |
| CSS | - | - | C- | - |
| Infra and CI | - | - | - | C (policies tested only by deploying) |
| Tests | B | B | B | C (flat, jsdom everywhere, about 23-minute unit run) |

## Worst files

**Engine:**
- `engine/d20/front.ts` (`settleSite`, 152 lines);
- `engine/generals/changes.ts` (`commandChanges`, 170 lines; also handles air);
- `ai/assessment.ts` (155-line closure, string memo keys);
- `engine/diplomacy/settle.ts`;
- `engine/d20/standing.ts`;
- `engine/movement/routes.ts` (`describeRoute`, 8 positional parameters);
- `engine/recruitment/rules.ts` (four jobs; parses ids);
- `engine/air/pieces.ts`;
- `scenarios/loader/manifestChecks.ts`.

**Game, state, presentation:**
- `remote/client.ts` (670-line closure, six concerns, real clock);
- `state/gameSlice.ts`;
- `state/planning/proposal.ts` (590 lines, queries and transitions together);
- `presentation/placeCard.ts` (30 loose exports);
- `presentation/ledger.ts` and `rollLedger.ts` (English outside i18n);
- `game/adviceSeam.ts` (mutable global; the GameClient seam leaks for advice and chat).

**UI:**
- `screens/diplomacy/Builder.tsx` (220-line component);
- `screens/OrdersScreen.tsx` (seven concerns, side effect in render);
- `map/MapLayers.tsx` (18 props, setState in render);
- `screens/diplomacy/DiplomacyScreen.tsx`;
- `styles/_layout.scss` (1,032 lines, organised by revision);
- `screens/online/StoppedCover.tsx`;
- `screens/online/Lobby.tsx`;
- `screens/diplomacy/chat/talk.ts`.

**Server, infra, tests:**
- `server/http/actions.ts` (532 lines; seat, lobby and clock rules in the HTTP layer);
- `server/platform/cloud/dynamoStore.ts`;
- `infra/lib/game-api-stack.ts`;
- `infra/bootstrap/dev-cfn-exec*.json` (83 to 87% of IAM's size limit; tested only by deploying);
- `vitest.config.ts` (jsdom for every file);
- `.github/workflows/ci-cd.yml`;
- `src/test/support.ts`;
- the 3,600-line template snapshots.

## Models to copy

**Engine:**
- `engine/modules.ts`;
- `engine/visibility.ts` (`viewFor`);
- `ai/computerPlayer.ts` and `ai/orders/sack.ts`;
- `engine/ids.ts`;
- `scenarios/loader.ts`.

**Game:**
- `game/commandSchema.ts`;
- `game/projection.ts`;
- `tutorial/machine.ts`;
- `presentation/refusals.ts`;
- `runtime/seam.ts`.

**UI:**
- `map/camera.ts`;
- `audio/musicPlayer.ts`;
- `components/Fold.tsx`;
- `screens/online/OnlineRoutes.tsx`.

**Server:**
- `server/store/port.ts`;
- `server/app/index.ts`;
- the Lambda entries;
- `test/server/storeContract.test.ts`;
- `server/http/schemas.ts`.

## Refactor list

**Must:**
1. **Formatter and limits.** Prettier at about 120 columns. Lint rules: `max-len`, `max-lines-per-function` (about 60, warn) and `no-nested-ternary`. One mechanical commit.
2. **Comments.** Strip ticket and milestone codes and keep the "why". Add a lint rule against milestone names in `src/main`.
3. **Engine.**
   - Give generals their own rule area and delete 1805's fake air block.
   - Write one unit-lookup module, and use `require*` everywhere.
   - Split the six functions over 120 lines; `describeRoute` takes an options object.
   - Make order privacy exhaustive.
4. **Game.**
   - Move the seat, lobby, pause and clock rules from `server/http/actions.ts` into `game/` service commands.
   - Make HTTP table-driven.
   - Put advice and chat on `GameClient` for both hosts.
   - Type request bodies from one shared contract.
5. **Client.**
   - Split `remote/client.ts` into drafts, adopt, lobby and talk, and inject its clock.
   - Split `proposal.ts` into queries and transitions.
   - Build one `placeCardView` view model.
   - Finish i18n in the ledgers and notifications.
6. **UI.**
   - Fold the nine module stores into one Redux `ui` slice.
   - Make the Orders card host a reducer with a pure screen model.
   - Widen `renderOnly` to `.ts` models and move them to `presentation/`.
   - Add path builders.
   - Leave routing to the guard.
7. **Layers.** Add `remote`, `runtime`, `tutorial`, `notifications`, `audio` and `pwa` to the lint layer list.
8. **Infra.**
   - Add an offline policy coverage test: every resource type, tagging action and `Fn::ImportValue` in the synthesized templates is checked against the execution policies.
   - Add a pre-deploy check that the live policy versions match the files.
   - Undo the dev workarounds.
   - Make the deploy jobs one reusable workflow.
   - Keep one action list.
9. **Tests.**
   - Run Vitest in Node by default and jsdom only for `.tsx` tests.
   - Mirror `src/main`, and rename revision-named tests.
   - Give fixtures a fixed clock.
   - Replace fixed sleeps with polling.

**Nice:**
- CSS by component, with spacing, z-index and breakpoint tokens, and the dead families deleted (needs new baselines).
- `presentation/` grouped into subfolders.
- Compile-time checks that the schemas and the engine types agree.
- Store a raised unit's faction and type instead of parsing them from its id.
- Split `Builder` and `MapLayers`.
- Targeted infra assertions in place of the large snapshots.
- A generated scenario import map for the server.

## Prod release notes

- No prod execution policy exists in `infra/bootstrap`, because prod uses the stock bootstrap. Check which policies are attached: `aws iam list-attached-role-policies --role-name cdk-hnb659fds-cfn-exec-role-756988898359-us-east-1`. If it is AdministratorAccess, the dev failures can't recur in prod.
- These must exist before the first `v*` tag:
  - the production environment's secrets: `API_ALLOWED_EMAILS`, `API_GOOGLE_CLIENT_ID` and `ALARM_EMAIL` (`ALARM_EMAIL` is not checked by the job);
  - `VAPID_PUBLIC_KEY`;
  - Secrets Manager `spanish-diplomacy/prod/cognito-google-client-secret` (resolved at deploy) and `spanish-diplomacy/prod/vapid-private-key`;
  - the Cognito prefix and the Google redirect.
- Undo the tag workaround first. Its test asserts that prod's game API stack has no stack tags.
- The README's prod procedure is one line, and the prod smoke test runs no API suite.
