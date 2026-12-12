# Infrastructure

An AWS CDK app (TypeScript) that hosts Spanish Diplomacy in one AWS account (us-east-1) as two stages.

| | dev | prod |
|---|---|---|
| Site | https://dev.spanish-diplomacy.nicholas-hubbard.com/ | https://spanish-diplomacy.nicholas-hubbard.com/ |
| Stacks | `SpanishDiplomacyDevGithubDeploy`, `SpanishDiplomacyDevSite`, `SpanishDiplomacyDevGameApi` | `SpanishDiplomacyGithubDeploy`, `SpanishDiplomacySite` (unchanged names), `SpanishDiplomacyGameApi` |
| Deployed by | a push to `main` (after the checks pass) | a release tag `v*` cut from a commit on `main` |
| GitHub Environment | `dev` (deploys from `main` only) | `production` (deploys from `v*` tags only; add a required reviewer) |
| Deploy role | `spanish-diplomacy-dev-github-deploy`, trusts the `dev` environment | `spanish-diplomacy-github-deploy`, trusts the `production` environment |
| CDK bootstrap | its own, qualifier `sddev` | the existing default, `hnb659fds` |
| Public | No. Google sign-in with its own allow-list | Yes |

Other branches and pull requests run the checks only. After each deploy the pipeline runs the dye test (the live site serves this commit and all its assets) and the smoke test (plays a turn in Chromium) against that stage.

`lib/config.ts` holds the stage table; `lib/app.ts` builds the stacks. `STAGE=dev|prod` builds one stage (a deploy never touches the other stage's stacks); without it `cdk synth` builds both.

Prod's template is pinned by `test/snapshots/prod-site.json`, captured before the stage refactor; `npm test` fails if it drifts. The one intended prod change is in its GithubDeploy stack: the deploy role's trust moves from `refs/heads/main` to the `production` GitHub Environment.

Why environments and not a ref in the trust: a workflow file on any branch can be edited to run a deploy job, but a job can only use an environment if the environment's deployment rule admits its ref. So the OIDC `sub` is `repo:nrhubbar/spanish-diplomacy-v1:environment:production` (StringEquals), and the rule on `production` admits only `v*` tags. The workflow also refuses a tag that is not on `main` (defence in depth).

## Commands

```
mise run infra:check                 # typecheck, tests, synth of both stages; no AWS credentials needed
STAGE=dev mise run infra:diff        # diff one stage against the account
STAGE=dev mise run infra:policies    # are dev's hand-applied policies live as committed? (prod has none)
STAGE=dev mise run infra:deploy      # infra:policies, then deploy one stage (writes infra/cdk-outputs.json)
STAGE=dev mise run publish           # upload build/dist to that stage's bucket
STAGE=dev mise run dye | smoke       # prove the stage serves this commit / plays a turn
```
`STAGE` defaults to `prod` for publish, dye and smoke, and must be given for deploy and diff.

## How the dev gate works

Dev must never be publicly loadable, and CloudFront has no login of its own. The gate uses CloudFront's built-in signed cookies, so no code runs per request:

1. The site behaviour has a trusted key group. A request without a valid CloudFront signed cookie never reaches S3: CloudFront answers 403 and a custom error response shows the sign-in page from `/_auth/signin`.
2. `/_auth/*` is the one public path. It goes to a small Lambda (`lambda/dev-gate/`, Function URL with IAM auth, reachable only through this distribution by origin access control).
3. Sign in: `/_auth/login` sends the browser to Google (authorization code flow, a random `state` kept in a short-lived cookie). `/_auth/callback` exchanges the code for an ID token over TLS, then requires: audience is our client id, issuer is Google, `email_verified` is true, and the email is on the allow-list. Only then does it set the three CloudFront cookies (`CloudFront-Policy`, `-Signature`, `-Key-Pair-Id`), signed with the private key, valid for 12 hours, scoped to the dev domain. Anyone else gets a refusal and no cookie. `/_auth/logout` clears them.
4. An empty allow-list admits nobody; a missing or invalid public key makes CloudFormation refuse the deploy. Both fail closed.

Why not Cognito: dev needs one allow-list of a few people, and the Lambda is about 100 lines; the `api` card's player user pool stays its own. If the API card wants single sign-on it can later replace the Google call in `index.mjs` without touching the CloudFront side.

The sign-in page is served with status 200 by the Lambda; CloudFront rewrites it to 403 for the browser. **On the first dev deploy, verify that a signed-out visit to the site shows the sign-in page** (not a bare CloudFront error), and that a signed-in visit shows the game.

Limit worth knowing: a missing object in the bucket also returns 403 from S3, so a mistyped dev URL shows the sign-in page.

## The game API (`lib/game-api-stack.ts`, one per stage)

`SpanishDiplomacyDevGameApi` and `SpanishDiplomacyGameApi`: a DynamoDB table (the store's own table definition: on demand, expiry on, a stream), Cognito signing in with Google only, an HTTP API with a JWT authorizer on every route (`POST /<Action>`, 15 routes, 10 calls a second with bursts of 20), the game Lambda, the purge Lambda on the table's stream (only the expiry deletions wake it), and the turn service (`lib/turn-stack.ts`) on the same table. Every Lambda keeps its logs 30 days. Production's table also has point-in-time recovery and deletion protection; dev's does not. A call with no or a bad token is refused by API Gateway and never reaches a Lambda.

**Live updates (`lib/socket-stack.ts`, inside the same stack).** A push-only WebSocket API per stage (stage name `dev` or `prod`; output `SocketUrl`, `wss://<id>.execute-api.<region>.amazonaws.com/<stage>`), throttled at 10 messages a second with bursts of 20. `$connect` runs a Lambda authorizer that reads the Cognito token from the `token` query parameter (browsers cannot set headers on a WebSocket) and verifies it against the pool's keys; no token or a bad one gets a 401 and no connection. `$connect`, `$disconnect` and `$default` go to one Lambda that keeps connections in the game table. The game and turn Lambdas push through `SOCKET_ENDPOINT`; each role may do `execute-api:ManageConnections` on this API's `<stage>/POST/@connections/*` only. No access log is kept for the stage, because the URL carries a token. The dev boundary gained one statement, `SocketPush`, for `*/dev/POST/@connections/*`; the execution policies needed nothing more (WebSocket APIs are API Gateway `/apis`, and the Lambdas, roles and log groups carry the stack's `SpanishDiplomacyDevGameApi` name). Update the boundary before the first dev deploy that contains it: `aws iam create-policy-version --set-as-default --policy-arn arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-boundary --policy-document file://infra/bootstrap/dev-boundary-policy.json`.

**Smoke test after the first dev deploy of the socket (not yet done: nothing is deployed).** Take a dev id token for an allowed account (the same one the site sends to the API), then, with `npx wscat` (or any WebSocket client): `wscat -c "<SocketUrl>?token=<id token>"`, send `{"type":"watch","gameId":"<a game that account holds a seat in>"}`, and expect `{"type":"watching",...}`. Also check that connecting with no token or a bad one fails with 401, and that `{"type":"ping"}` answers `{"type":"pong"}`. A `watching` answer proves the authorizer's `principalId` reaches the `$default` route. If every watch answers `{"type":"refused"}` and the socket Lambda's log says `no-identity`, API Gateway does not pass the authorizer context on later messages: the fallback is to store the token's `sub` at `$connect` (a connection record that does not yet name a game, which needs a small change to the store port) and read it back in `$default`.

Who may sign in: a Lambda on Cognito's pre-sign-up and pre-token triggers refuses any email that is not on the stage's list (`API_ALLOWED_EMAILS`), so a person removed from the list cannot get a new token (the one they hold lasts at most an hour). Dev and production have separate lists because each GitHub Environment holds its own secret.

Outputs of each stack: `ApiUrl`, `UserPoolId`, `UserPoolClientId`, `HostedUiDomain` (plus `TableName`, `GameFunctionName`). The site needs the first four.

CORS and the sign-in redirect addresses admit the stage's own site origin. Dev also admits the local page for `npm run dev:remote`: `http://localhost:5173` for sign-in return and logout (Cognito accepts plain HTTP only for `localhost`, so run the local page at `localhost`, not `127.0.0.1`) and, in the API's CORS list only, `http://127.0.0.1:5173` too. If the client's sign-in return page is not `/` or `/assets/` of the site, add it to `callbackUrls` in the stack.

### The job path (`lib/jobs.ts`, inside the same stack)

The APIs never do slow work in the request: they write a job item and return. A job item has `PK` `GAME#<gameId>`, `SK` `JOB#setup` or `JOB#resolve#<turnNumber>`, and the attributes `kind` (`setup` or `resolve`), `gameId` and, for a resolve, `turnNumber`. From there:

1. **The table's stream** carries new and old images (`NEW_AND_OLD_IMAGES`): the purge reads an expired game's old image, the job pipe a job item's new one. A table has one stream, so it carries both.
2. **An EventBridge Pipe**, `SpanishDiplomacy[Dev]-Jobs`, reads the stream one record at a time and keeps only new job items: the filter is `{"dynamodb":{"NewImage":{"SK":{"S":[{"prefix":"JOB#"}]}}},"eventName":["INSERT"]}`. It starts one execution per item (fire and forget) with the input `{"image": <$.dynamodb.NewImage>}`. A record it cannot deliver after 5 tries goes to the pipe's dead-letter queue.
3. **A standard Step Functions state machine**, also `SpanishDiplomacy[Dev]-Jobs`, takes the first element if the pipe sent a batch of one, then builds the job by kind: `{ "kind": "setup", "gameId" }` or `{ "kind": "resolve", "gameId", "turnNumber" }` (the number parsed from DynamoDB's string with `States.StringToJson`). It invokes the worker Lambda with that object. Lambda's own refusals (`Lambda.TooManyRequestsException`, `ServiceException`, `AWSLambdaException`, `SdkClientException`) are retried 6 times from 2 seconds, doubling, so a throttle does not use up the job's tries. Every other error is retried 3 times (after 5, 10 and 20 seconds). If the job still fails, it invokes the worker once more with `{ "kind": "fail", "gameId", "turnNumber" (a resolve's only), "error" }`, which marks the game stuck, and then fails the execution. `error` is text: the last try's Cause (for a Lambda error, its JSON with `errorType` and `errorMessage`), or the error's name when there is no Cause. Reading the job never fails the execution by itself: each attribute is checked before it is used. An item that names its game but has another kind, or a resolve without its turn, gets the same fail call with `error` "The job item could not be read." Only an item with no `gameId` fails at once (`UnknownJob`), because there is no game to mark. The execution times out after 30 minutes.
4. **The worker Lambda** (`src/server/lambda/worker.ts`; 1024 MB, 2 minutes, ARM) has the same access as the turn function: the table's item calls, `kms:GenerateRandom`, socket posts and the web push key. Its env is `STAGE`, `TABLE_NAME`, `LOG_LEVEL`, `SOCKET_ENDPOINT` and the VAPID pair.

The game Lambda cannot invoke the worker or start an execution: only the pipe's role may `states:StartExecution`, and only the state machine's role may invoke the worker (a test checks both). `JobsFailed` alarms on the state machine's `ExecutionsFailed`, `ExecutionsTimedOut` and `ExecutionsAborted` added together, and `JobDeadLetters` on the pipe's queue. Turn lines the worker logs feed the same `TurnsResolved`, `TurnResolveMs` and `StuckTurns` metrics as the turn function's.

**Not confirmed without a deploy:** whether Pipes sends a batch of one to Step Functions as an array (the state machine accepts both); whether CloudFormation switches the existing tables' stream from `OLD_IMAGE` to `NEW_AND_OLD_IMAGES` in place. A new view type means a new stream ARN, so the purge's stream mapping is replaced and starts again at `LATEST`. A game whose expiry falls during that deploy is not purged (acceptable, one-off: its items stay until removed by hand). Check the first deploy's events for the table and the mapping.

**Log level:** every server Lambda gets `LOG_LEVEL` from the stage (`logLevel` in `lib/config.ts`): `debug` in dev and `info` in prod. The dev gate's Lambda@Edge takes no environment variables, so it has none.

**Dev policies for the job path** (owner step, below):
- The boundary gains `Jobs`: `states:StartExecution` on `stateMachine:SpanishDiplomacyDev*` and `lambda:InvokeFunction` on `function:SpanishDiplomacyDev*`. That lets the pipe and the state machine each do their one thing.
- The exec policy gains `DevJobs`: `pipes:*` and `states:*` on `pipe/SpanishDiplomacyDev*` and `stateMachine:SpanishDiplomacyDev*`. `iam:PassRole` for the new roles was already there (`PassDevRolesToServices`, `role/SpanishDiplomacyDev*`).
- To make room under the 5,400-character cap, `DevAlarms` and `DevDashboardTagging` name their tag calls as `cloudwatch:*Resource`. On alarms and dashboards that matches exactly the three it replaces: `TagResource`, `UntagResource` and `ListTagsForResource`.
- The data policy does not change.

The Pipes and Step Functions resource schemas also list calls this stack never makes: log delivery, Firehose, customer-managed keys and a Pipes service-linked role. The pipe has no log destination and both use AWS-owned keys. They are excluded in `test/policy-exclusions.ts`, each with its reason, not granted.

### What the owner sets up for the game API, in this order

1. **Google OAuth client for Cognito.** In Google Cloud Console, Credentials, create an OAuth client of type Web application (one per stage, or one client with both addresses). Authorized redirect URI: `https://<prefix>.auth.us-east-1.amazoncognito.com/oauth2/idpresponse`, where `<prefix>` is `spanish-diplomacy-dev` for dev and `spanish-diplomacy-prod` for production (`authDomainPrefix` in `lib/config.ts`; if AWS says a prefix is taken, change it there and in Google). Keep the client id and secret. This is not the dev gate's client: that one redirects to the site's `/_auth/callback`.
2. **The secret, in Secrets Manager, before the first deploy** (CloudFormation reads it while creating the identity provider):
   ```
   aws secretsmanager create-secret --region us-east-1 --name spanish-diplomacy/dev/cognito-google-client-secret --secret-string '<client secret>'
   aws secretsmanager create-secret --region us-east-1 --name spanish-diplomacy/prod/cognito-google-client-secret --secret-string '<client secret>'
   ```
3. **GitHub Environment secrets** (never in the repository): `API_ALLOWED_EMAILS` (comma-separated Google emails) and `API_GOOGLE_CLIENT_ID` (the client id, not secret) in the `dev` environment and again, with production's own list and client, in `production`. Both deploy jobs refuse to run while either is empty. Without them a local synth uses a placeholder client id and an empty list (nobody can sign in).
   ```
   gh secret set API_ALLOWED_EMAILS --repo nrhubbar/spanish-diplomacy-v1 --env dev
   gh secret set API_GOOGLE_CLIENT_ID --repo nrhubbar/spanish-diplomacy-v1 --env dev
   gh secret set API_ALLOWED_EMAILS --repo nrhubbar/spanish-diplomacy-v1 --env production
   gh secret set API_GOOGLE_CLIENT_ID --repo nrhubbar/spanish-diplomacy-v1 --env production
   ```
4. **Update the dev policies.** The execution policy grew past what one managed policy holds (6,144 characters), so it is now two: `spanish-diplomacy-dev-cfn-exec` (the site, IAM, Lambda, logs, SNS, S3: `bootstrap/dev-cfn-exec-policy.json`) and `spanish-diplomacy-dev-cfn-exec-data` (event rules, queues, DynamoDB, Cognito, API Gateway, event source mappings, the Google secret: `bootstrap/dev-cfn-exec-data-policy.json`). The boundary changed too. Run once, from the repository root, with admin credentials, before the first dev deploy that contains this stack. If dev was already bootstrapped, the last command attaches the new policy to the existing execution role; otherwise step 6 below already does it.
   ```
   aws iam create-policy-version --set-as-default --policy-arn arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-boundary --policy-document file://infra/bootstrap/dev-boundary-policy.json
   aws iam create-policy-version --set-as-default --policy-arn arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-cfn-exec --policy-document file://infra/bootstrap/dev-cfn-exec-policy.json
   aws iam create-policy --policy-name spanish-diplomacy-dev-cfn-exec-data --policy-document file://infra/bootstrap/dev-cfn-exec-data-policy.json
   (cd infra && npx cdk bootstrap aws://756988898359/us-east-1 --qualifier sddev --toolkit-stack-name CDKToolkit-sddev \
     --template bootstrap/sddev-bootstrap-template.yaml --bootstrap-kms-key-id AWS_MANAGED_KEY \
     --cloudformation-execution-policies arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-cfn-exec,arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-cfn-exec-data)
   ```
   Added to the boundary: `dynamodb:BatchWriteItem` on dev tables and their indexes, `DescribeStream`, `GetRecords`, `GetShardIterator` on their streams, and `dynamodb:ListStreams` on `*` (it works nowhere else; the only data action the boundary lets on `*`, and a test names it). The data policy holds DynamoDB table management on `SpanishDiplomacyDev*` tables and streams; API Gateway HTTP API calls (creating needs the request tag `stage=dev`; changing needs the API tagged `stage=dev`; the dev stack's tag does both); Lambda event source mappings only for functions named `SpanishDiplomacyDev*`; reading the dev Google secret; and Cognito. **Cognito and API Gateway are scoped by tag, not by name:** `CreateUserPool` is allowed only with the request tag `stage=dev` (every dev stack carries it), and every other user pool action only on user pools tagged `stage=dev`. What remains broad: `cognito-idp:DescribeUserPoolDomain` is read-only on `*` (a domain has no ARN), and anyone able to deploy dev can tag a pool `stage=dev`, including one meant for production. This relies on CloudFormation passing the stack's tags to the pool and the API at creation, and on API Gateway applying the API's tag to its routes, stages and authorizers (unconfirmed: widen the named actions if a deploy is refused).
5. Deploy dev (a push to `main`), read the outputs, and sign in once with an allowed account. **Not confirmed without a deploy:** that the tag-scoped Cognito actions (CloudFormation must pass the stack tags to the pool when it creates it), the API Gateway verbs under the tag condition and the event source mapping actions are enough for CloudFormation (widen only the named action if AccessDenied), that `selfSignUpEnabled: false` still lets a first Google sign-in create the account, and that the Hosted UI prefixes are free.
6. Production follows the same steps at the first release tag after this lands: the `production` secrets must exist first, or the release job stops at its parameter check.

`test/game-api-stack.test.ts` checks the routes (one per action in `src/server/http/types.ts`), authorizer, throttling (the talk routes are picked by name: drafts, agreements, chat, advice), CORS, table, stream filter, Cognito, IAM, runtime and log retention, and the policies above. `test/logical-ids.test.ts` pins the logical id of every resource in the deployed dev stacks (`test/snapshots/dev-logical-ids.json`): the table, the pool and the log groups are retained, so a refactor that moved one would orphan it and start dev empty. After an intended change, `UPDATE_SNAPSHOTS=1 npm test` rewrites the file; review its diff (additions only, unless a replacement is meant).

### Web push: the signing key (owner, before the first deploy that has `notify`)

The turn Lambda signs push messages with a VAPID key pair (an ES256 key on P-256). The private key lives in Secrets Manager, one per stage, named `spanish-diplomacy/<stage>/vapid-private-key`, holding the 32-byte private key as base64url text. The Lambda reads it at cold start (the turn Lambda and the game Lambda, whose StopSeat can resolve a turn, may each read that one secret, and the dev boundary allows that one read, `TurnServicePushKey`); the public key is derived from it, never stored. Without the secret the turn Lambda still plays: the first push fails and is counted in the `notify` log line.

1. **Make a key pair** (Node 22, nothing to install; prints the private key then the public key, both base64url). Do it once per stage; never reuse a key between dev and prod:
   ```
   node -e 'const c=require("crypto").createECDH("prime256v1");c.generateKeys();console.log(c.getPrivateKey("base64url"));console.log(c.getPublicKey("base64url"))'
   ```
2. **Store the private key** (the first line it printed), before the deploy:
   ```
   aws secretsmanager create-secret --region us-east-1 --name spanish-diplomacy/dev/vapid-private-key --secret-string '<private key>'
   aws secretsmanager create-secret --region us-east-1 --name spanish-diplomacy/prod/vapid-private-key --secret-string '<private key>'
   ```
3. **Give the site its public key** (the second line; it is public, not secret). In GitHub, in each environment (`dev`, `production`), add a *variable* (Settings, Environments, Variables, not a secret) named `VAPID_PUBLIC_KEY`:
   ```
   gh variable set VAPID_PUBLIC_KEY --repo nrhubbar/spanish-diplomacy-v1 --env dev --body '<public key>'
   gh variable set VAPID_PUBLIC_KEY --repo nrhubbar/spanish-diplomacy-v1 --env production --body '<public key>'
   ```
   The verified build is shared by both stages, so each deploy job that finds the variable rebuilds the site with `VITE_VAPID_PUBLIC_KEY` set to it (same commit) before publishing. Without the variable the verified build is published unchanged and the site never shows the notifications button; the pipeline still passes.
4. **Update the dev boundary** (it gained one statement) with the `create-policy-version` command in step 4 above.

A new key makes every stored subscription undeliverable (push services bind a subscription to the key it was made with): players would have to turn notifications off and on again (and the stale ones count toward the 5-per-player limit until they expire after 180 days). Rotate only if the private key leaks.

## Monitoring (`lib/monitoring-stack.ts`)

With `ALARM_EMAIL` set, each stage gets `SpanishDiplomacy[Dev]Alerts` (the one SNS topic, with the email subscription) and `SpanishDiplomacy[Dev]Monitoring`. Without the email neither exists. AWS mails a confirmation to the address on the first deploy: confirm it, or no alarm reaches you. Prod's app also creates `SpanishDiplomacyBudgets`, once for the account (dev and prod share it, so it lives in prod's app only; a dev-only deploy never makes it).

**Alarms** (names `SpanishDiplomacy[Dev]-<Name>`, every one sends to the stage's topic, five-minute periods; a quiet night with no data is "fine" everywhere except the sweep):

| Alarm | Fires when |
|---|---|
| `ApiServerErrors` | at least 3 HTTP API 5xx in 5 minutes and 5 percent of requests |
| `GameErrors`, `GameThrottles` | the game Lambda errored or was throttled |
| `GameActionErrors` | an action logged outcome `internal` (it threw) |
| `PurgeErrors` | the purge Lambda errored |
| `TurnErrors` | the turn Lambda errored (it throws when games failed in the sweep) |
| `TurnDeadLetters`, `PurgeDeadLetters` | a message sits in the turn or purge dead-letter queue |
| `StuckTurns` | a log line from the turn service with outcome `contention` or `after-commit-failed`, or the Lambda's own "game(s) failed" error record. This is a metric filter on the turn log group (patterns are built in `monitoring-stack.ts` from the same field names the code logs, and tested against sample lines) |
| `SweepNotRunning` | fewer than 1 turn Lambda invocation in 5 minutes (missing data counts as breaching here) |
| `JobsFailed` | a background job failed, timed out or was aborted (after its retries, the game is marked stuck) |
| `JobDeadLetters` | a message sits in the job pipe's dead-letter queue (a job item never started an execution) |
| `TableThrottles`, `TableSystemErrors` | DynamoDB read or write throttles, or system errors, on the game table |

**Cost alarms:** one AWS Budget, `SpanishDiplomacyMonthly`, limit $50 a month, email when actual spend passes $25, $40 and $50, and when the forecast passes $50. It only mails: nothing is switched off. Budgets show spend with a delay of up to a day.

**Dashboard** `SpanishDiplomacy[Dev]-Overview`: requests and errors by action (Logs Insights over the game log group, so no per-action metric costs), failed or slow actions, API requests and 5xx, turns resolved and stuck, turn resolution time, Lambda duration, errors and throttles, dead letters, jobs started and failed, job duration, worker errors, DynamoDB consumed capacity, throttles and errors, sweep invocations, RUM sessions, errors and page speed.

**Logs:** one JSON line per action (`src/server/http/`, `src/server/turn/`), every log group of both stages kept 30 days (the game, allow-list, purge, turn and dev-gate Lambdas; a test checks all of them).

**RUM:** one app monitor per stage (named like the stack prefix), an unauthenticated Cognito identity pool, and a guest role that may do `rum:PutRumEvents` on that monitor only. Sessions are sampled at 50 percent, cookies are off, the `http` telemetry (request URLs) is off, and CloudWatch Logs copies are off. The stack outputs `RumAppMonitorId`, `RumIdentityPoolId` and `RumRegion`; the site is built with them as `VITE_RUM_APP_ID`, `VITE_RUM_IDENTITY_POOL_ID`, `VITE_RUM_REGION` (the build must set them; local play without them never loads the library). The client wrapper is `src/main/remote/rum.ts`: an allow-list of event names and data keys, values limited to short enums and numbers, errors and URLs scrubbed of emails, tokens, ids and query strings. **Not confirmed without a deploy:** that the performance telemetry records no URL with a query string (the wrapper sets `recordResourceUrl: false` and page ids are path-only; check a first RUM page-view event in the console after a sign-in return).

**Dev policies:** the boundary lets dev roles put RUM events to `appmonitor/SpanishDiplomacyDev*`; the execution policies (split over `dev-cfn-exec-policy.json` and `dev-cfn-exec-data-policy.json`, each under IAM's 6144 characters) allow alarms and dashboards named `SpanishDiplomacyDev*`, metric filters on `SpanishDiplomacyDev*` log groups, RUM monitors named `SpanishDiplomacyDev*`, and identity pools tagged `stage=dev`. The exec policy may create RUM's service-linked role (`iam:CreateServiceLinkedRole` on `role/aws-service-role/rum.amazonaws.com/*`, only for `rum.amazonaws.com`): the resource schema lists it, and AWS documents RUM creating it only for monitors with X-Ray, which ours has off, so it is granted to spare a refused first deploy. Not confirmed without a deploy: whether `SetIdentityPoolRoles` honours the tag condition. The offline coverage test below checks the rest.

### Proving the stuck-turn alarm on dev (needs a deploy; not yet done)

1. Deploy dev with `ALARM_EMAIL` set, confirm the subscription mail, and check the `SpanishDiplomacyDev-*` alarms show OK (the sweep alarm may show insufficient data for a few minutes).
2. Make a turn fail on purpose without changing code: point the turn Lambda at a table it cannot read. In the console (Lambda, `SpanishDiplomacyDevGameApi-Turn...`, Configuration, Environment variables) set `TABLE_NAME` to `does-not-exist`. Every minute the sweep now throws.
3. Within about 5 minutes `SpanishDiplomacyDev-TurnErrors` goes to ALARM and the owner gets a mail. `SpanishDiplomacyDev-TurnDeadLetters` follows after the retries.
4. To raise `StuckTurns` itself (the log filter): put an item in the table that cannot be saved, or simply invoke the function with a game id that has a deadline row and force contention. The simplest check of the filter alone is a log line: in the console, Logs, the turn function's log group, create a stream and put the event `{"action":"ResolveTurn","outcome":"contention","stage":"dev","gameId":"test","reason":"deadline","durationMs":1,"time":"2026-01-01T00:00:00.000Z"}`; the `StuckTurns` metric (namespace `SpanishDiplomacyDev/Game`) counts it and the alarm fires within 5 minutes.
5. Undo: restore `TABLE_NAME` (redeploy dev: `STAGE=dev mise run infra:deploy`), and purge the dead-letter queue (`aws sqs purge-queue`), then see the alarms return to OK and the recovery is not mailed (alarms send on ALARM only).
6. Also check once: stop the sweep rule (disable `SpanishDiplomacyDev...Sweep` in EventBridge) and `SweepNotRunning` alarms in about 5 to 10 minutes; enable it again.

### Cost of what this adds (about 15 players, both stages)

Rough, at us-east-1 list prices, ignoring the free tier (10 alarms, 3 dashboards, 10 custom metrics, 5 GB of logs free each month): 24 alarms about $2.40 (math alarms slightly more, about $3), two dashboards $0 (3 free), 10 log metrics $3.00, budget $0 (two free), RUM about 40,000 events at half the sessions about $0.40 (one dollar per 100,000), extra log ingestion (a line per action, 43,200 sweep reports a month) under $0.10, Logs Insights queries cents. **About $6.50 a month, under $3.50 with the free tier**; the budget alarms stay the real check on the $50 ceiling.

## Isolating dev from prod

What is enforced, and where:

- **Separate bootstrap.** Dev's stacks use their own CDK bootstrap (qualifier `sddev`: own asset bucket and own `cdk-sddev-*` roles). Prod keeps the default synthesizer, so its templates do not move (snapshot test).
- **Separate deploy roles.** Dev's role may assume only `cdk-sddev-*` roles, prod's only `cdk-hnb659fds-*` roles. Each trusts only its GitHub Environment (see below). Dev's may also read the three dev policies, for the check before each deploy.
- **The dev deploy role can touch only dev stacks.** The committed bootstrap template `bootstrap/sddev-bootstrap-template.yaml` is the stock one with the deploy role's CloudFormation permissions scoped to `SpanishDiplomacyDev*` stacks and its own toolkit stack (the stock template allows every stack). Because the role cannot touch a prod stack, CloudFormation cannot reuse prod's execution role for it.
- **The dev CloudFormation execution role is not an admin.** `bootstrap/dev-cfn-exec-policy.json` and `bootstrap/dev-cfn-exec-data-policy.json` (two managed policies, because one cannot hold it all) limit it to the dev stacks' services and names (IAM roles `SpanishDiplomacyDev*` and `spanish-diplomacy-dev-*`, buckets `spanishdiplomacydev*`, functions, log groups and topics named `SpanishDiplomacyDev*`, the one hosted zone). It can create or change a role only if the role carries the permissions boundary `spanish-diplomacy-dev-boundary` (`bootstrap/dev-boundary-policy.json`: logs, reading the two gate SSM parameters, assuming CDK roles, publishing to buckets and invalidating CloudFront, nothing else), and it can attach only `AWSLambdaBasicExecutionRole`. It is forbidden to alter the dev deploy role or the boundary policy, or to change any role's boundary. The CDK app puts the boundary on every role in the dev stacks (test-checked).
- **The dev deploy role's own stack** (`SpanishDiplomacyDevGithubDeploy`) is deployed by the owner with admin credentials (it uses the CLI's credentials, no bootstrap roles); the pipeline leaves it out (`OMIT_DEPLOY_ROLE_STACK=true`).

## What stays shared between dev and prod

Do not read the above as full isolation. Still shared:

- The AWS account, the Route 53 hosted zone (the dev execution role may change any record in `nicholas-hubbard.com`, including prod's and the personal site's) and the GitHub OIDC provider.
- CloudFront and ACM: these services cannot be limited by resource name before the resources exist, so the dev execution role has `cloudfront:*` and `acm:*` on `*`. A malicious dev template merged to `main` could therefore edit prod's distribution or certificate. What a `main` push cannot do is assume prod's roles, deploy prod's stacks or read prod's secrets.
- The dev deploy role can read (not change) every CloudFormation stack in the account (`AWSCloudFormationReadOnlyAccess` on the bootstrap deploy role).
- The dev deploy role can change its own inline policies through the site stack's publish grant, but only within the permissions boundary.
- The protection of `main` itself: dev deploys whatever lands on `main`, so branch protection on `main` is part of the safety story.
- Prod's own bootstrap is the stock one (its deploy role covers every stack); prod's trust is the `production` environment.

### The execution policies are tested offline (`test/policy-coverage.test.ts`)

The first dev deploys of Milestone 5 found three missing grants one at a time (`apigateway:TagResource` on the API stage, `lambda:TagResource` on the stream mapping, `cloudformation:DescribeStacks` for the monitoring stack's imports). The coverage test now finds that kind of gap before a deploy. It synthesizes the dev stacks as the pipeline deploys them (alarm stacks included, the deploy-role stack left out) and checks every call CloudFormation will make against the two execution policies:

- each resource's handler actions (create, read, update, delete), from the public CloudFormation resource-provider schemas, vendored in `test/resource-permissions.json`. When a dev stack gains a resource type the test says so; refresh the file with `(cd infra && npx tsx scripts/refresh-resource-permissions.ts)` (one public download, no AWS credentials). The schemas list more than these stacks use (VPC, KMS keys, replicas, S3 Tables...): `test/policy-exclusions.ts` drops those one by one, each with its reason, and an exclusion that stops matching fails;
- a resource with tags, its own or the stack's (CloudFormation copies stack tags onto every taggable resource), needs its tagging actions on its own ARN;
- an `Fn::ImportValue` needs `cloudformation:DescribeStacks` on the exporting stack.

Conditions (`aws:RequestTag/stage` and so on) are listed, not evaluated. A test removes the statements the three past fixes added and checks it reports exactly those gaps. It found a fourth before any deploy did: CloudFormation tags the monitoring dashboard, so the policy now allows `cloudwatch:TagResource` on `dashboard/SpanishDiplomacyDev*` (`DevDashboardTagging`, also in that test's list). Each policy stays under IAM's limit of 6,144 characters (whitespace not counted; 5,377 and 5,388 today, and a test keeps each at most 5,400). If a dev deploy reports AccessDenied anyway, widen only the named action, commit it, and apply the policy with `aws iam create-policy-version --set-as-default`.

### The live policies are checked before each deploy

The policies are applied by hand, so a grant can be committed and not yet live. `mise run infra:deploy` therefore first runs `infra:policies` (`scripts/check-managed-policies.ts`): the default version of each dev policy (the boundary and both execution policies, listed in `managedPolicies` in `lib/config.ts`) must equal its file, or the deploy stops, naming the policy and the `create-policy-version` command that applies it. The dev deploy role may `iam:GetPolicy` and `iam:GetPolicyVersion` on those three policies and nothing else in IAM; the dev boundary, which caps every dev role including the deploy role, allows the same two actions on the same three policies (a test checks the boundary covers everything the deploy role is granted). Prod has no hand-applied policies: its check passes without calling AWS.

**Owner, once, before this reaches `main`** (otherwise every dev deploy stops at the check), with admin credentials, from the repository root:
```
aws iam create-policy-version --set-as-default --policy-arn arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-boundary --policy-document file://infra/bootstrap/dev-boundary-policy.json
aws iam create-policy-version --set-as-default --policy-arn arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-cfn-exec --policy-document file://infra/bootstrap/dev-cfn-exec-policy.json
aws iam create-policy-version --set-as-default --policy-arn arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-cfn-exec-data --policy-document file://infra/bootstrap/dev-cfn-exec-data-policy.json
(cd infra && STAGE=dev npx cdk deploy SpanishDiplomacyDevGithubDeploy)
STAGE=dev AWS_PROFILE=<the same admin profile> mise run infra:policies
```
The first three apply the files (the boundary, which also caps the deploy role, gained the read of the three dev policies; the exec policy gained the dashboard tagging grant and RUM's service-linked role; the data policy has not changed since the tag and import grants, so skip it if that version is live; a policy keeps at most five versions, so delete the oldest non-default one first if it has five: `aws iam list-policy-versions --policy-arn <arn>`, then `aws iam delete-policy-version --policy-arn <arn> --version-id <oldest>`). The fourth gives the dev deploy role its read grant. The last should print `3 dev managed policies match their files.`

**Owner, after the job path merges** (before its first dev deploy, or the policy check stops the deploy), with admin credentials, from the repository root. The boundary and the exec policy changed; the data policy did not (see "Dev policies for the job path" above):
```
aws iam create-policy-version --set-as-default --policy-arn arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-boundary --policy-document file://infra/bootstrap/dev-boundary-policy.json
aws iam create-policy-version --set-as-default --policy-arn arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-cfn-exec --policy-document file://infra/bootstrap/dev-cfn-exec-policy.json
STAGE=dev AWS_PROFILE=<the same admin profile> mise run infra:policies
```
If a policy already has five versions, delete its oldest non-default version first (as above). The deploy role and its stack do not change.

### Monitoring reads the game API through imports

The monitoring stack imports nine values from the game API stack (the function, log group, table and queue names, the API id) and the alarm topic from the alerts stack. They stay imports: the names are chosen by CloudFormation, so they are not known at synth, and naming them now would replace the retained table and log groups. The cost of an import is that CloudFormation refuses to change an exported value while it is imported: a change that replaces the game or turn function, a log group, the table, a queue or the API has to remove the monitoring stack first: delete `SpanishDiplomacy[Dev]Monitoring` (`aws cloudformation delete-stack --stack-name <name>`; a deploy without `ALARM_EMAIL` leaves it in place), then deploy, which creates it again. `aws cloudformation list-imports --export-name <export>` shows what imports an export. If the dev monitoring stack is left in `ROLLBACK_COMPLETE` from its first, refused deploy, the CDK deletes it and creates it again on the next deploy.

### The site reads its online addresses from /config.json

The site build carries no stage addresses, so one verified build serves dev and prod. The site stack's distribution answers `/config.json` itself with a CloudFront Function (`SiteConfig`) whose code CloudFormation fills in at deploy time: the API URL, the WebSocket URL and the sign-in client id (imports from the game API stack), and the sign-in host (from the stage's domain prefix; a bare host, the client adds `https://`). The app reads it once at start (`src/main/siteConfig.ts`); a value the build sets (the local server, e2e) wins, and the service worker never caches the file. Without it, the start menu has no Online button. On dev the path is behind the gate like the rest of the site. The cost is the same as Monitoring's: the site stack now imports those three API exports, so a change that replaces the HTTP API, the WebSocket API or the pool client has to deploy the site stack without the function first. RUM's ids are not served yet (they would make the site depend on the monitoring stack).

## Deploy-time parameters (never committed)

Read from environment variables when the app synthesizes. In CI they are secrets of the GitHub Environment that deploys the stage; the environment's deployment rule decides which refs can read them.

| Variable | Where | Meaning |
|---|---|---|
| `DEV_GATE_ALLOWED_EMAILS` | `dev` environment | Comma-separated Google emails allowed on dev. Separate from production's list. |
| `DEV_GATE_GOOGLE_CLIENT_ID` | `dev` environment | The Google OAuth client id (not secret). |
| `DEV_GATE_PUBLIC_KEY` | `dev` environment | PEM public key of the cookie key pair (not secret; `\n` for newlines is accepted). |
| `DEV_GATE_PRIVATE_KEY` | `dev` environment | The private half, so the dye and smoke steps (only those) can sign their own cookie. |
| `API_ALLOWED_EMAILS` | `dev` and `production` environments | Comma-separated Google emails allowed to sign in to the game API of that stage. A different list in each environment. |
| `API_GOOGLE_CLIENT_ID` | `dev` and `production` environments | The Google OAuth client id Cognito uses (not secret). |
| `ALARM_EMAIL` | `dev` and `production` environments | Where alarms are mailed. Without it no `...Alerts` stack is created. The monitoring stack points its alarms at that stack's SNS topic (see Monitoring). |

Two secrets live in SSM Parameter Store, not the template, and are read by the gate Lambda at run time: `/spanish-diplomacy/dev/gate/google-client-secret` and `/spanish-diplomacy/dev/gate/cookie-private-key` (SecureString).

## One-time bootstrap (the owner does this, in this order)

Everything below happens before the first push of this pipeline to `main`. Use admin credentials for the account (us-east-1), with `mise install` done and `npm ci --prefix infra` run. Every command is written to be run exactly as shown, from the repository root unless a step says otherwise.

1. **Google OAuth client.** In Google Cloud Console, APIs and Services, Credentials, create an OAuth client of type Web application. Authorized redirect URI: `https://dev.spanish-diplomacy.nicholas-hubbard.com/_auth/callback`. The scopes used are `openid email`; while the consent screen is in testing, add the allowed people as test users. Keep the client id and secret.
2. **Cookie key pair.** Steps 2 to 5 run in a scratch directory (bash); step 6 onward from the repository root.
   ```
   mkdir -p /tmp/dev-gate && cd /tmp/dev-gate
   openssl genrsa -out dev-gate.pem 2048
   openssl rsa -in dev-gate.pem -pubout -out dev-gate.pub
   ```
3. **SSM parameters:**
   ```
   aws ssm put-parameter --region us-east-1 --type SecureString --name /spanish-diplomacy/dev/gate/google-client-secret --value '<client secret>'
   aws ssm put-parameter --region us-east-1 --type SecureString --name /spanish-diplomacy/dev/gate/cookie-private-key --value file://dev-gate.pem
   ```
4. **GitHub Environments: REQUIRED, and created before the first push.** The deploy roles trust the environments, and the environments' deployment rules are what stop a workflow edited on some branch from deploying. A job that names an environment that does not exist creates it **with no rules**, so a missing or loose rule means any branch could deploy to it (for `production`: any branch could deploy prod). So create both, with their rules, now (repository Settings, Environments, or the commands below):
   - `dev`: deployment branches limited to the branch `main`. Secrets: `DEV_GATE_ALLOWED_EMAILS`, `DEV_GATE_GOOGLE_CLIENT_ID`, `DEV_GATE_PUBLIC_KEY` (contents of `dev-gate.pub`), `DEV_GATE_PRIVATE_KEY` (contents of `dev-gate.pem`), `ALARM_EMAIL`.
   - `production`: deployment tags limited to `v*` (no branch rule), and a required reviewer (you). Secret: `ALARM_EMAIL`. Deploy and verification each wait for approval, so a release asks twice.
   ```
   gh api -X PUT repos/nrhubbar/spanish-diplomacy-v1/environments/dev -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true'
   gh api -X POST repos/nrhubbar/spanish-diplomacy-v1/environments/dev/deployment-branch-policies -f name=main -f type=branch
   gh api -X PUT repos/nrhubbar/spanish-diplomacy-v1/environments/production -F 'deployment_branch_policy[protected_branches]=false' -F 'deployment_branch_policy[custom_branch_policies]=true' -F "reviewers[][type]=User" -F "reviewers[][id]=$(gh api user --jq .id)"
   gh api -X POST repos/nrhubbar/spanish-diplomacy-v1/environments/production/deployment-branch-policies -f name='v*' -f type=tag
   for name in DEV_GATE_ALLOWED_EMAILS DEV_GATE_GOOGLE_CLIENT_ID ALARM_EMAIL; do read -r -p "$name: " value; gh secret set "$name" --repo nrhubbar/spanish-diplomacy-v1 --env dev --body "$value"; done
   gh secret set DEV_GATE_PUBLIC_KEY --repo nrhubbar/spanish-diplomacy-v1 --env dev < dev-gate.pub
   gh secret set DEV_GATE_PRIVATE_KEY --repo nrhubbar/spanish-diplomacy-v1 --env dev < dev-gate.pem
   read -r -p "ALARM_EMAIL for production: " value; gh secret set ALARM_EMAIL --repo nrhubbar/spanish-diplomacy-v1 --env production --body "$value"
   ```
   Check the rules (do not skip this):
   ```
   gh api repos/nrhubbar/spanish-diplomacy-v1/environments/dev --jq '{rules: .deployment_branch_policy}'
   gh api repos/nrhubbar/spanish-diplomacy-v1/environments/dev/deployment-branch-policies --jq '.branch_policies[] | [.name, .type]'
   gh api repos/nrhubbar/spanish-diplomacy-v1/environments/production --jq '{rules: .deployment_branch_policy, reviewers: [.protection_rules[] | select(.type == "required_reviewers")]}'
   gh api repos/nrhubbar/spanish-diplomacy-v1/environments/production/deployment-branch-policies --jq '.branch_policies[] | [.name, .type]'
   ```
   Expect: `custom_branch_policies: true, protected_branches: false` for both; `["main","branch"]` for dev; `["v*","tag"]` for production, and a non-empty `reviewers` list for production. Anything else: fix it before going on.
5. Now the key files are no longer needed: `rm dev-gate.pem dev-gate.pub`, then `cd` back to the repository root.
6. **Dev CDK bootstrap** (own qualifier, committed template, scoped policies; `aws` and `npx` must be run from the repository root, with `npm ci --prefix infra` done):
   ```
   aws iam create-policy --policy-name spanish-diplomacy-dev-boundary --policy-document file://infra/bootstrap/dev-boundary-policy.json
   aws iam create-policy --policy-name spanish-diplomacy-dev-cfn-exec --policy-document file://infra/bootstrap/dev-cfn-exec-policy.json
   aws iam create-policy --policy-name spanish-diplomacy-dev-cfn-exec-data --policy-document file://infra/bootstrap/dev-cfn-exec-data-policy.json
   (cd infra && npx cdk bootstrap aws://756988898359/us-east-1 --qualifier sddev --toolkit-stack-name CDKToolkit-sddev \
     --template bootstrap/sddev-bootstrap-template.yaml --bootstrap-kms-key-id AWS_MANAGED_KEY \
     --cloudformation-execution-policies arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-cfn-exec,arn:aws:iam::756988898359:policy/spanish-diplomacy-dev-cfn-exec-data)
   ```
7. **Create the two deploy roles** with admin credentials (the pipeline cannot, since its roles do not exist yet and the dev role may not change its own stack). No gate parameters are needed for these two stacks:
   ```
   (cd infra && STAGE=dev npx cdk deploy SpanishDiplomacyDevGithubDeploy)
   (cd infra && STAGE=prod npx cdk deploy SpanishDiplomacyGithubDeploy)
   ```
   The second moves prod's deploy role to trust the `production` environment. From then on the old pipeline (which deploys prod from `main`) can no longer deploy, so do step 8 right after.
8. **Safe order:** steps 1 to 7 are all done and the environment check in step 4 showed the expected rules, **then** push to `main`. The new pipeline deploys dev, publishes, and dye- and smoke-tests it. Then: confirm the `ALARM_EMAIL` subscription from the AWS mail, visit the dev site signed out (the sign-in page is expected), and sign in with an allowed Google account.

## Releasing to production

A release tag `v*` cut from `main` deploys production. The workflow re-runs the checks on the tagged commit, waits for your approval in the `production` environment, refuses a tag whose commit is not on `main`, refuses to deploy while any of `API_ALLOWED_EMAILS`, `API_GOOGLE_CLIENT_ID` and `ALARM_EMAIL` is empty, deploys the prod stacks, publishes, and then (after a second approval) runs the dye test, the smoke test (plays a turn in Chromium) and a check that the API refuses a call without a token. The API suite does not run against production: it signs in with password test users, which only the dev pool may ever have, and the games it starts cannot be deleted (`integration/README.md`).

### Checklist for the first `v*` tag (the game API, alarms and push reach production)

Do these in order; all but step 1 can be done any time before the tag. Commands run from the repository root with admin credentials.

1. **Check prod's CloudFormation role** (read-only). Prod uses the stock CDK bootstrap, so there is no prod execution policy in `bootstrap/`:
   ```
   aws iam list-attached-role-policies --role-name cdk-hnb659fds-cfn-exec-role-756988898359-us-east-1
   ```
   Expect `AdministratorAccess` (the stock default): then dev's missing-grant failures cannot happen in prod. Anything narrower: stop, and compare it with what the coverage test checks for dev.
2. **Google OAuth client for production's Cognito** (Google Cloud Console, Credentials, Web application; or add the address to the dev client). Authorized redirect URI: `https://spanish-diplomacy-prod.auth.us-east-1.amazoncognito.com/oauth2/idpresponse`. The prefix `spanish-diplomacy-prod` is `authDomainPrefix` in `lib/config.ts`; it must be free across AWS in us-east-1. If the first deploy says it is taken, change it there and in Google. While the consent screen is in testing, add the players as test users.
3. **Secrets Manager, before the deploy** (CloudFormation reads the first while it creates the identity provider; the turn and game Lambdas read the second at cold start):
   ```
   aws secretsmanager create-secret --region us-east-1 --name spanish-diplomacy/prod/cognito-google-client-secret --secret-string '<client secret>'
   node -e 'const c=require("crypto").createECDH("prime256v1");c.generateKeys();console.log(c.getPrivateKey("base64url"));console.log(c.getPublicKey("base64url"))'
   aws secretsmanager create-secret --region us-east-1 --name spanish-diplomacy/prod/vapid-private-key --secret-string '<first line: private key>'
   ```
   A new key pair for production: never dev's.
4. **The `production` GitHub Environment:** secrets `API_ALLOWED_EMAILS` (comma-separated Google emails, production's own list), `API_GOOGLE_CLIENT_ID` (step 2's client id) and `ALARM_EMAIL`; variable `VAPID_PUBLIC_KEY` (step 3's second line):
   ```
   gh secret set API_ALLOWED_EMAILS --repo nrhubbar/spanish-diplomacy-v1 --env production
   gh secret set API_GOOGLE_CLIENT_ID --repo nrhubbar/spanish-diplomacy-v1 --env production
   gh secret set ALARM_EMAIL --repo nrhubbar/spanish-diplomacy-v1 --env production
   gh variable set VAPID_PUBLIC_KEY --repo nrhubbar/spanish-diplomacy-v1 --env production --body '<public key>'
   gh secret list --repo nrhubbar/spanish-diplomacy-v1 --env production
   gh variable list --repo nrhubbar/spanish-diplomacy-v1 --env production
   ```
   The lists should show the three secrets and the variable. Also re-run the `production` rule checks of the one-time bootstrap, step 4 (`v*` tags only, a required reviewer).
5. **Dev is green on the commit you will tag**, and the owner's playtest on dev is done.
6. **Tag and push:**
   ```
   git tag -a v1.0.0 -m "Release 1.0.0"
   git push origin v1.0.0
   ```
   Approve the deploy, then the verification. Use a new version for each release; to redeploy the same code, tag the next patch version.
7. **After the deploy:** confirm the subscription mail AWS sends to `ALARM_EMAIL` (no alarm reaches you until you do); sign in on the site with an allowed Google account and play a turn online; open the `SpanishDiplomacy-Overview` dashboard; check that `SpanishDiplomacyBudgets` exists (prod's app creates the account's one budget).

## Publishing rules

`publish-site.sh` uploads in this order: hashed assets (immutable, one year), HTML (no-cache), then `/sw.js` (no-cache, `application/javascript`) and `/manifest.webmanifest` (no-cache, `application/manifest+json`) last, so a visitor mid-deploy never gets a new service worker with old HTML. `icons/*` have unhashed names and get one hour. All of `/`, `/index.html`, `/assets/`, `/sw.js`, `/manifest.webmanifest` and `/icons/*` are invalidated. The dye test also fetches `/sw.js` and requires `sd-<first 12 characters of the commit>` in it and `cache-control: no-cache`. The workflow's `verify` job fails when the build has no installable manifest or service worker (`scripts/check-installable.mjs`).

## What was verified without AWS

`npm test` (in `infra/`) synthesizes both stages and checks: the prod site snapshot, the logical ids of the deployed dev stacks, the execution policies against every call CloudFormation makes for the dev stacks (see above), the policy check before a deploy (with a fake `aws`), stack names, the trust policies (environments only), the CDK roles each deploy role may assume, the dev bootstrap qualifier, the committed bootstrap template's CloudFormation scoping, the execution policy's boundary conditions and deny lists, the boundary on every dev role, the dev domain, the trusted key group with `/_auth/*` the only public path, the allow-list and SSM permissions reaching the Lambda, the gate Lambda (cookies verifiable with the public key, host-only cookies, refusals set no cookie), the publish script's upload order and headers (with a stubbed `aws`), and the installability check. It has not been deployed: the first real deploy is the proof that Google, SSM and CloudFront signed cookies work together.
