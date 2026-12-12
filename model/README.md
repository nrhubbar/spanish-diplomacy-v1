# The API model

The game's HTTP API, in [Smithy](https://smithy.io) IDL 2.0: every action, its request and reply shapes, their
limits, and the refusals with their statuses. The server and the browser are generated from it, and nothing else
says what the API is.

| File | Holds |
| --- | --- |
| `service.smithy` | The service (`sd.api#SpanishDiplomacy`), its protocol and every operation |
| `common.smithy` | Ids, numbers, the request id, and the seat, turn and draft mixins |
| `views.smithy` | The game, its seats, its talk and a turn, as the replies carry them |
| `errors.smithy` | One error per status, each naming its refusal codes |
| `game.smithy`, `treaties.smithy`, `talk.smithy`, `push.smithy`, `profile.smithy` | The operations, by group |

## Generating

`npm run api:gen` builds the model (`smithy-build.json`) and writes `src/api/`:

- `client/`, the browser client (smithy-typescript `typescript-client-codegen`), behind `src/api/call.ts`;
- `server/`, the server SDK in schema mode (`typescript-server-codegen`), behind `src/api/serve.ts`;
- `operations.ts`: each operation's group, each refusal code's status, and each input's closed sets. The server's
  action list and code table, and the stack's routes, come from it.

The generated code is checked in, so `npm ci && npm run build` needs no Java. Only the two seams import it;
`client/` and `server/` are left out of lint and Prettier, and get `// @ts-nocheck` (they are checked by their
generator, not by this project's stricter settings). `npm run api:check` (CI's `api` job) regenerates into
`build/api-check` and fails if `src/api` differs.

**Tools.** The Smithy CLI and Java are pinned in `mise.toml`, so run `mise x -- npm run api:gen`. The CLI fetches the
codegen plugins from Maven Central (versions in `smithy-build.json`), so there is no Gradle.

## Choices

**Protocol: `restJson1`, one `@http(method: "POST", uri: "/<Action>")` per operation.** This keeps the wire as it was:
`POST /<Action>`, a JSON body, and the refusal code in the body. The routes, the stack and the integration suites
are unchanged. `awsJson1_0` would put every call on `/` with an `X-Amz-Target` header. Each operation carries one
`@tags` entry: its group (`game`, `treaty`, `talk`, `advice`, `push`, `profile`).

**Refusals: one error per status** (`Malformed` 400, `Forbidden` 403, `NotFound` 404, `Conflict` 409,
`TooManyRequests` 429, `InternalFailure` 500, `Busy` 503). Each has a required `code` whose enum lists that status's
codes. The body is the server's own `{ code, refusal?, retryable?, saved? }`, written by `refuse` as before. The
client reads the fields, not the error's class: the class needs the `x-amzn-errortype` header, which the gateway's
CORS rules do not let a browser read.

**Server: the generated handler validates.** `createSpanishDiplomacyHandler` reads a body by its operation's input
shape, dropping members the model does not name, and checks types, required members, lengths, ranges and patterns.
A misfit is `malformed`. It does not check enum values or whole numbers, so `src/server/http/request.ts` adds those
from `operations.ts`, with the few rules no trait says: GetGame's id or invite code, the offered timers, and flags
that may only be `true`. A success is written by the output shape, so a reply holds only what the model names. The
unit tests check that this drops nothing a handler sends (`src/test/setup.ts`).

**Client: the generated client writes, the app's transport sends.** `callApi` lets the client serialize, then
hands the path and body to the transport, which keeps its token, timeout, keepalive and retries. Only
`authorization` and `content-type` go out: the SDK's own headers would fail the gateway's CORS rules. The
deserializers take what they are given, so a success is then held to the output shape's required members and types
(`fits`). One that does not fit is `bad-response`. A listed game this version cannot read is left out of the list.
The client loads with the online screens (about 41 kB gzip), not in the first chunk.

**`re2-wasm` is replaced.** `@smithy/server-common` checks patterns with `re2-wasm`. That package loads its `.wasm`
from beside the script, which a bundled Lambda does not have, and it never frees a compiled pattern. An npm override
puts `packages/re2-regexp` in its place: the same `RE2` class over `RegExp`. A pattern in the model must stay linear, as RE2 would
require: one anchored character class with a count, and no nested quantifiers or backreferences. `RegExp` would
accept more, and could backtrack for a long time on a hostile body.

**Lambdas bundle `@aws-sdk/core`.** The generated server uses its protocol code. Only the SDK clients stay external
(`infra/lib/game-lambda.ts`), so the bundle does not bind to whatever core version the Lambda runtime has. This adds
about 250 kB to each app Lambda.

**Numbers.** A whole number is an `integer` with a range. A time in milliseconds is a `long` (Smithy warns that a
browser cannot hold every `long`; these times stay far below the limit). The engine's own shapes (boards, orders,
treaty bodies, chat channels) are `document`s: the engine's Zod schemas and rules judge them, as before.

## Not yet modelled

The WebSocket messages (`watch`, `watching`, the change notices) are still checked by hand: by Zod in the browser
(`src/main/remote/wire.ts`), and by `src/server/socket/handlers.ts` on the server. Smithy has no socket protocol to generate them from. They are left
for later, as event-stream shapes or plain structures behind a document.
