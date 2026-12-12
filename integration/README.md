# Headless API integration tests

A suite that plays the game through the public API over real HTTP, with no browser and no import of
`src/server` or `src/main` (it has its own small Zod schemas for what it asserts, so an accidental
contract change fails here). It is kept as a regression net for the API: the same tests run against
the local server on every CI run and against the deployed dev stage after each dev deploy.

```
npm run test:api        # local target: starts the real handlers on free ports, about 15 to 40 s
npm run test:api:dev    # the deployed dev stage (skips with one line while it has no test users)
INTEGRATION_STORE=dynamo npm run test:api   # the same, over DynamoDB Local (needs Java; the jar is fetched once)
```

`npm run test:api` is part of `npm run verify` (and so of CI's Verify job). It is not part of
`test:unit` or the coverage gate: its files end in `.api.ts`, its config is
`vitest.integration.config.ts`.

## What is in it

| Suite (`integration/suites/`) | What it proves |
|---|---|
| `contract.api.ts` | Every action's happy path and every refusal code a caller can reach, with the exact HTTP status; unknown action, wrong method, bad JSON, a 600 KB body, missing and malformed sign-in; pagination of `ListTurns`; the `codes` table is fully exercised. |
| `wholeGame.api.ts` | Spain 1936 (two people and a computer seat) and Europe 1805 (three people) played to turn 4 with real orders, reports read by each seat, past turns listed. |
| `privacy.api.ts` | A seat never sees another seat's saved orders while a turn is open; a stranger gets `unknown-game` for everything, byte for byte as for a game that does not exist; invite codes only reach the host and seat holders; a host with no seat sees only what is public; no identity from a body. |
| `concurrency.api.ts` | Two saves racing (one wins, the other is `stale-revision` and shown the saved copy); everyone ending the turn at the same instant resolves it once; repeated End Turn; `StartGame` twice; two people taking one seat. |
| `deadlines.api.ts` | A timed game where one person never sends: the turn resolves at the deadline with the saved orders standing; orders after it are `deadline-passed`. |
| `lifecycle.api.ts` | Lobby rules, a host who gives up their seat, deleting a lobby, taking over a computer seat mid-game (`RequestSeat`, `ApproveSeat`), pause and resume, the idle stop after three turns nobody acts, and a game that ends on a victory. |
| `reopen.api.ts` | A seat that has sent takes End Turn back (`StartSeat` with `reopen: true`), changes its orders, sends again, and the turn is played with the changed ones; a late copy of the first End Turn is refused; the reopen racing the last End Turn either wins (the turn waits) or is `wrong-turn`. |
| `treaties.api.ts` | Two people draft, amend (marks cleared, a stale mark is `draft-changed`), sign and see the treaty in force; a refused draft makes none; a create sent twice with one request id is one draft; a secret treaty never reaches the third seat in any reply or push (`treaty` pushes go to parties only); a computer party signs at the resolve; an ultimatum's orders are hidden from its target and run when it refuses; a stranger gets `unknown-game` for every treaty action. The contract suite holds each treaty action's happy path and every treaty refusal (`bad-treaty`, `draft-changed`, `party-committed`, `draft-limit`). |
| `socket.api.ts` | Where the target has a socket (a deployed stage, and the local server): connect refused without a token; `watch`, then `game-changed` after another player's End Turn; a non-member is `refused`. |

Two rules hold in **every** test of every suite, enforced by `support/recorder.ts` and `setup.ts`
on every reply the driver receives: no reply carries entropy, a seed-like key or raw bytes
(`support/leaks.ts` scans every body recursively), and every refusal code is in the table in
`support/codes.ts` with the status the table says. A code the table does not know fails the run.

## How it is built

```
integration/
  global-setup.ts      starts the local servers (child processes: scripts/dev-server.ts), provides the target
  setup.ts             after every test: fail if a run-wide rule was broken
  support/
    env.ts             which target, from environment variables (pure)
    target.ts          the target as a suite sees it: base url, capabilities, who is signed in
    driver.ts          Player: one typed call per action, never throws on a refusal
    game.ts            lobby, start, untilTurn / untilGame (wait on state), playTurn, refusal checks
    orders.ts          finds real, legal orders through the server's own validation
    schemas.ts         the suite's own Zod schemas for replies (strict where a leak would enter)
    codes.ts           refusal code -> HTTP status; fails on a code it does not know
    leaks.ts, recorder.ts, socket.ts
  suites/*.api.ts
```

**The target.** `{baseUrl, socketUrl?, authorization(person), capabilities}`, chosen by environment
(`support/env.ts`). Capabilities say what a run can do (`fastClock`, `socket`, `maxActors`,
`minGapMs`); a suite skips itself when it needs more.

- `local` (the default): `global-setup.ts` starts `scripts/dev-server.ts` twice on free ports, one on
  the real clock and one whose clock runs 600 times faster (`DEV_CLOCK_SCALE=600`, `DEV_SWEEP_MS=2000`;
  both are dev-server options added for this suite), so a 10-minute timer is a second or two of turn.
  Sign-in is `Authorization: Dev <name>`; names are `<run>-<suite>-<person>`, new every run. The store
  is memory, or DynamoDB Local with `INTEGRATION_STORE=dynamo`. Server logs go to
  `build/logs/api-integration/server-*.log`. There is no socket locally.
- `dev`: `INTEGRATION_API_URL` (and `INTEGRATION_SOCKET_URL`) and real tokens, below.

**Test seams.** Two more local servers run with `DEV_TEST_SEAMS=on` (off everywhere else): the `ordered` one
answers a call sent with `x-dev-after: <tag>` only after the one sent with `x-dev-tag: <tag>`, so a race is played
in the order a test names; the `down` one cannot resolve an End Turn inline (`DEV_INLINE_RESOLVE=down`). Both show
how many sweep passes have finished, and can hold the sweep (`support/seams.ts`: `afterWholeSweep`, `holdSweeps`).

**Waiting.** Nothing sleeps for a fixed time. `untilGame(viewer, id, what, predicate)` asks `GetGame`
with the version it has already seen (the server answers "unchanged" cheaply), 80 ms apart, and ends
the moment the state is right or the timeout (named in the error) is reached.

**Orders.** The board says where units are, not which moves are legal (that is the scenario's map).
`support/orders.ts` saves one trial move at a time and keeps those `CreateOrders` accepts (every
refusal must be `bad-orders`), preferring attacks, then saves the found moves together. So each turn
exercises order validation, and nothing in the suite knows a map.

## Adding a scenario

1. New file `integration/suites/<name>.api.ts`. Start from `const target = currentTarget();`.
2. People: `const [ana, bea] = cast(target, "<name>", ["ana", "bea"])`. Locally they are unique to the run;
   on the dev stage they are the shared test users, so ask for no more than you need and wrap the suite in
   `describe.skipIf(target.capabilities.maxActors < n)`.
3. A game: `startTable(host, spain, [{ factionId: "north", player: bea }], "republic")`, or `openLobby` for a
   lobby; play with `playTurn(table, seats, turnNumber)`; wait with `untilTurn` / `untilGame`.
4. Assertions: `expectShape(reply, schema)` for a success (add a schema to `support/schemas.ts` if needed),
   `expectRefusal(reply, "code")` for a refusal. A new refusal code goes in the Smithy model first (`model/errors.smithy`); `support/codes.ts` reads it from there.
5. Needs the fast clock? `cast(target, name, names, { fast: true })` and `describe.skipIf(!target.capabilities.fastClock)`.
6. Games are independent: never rely on another test's game. A started game cannot be deleted (it expires
   after 90 days); delete lobbies you make (`ana.deleteGame`).

A new API action: add its body type and a one-line method to `Player` in `support/driver.ts`, its reply shape
to `support/schemas.ts`, and tests (happy path and each refusal) to `contract.api.ts`.

## The dev target (needs the owner's approval before it can run)

`npm run test:api:dev` reads `INTEGRATION_API_URL` and test users from the environment and **skips with
one line** (`[api-integration] SKIPPED: ...`, exit 0) while they are absent. Nothing is deployed from this card.

The dev user pool signs in with Google only, so a headless run cannot sign in today. The target accepts
either ready-made Cognito **id tokens** (`INTEGRATION_TOKEN_1..3`; they last an hour) or **credentials**
(`INTEGRATION_COGNITO_CLIENT_ID`, optional `INTEGRATION_COGNITO_REGION`, and `INTEGRATION_USER_n_EMAIL` /
`INTEGRATION_USER_n_PASSWORD` for n = 1 to 3), with which it signs in using Cognito `InitiateAuth`
(`USER_PASSWORD_AUTH`) over plain HTTPS: no AWS credentials and no SDK in the test job. Tokens are sent as
`Authorization: Bearer <id token>`. `INTEGRATION_SOCKET_URL` turns on the socket suite. `INTEGRATION_SLOW=1`
also runs the deadline suite on the real 10-minute timer (about 25 minutes a game; for a nightly run, not
every deploy).

### Proposed smallest safe way to give it test users (for the owner to approve)

All of it is in `infra/` and the dev stage only; none of it is done:

1. **A second app client on the dev user pool only**, named for the tests, with no secret and
   `ALLOW_USER_PASSWORD_AUTH` (plus refresh) as its only auth flow, no OAuth flows, no hosted UI, and the
   Google provider not attached. Prod's template does not change (the client is added only when the stage is `dev`).
2. **Make the two verifiers accept that client.** Today the HTTP API's JWT authorizer lists only the site client
   (`userPoolClients` in `game-api-stack.ts`) and the socket authorizer checks `CLIENT_ID` against the `aud` of
   the token (`src/server/socket/jwt.ts`). Both need to accept the test client too, or its tokens are refused
   (HTTP 401, socket 401). The socket's `CLIENT_ID` is a single value today: it needs to become a list (a small
   code change in `src/server/socket/authorizer.ts`, with a test).
3. **Two or three native test users**, created once by a script (`AdminCreateUser` with `email_verified=true`, then
   `AdminSetUserPassword --permanent`), with long random passwords. Their emails (for example
   `api-test-1@<a domain the owner controls>`) must be on the dev allow-list (`API_ALLOWED_EMAILS` of the `dev`
   GitHub Environment), because the pre-sign-up and pre-token Lambda checks it: they are in the same list as the
   owner's, which is what keeps the allow-list the single gate.
4. **Credentials** in Secrets Manager (`spanish-diplomacy/dev/api-test-users`) as the source of truth, copied to the
   GitHub `dev` environment as secrets `INTEGRATION_COGNITO_CLIENT_ID`, `INTEGRATION_USER_n_EMAIL`,
   `INTEGRATION_USER_n_PASSWORD`. Never in `production`, never in the repository; the `smoke-dev` job already runs in
   the `dev` environment, which only `main` may deploy to.

Risks and how they are contained:

- *Password sign-in exists on the dev pool.* Anyone who learns a test user's password gets a dev token for that
  user only. Contained by: long random passwords, the allow-list still refusing everyone else, an app client that can do
  nothing else (no Google, no hosted UI), and dev holding no real data (90-day expiry; a stage the owner plays on
  and the tests share).
- *The test users are on the allow-list.* If their emails are on a domain nobody controls, someone could register it
  and receive a Google or reset mail. Use a domain the owner controls, and since Cognito never mails them in this
  flow, keep recovery off (it already is: `AccountRecovery.NONE`).
- *Test games pile up on dev.* Lobbies the suite makes are deleted; started games cannot be deleted by the API and
  expire after 90 days. A weekly count is cheap; a purge script (list games for the test users, delete from the table
  by key) is a follow-up if the numbers matter.
- *Throttling.* The API allows 10 calls a second (bursts of 20); the driver keeps a minimum gap and retries 429.
- *Prod.* The client and users exist only in the dev stack (a test in `infra/` should assert that prod's template has neither), and the prod GitHub Environment gets no `INTEGRATION_*` secret. The suite creates games and signs in as whoever its environment says, so it must only ever be given the dev API's address (the CI step takes it from the dev deploy's outputs).

Not confirmed without a deploy: that API Gateway's JWT authorizer accepts `Bearer <id token>` and accepts a
second client in `audience`; that the socket's `$connect` accepts the token in the query as documented; the
exact status API Gateway gives a missing token on each route (the suite accepts 401 with `{"message": ...}`).
