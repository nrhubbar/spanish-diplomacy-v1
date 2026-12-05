# The server

One application, two hosts. `src/server/app` is the whole server: routing, limits, retries, the
push time budgets, what happens after a commit, the settle step, error mapping and logging. It
reaches everything outside the process through **ports**. A **platform** supplies one of each port.
A **host** (a Lambda entry, the local server) only turns an event into one call of the application
and the answer back.

```
src/server/
  app/            createApp(platform), the ports (ports.ts), and the application's parts
  platform/
    cloud/        AWS: DynamoDB, KMS, Secrets Manager, API Gateway Management API, Cognito keys, fetch.
                  The only place the AWS SDK is imported. Reads its settings from env in one function.
    local/        Memory store, node crypto, a generated push key, an in-process socket hub, a recording
                  push sender, the `Dev <name>` sign-in. Nothing a Lambda bundle reaches.
  lambda/         The five Lambda entries (http, turn, socket, authorizer, purge): three lines each.
  http/ socket/ notify/ turn/ store/ entropy/   The features the application is made of (pure over their deps).
scripts/dev-server.ts   The local host: HTTP, WebSocket and the sweep over createApp(local()).
```

## The ports (`app/ports.ts`)

| Port | What it is for | Cloud | Local |
| --- | --- | --- | --- |
| `GameStore` | games, turns, connections, deadlines | DynamoDB (`dynamoStore.ts`) | memory (or DynamoDB Local via `DEV_STORE=dynamo`) |
| `PushStore` | web push subscriptions | DynamoDB (`dynamoPushStore.ts`) | memory |
| `Entropy` | random bytes, never logged | KMS GenerateRandom | `crypto.randomBytes` |
| `Clock` | `now()` | `Date.now` | `Date.now`, or the `clock` option |
| `Secrets` | the web push signing key | Secrets Manager | `VAPID_PRIVATE_KEY`, or one generated per run |
| `SocketPoster` | send a frame to a socket connection | API Gateway Management API | the in-process hub |
| `PushSender` | the HTTP call to a browser push service | `fetch` | records (or `fetchPushSender`) |
| `Log` | one JSON line | `console.log` | `console.log`, or the `log` option |
| `Scenarios` | the shipped rules by id | the bundled JSON | the same |
| `TokenVerifier` | who a socket token names | Cognito keys, RS256 | `Dev <name>` |

## The rules of the shape

- A Lambda entry is `export const handler = <adapter>(createApp(cloud()));` and nothing else. The two socket Lambdas
  (authorizer, socket) use the socket-only slice instead, `<adapter>(createSocketApp(cloudSocket()))`: no scenarios, no
  engine, a 19 KB bundle (`infra/test/lambda-bundles.test.ts` caps every bundle).
- The application and the features never read `process.env`, the wall clock, the console, a global `fetch` or random bytes:
  settings, `Clock`, `Log`, `PushSender` and `Entropy` are how they get them (eslint, `portsOnly`).
  Adapters (`platform/cloud/events.ts`) translate the AWS event and reply; they hold no rule.
- Nothing outside `platform/cloud` imports the AWS SDK, and nothing outside it imports `platform/cloud`
  except a Lambda entry. Nothing but the local server and tests imports `platform/local`.
  `eslint.config.js` enforces both; `src/test/server/shape.test.ts` and `infra/test/lambda-bundles.test.ts` check them.
- `src/test/server/entries.test.ts` plays one game through the application and through the entries, over the
  same local ports, and compares every reply, frame, push and log line.

## Adding a downstream dependency

1. Name the port in `app/ports.ts` as a small interface with no cloud type in it, and add it to `Platform`.
2. Give it a cloud adapter under `platform/cloud/` (the only place its SDK is imported) and wire it in `cloud()`;
   read any new setting from `env` there and nowhere else. Use `lazyPort` if it is an SDK client, so it loads on first use.
3. Give it a local stand-in under `platform/local/` and wire it in `local()`, with an option to swap it in tests.
4. Take it from `platform` in `createApp` and pass it down as a plain `deps` field. Add the stack's environment
   variable and IAM permission in `infra/lib`, then a test that uses the local stand-in.

## Treaty actions (`http/treaties.ts`)

Five actions, `POST /CreateDraft`, `/AmendDraft`, `/MarkDraft`, `/AbandonDraft`, `/EndAgreement`, run the game service's
`draft-treaty`, `mark-treaty`, `abandon-treaty` and `end-agreement` commands exactly as a local game does and save with the
version they loaded (redone on a lost race). They are not orders: they change the board being planned on at once, and a seat
that has ended its turn is refused (`turn-ended`), as after the deadline (`deadline-passed`).

- **Reply**: `{ diplomacy, draftId?, version }`, the caller's own view only (`diplomacyShape`, over the engine's `diplomacyView`).
  Refusals are `{ code, refusal? }`: `bad-treaty` carries the engine's reason in `refusal`; `draft-changed` and `party-committed`
  are also codes of their own (with the same `refusal`); `draft-limit` (429) is the per-seat cap of 60 accepted commands a turn.
- **Repeats**: `CreateDraft` takes an optional `requestId` (the record keeps each seat's latest, for the turn): the same id is the same draft.
  An amendment whose terms the draft already holds, a mark already given and an agreement already ended the same way answer success and save nothing.
- **Idle**: an accepted command counts as the seat acting, for the idle counter.
- **Views**: `GetTurn` carries the diplomacy inside `board` (through `viewFor`); `GetGame` carries `diplomacy` for a caller who holds one seat.
- **Pushes**: `treaty` goes to the players holding a draft's parties only (secret or not); a mark goes to the marker alone, unless it
  made the draft vanish (then the parties); an ended agreement's intent goes to its giver. `trust` goes to everyone after a resolution
  in which the public ledger, wars or public pacts changed (worked out from what a spectator reads, so a secret treaty never sets it).
  A change's `to` names recipients and is never sent in the frame.
- **Record**: `GameRecord.diplomacyActs` (this turn's per-seat counts and create request ids) is stored with the game and never in a view.
- **The `trust` push fires for secret events too.** It is sent whenever the public ledger, wars or public pacts changed, and trust numbers are
  public by an earlier decision (the engine's `diplomacyView` shows every pair's trust to everyone). A secret treaty's own effects are
  not in that view, so they never set the flag; but a secret breach moves its victims' trust values, which are public, and can set it. What it
  tells a non-party is nothing beyond what `GetGame` already shows it (`trust` values changed): no party, clause or draft.

## Talk actions (`http/chat.ts`) and advice (`http/advice.ts`)

Six talk actions (`ChatSay`, `ChatAsk`, `ChatOpenGroup`, `ChatMute`, `ChatReport`, and the host's `ChatClearReport`) run the game
service's chat commands as a local game does; a computer addressed answers in the same reply, planned from its own channel view.
The seat is named in the body but must be one the verified token holds (`not-your-seat` otherwise); inputs are parsed in `schemas.ts` with limits.

- **Reply**: `{ chat, channel?, version }`, the seat's own talk only (`chatShape`, rebuilt field by field over the engine's `chatView`); `ChatClearReport` answers `{ reports, version }`.
  Refusals: `bad-chat` carries the engine's reason in `refusal`; `chat-limit` (429) is the cap of 60 accepted commands per seat per turn.
- **Repeats**: `ChatSay` and `ChatAsk` take an optional `requestId` (the record keeps each seat's latest four): a retry posts once. A mute again, a report again, a group again change nothing.
- **Idle**: talk does not count as acting for the idle stop.
- **Views**: `GetTurn` carries the seat's channels inside `board`; `GetGame` carries `chat` for a caller who holds one seat and, for the host, `chatReports`: each report has an opaque `handle` (an HMAC keyed by `GameRecord.chatKey`, made with the first report) and its `turn`; the channel, reporter, message and reason come only for a channel the host's own seat can read. `GetGame` takes an optional `factionId` (a seat the caller holds) for a caller with several seats. `ChatClearReport` takes `{gameId, handle}`; a handle that matches nothing is `bad-chat` / `message-unknown`.
- **Pushes**: kind `chat`, content-free, to the players whose own chat view changed (and the host when the reports it can read changed).
- **Record**: `GameRecord.chatActs`, never in a view. Log lines hold the code and the engine's reason, never a word of text.

`AdviseTreaty` (`{ gameId, factionId, turnNumber, body }`) answers what each computer party would say to a draft, through the host's `adviseOnDraft`
and rebuilt field by field. Read-only: nothing saved, nothing pushed. It has its own gateway throttle (like the treaty routes) and keeps no counter.
