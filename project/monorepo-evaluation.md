# Monorepo tooling evaluation (X2): moon and proto

Status: evaluation only, no code changes. Date: December 2026.

## Recommendation in one paragraph

**Don't adopt moon or proto now. Adopt the cheap part of the idea instead:** keep mise for tools, keep the ESLint fences, and add npm workspaces only if the owner later wants real package boundaries. If the owner wants a task runner with caching and affected-only runs, moon is the best fit of the four options, but the gain for this repo is small today. Revisit when CI time or the number of deployables grows. The reasoning follows.

## What exists today

| Concern | Today |
|---|---|
| Packages | Two `package.json` files: the root (game, client, server code, tests, sim) and `infra/` (CDK, its own lockfile, bundles Lambdas with esbuild from `src/server/lambda/`). No workspaces. |
| Layers | One source tree: `src/main/{engine,ai,scenarios,state,presentation,screens,components,...}`, `src/server`, `src/scenarios`, `src/sim`, `src/test`. |
| Layer rules | ESLint `no-restricted-imports` fences in `eslint.config.js`: each layer may not import a layer above it; the engine, AI, state and game layers may not touch React, Redux or Three; the server may not import UI or React; the app may not import the server or the AWS SDK; the server's ports ban `Date`, `Math.random`, `process.env`, `console` and `fetch`. |
| Type fences | Three tsconfigs. `tsconfig.json` is everything. `tsconfig.core.json` is engine, AI, game and scenario loader with no DOM and no Node types. `tsconfig.server.json` is `src/server` with Node types and no DOM. |
| Tools | `mise.toml` pins Node 24.17.0, Java (Temurin 21), Git LFS and the AWS CLI, and holds tasks (`setup`, `deploy`, `dye`, `smoke`, `infra:*`). CI uses `jdx/mise-action`. |
| Tasks | About 35 npm scripts. `npm run verify` is one sequential chain: lint, format, typecheck, wording, infra tests, unit tests with coverage, API tests, build, budgets, Playwright. CI runs it inside a Linux container (`verify:linux`) and then a second API run against DynamoDB Local. |
| CI | One `verify` job, one `infra` job, then dev and prod deploy and smoke jobs. LFS objects and Playwright browsers are cached by hand. |

The Rev 2 audit counted the layer fences as a strength. They already catch the real mistakes (a UI import in the engine, a clock in the server). Any new tool has to beat that, not replace nothing.

## The tools, as of late 2026

**moon** (moonrepo, Rust). Version 2.0 shipped in spring 2026 with a plugin-based toolchain and a restructured CLI ([InfoQ](https://www.infoq.com/news/2026/05/moonrepo-2-release/)); 2.2 added a daemon for speed, and 2.6.x is current in the releases I could see ([moon 2.6.0](https://newreleases.io/project/github/moonrepo/moon/release/v2.6.0)). Its docs list a project graph, smart hashing of task inputs, remote caching, incremental builds, code ownership, Git hook management and an integrated toolchain ([docs](https://moonrepo.dev/docs)). Constraints are two settings in the workspace config: `enforceLayerRelationships` (a project may depend only on lower layers of its stack) and `tagRelationships` (a tag lists the tags its dependencies must carry), checked when the project graph is built ([workspace config](https://moonrepo.dev/docs/config/workspace)). Remote caching speaks gRPC or HTTP, with a read-only-locally option so only CI uploads. Git is the version control client for finding touched files and affected projects. I did not verify the exact `moon ci` flags; the docs I could fetch did not cover them.

**proto** (moonrepo's version manager). A pluggable version manager that downloads checksum-verified tools into `~/.proto`, with shims; it supports Node and its package managers, Bun, Deno, Go, Python, Ruby, Rust and moon itself, plus asdf plugins ([proto docs](https://moonrepo.dev/docs/proto)). It is the engine behind moon's toolchain.

**Turborepo** (Vercel). Task runner over npm/pnpm/yarn workspaces, with hashed caching and optional remote cache. Its `boundaries` feature checks imports outside a package and undeclared dependencies; tag rules exist but the docs still call them experimental ([boundaries reference](https://turborepo.dev/docs/reference/boundaries)). Version 2.8 landed in early 2026.

**Nx**. The heaviest option: graph, caching, affected, plugins and generators. Its `@nx/enforce-module-boundaries` rule is an ESLint rule driven by project tags ([docs](https://nx.dev/docs/features/enforce-module-boundaries)). Nx 22 came out in October 2025 ([release post](https://nx.dev/blog/nx-22-release)).

**npm workspaces alone** have no task graph or cache. They do give real package names and a dependency declaration per package, which is what makes the other tools work.

## Comparison for this repo

| | npm workspaces | Turborepo | Nx | moon (+ proto) |
|---|---|---|---|---|
| Needs workspaces | yes (is one) | yes | no | no (own project list) |
| Task cache by inputs and outputs | no | yes | yes | yes |
| Affected-only CI | no | yes (by git diff and graph) | yes | yes (`moon ci`) |
| Dependency constraints | package.json only | experimental tags | ESLint rule with tags | layers and tags, in graph build |
| Runs non-JS tasks (Java, shell, CDK) | as scripts | as scripts | plugins | any command, per-project toolchain |
| Version manager | none | none | none | proto |
| New config surface | small | small | large | medium |
| Weakness here | no speed gain | JS-centric | big for a small repo | younger ecosystem, v2 just shipped |

## Proposed project split

If this repo is ever split, the projects follow the existing fences. They are a plan, not a command to start.

| Project | Contents | May depend on | Notes |
|---|---|---|---|
| `scenarios` | `src/scenarios`, the schema and loader in `src/main/scenarios` | none | Data and Zod schemas. Produces the JSON Schemas (`spec:build`). |
| `engine` | `src/main/engine`, `game` | `scenarios` | Pure, deterministic. Core tsconfig. |
| `ai` | `src/main/ai` | `engine`, `scenarios` | Core tsconfig. |
| `server` | `src/server` | `engine`, `ai`, `scenarios` | Node types. Lambda entries. |
| `client` | state, presentation, screens, components, map, audio, i18n, pwa, remote | `engine`, `ai`, `scenarios` | DOM, React, Redux, Three. Vite app. |
| `sim` | `src/sim`, `vite.sim.config.ts` | `engine`, `ai`, `scenarios` | Headless harness. |
| `infra` | `infra/` | `server` (bundles its entries) | CDK, own lockfile. |
| `tooling` | `scripts/`, `integration/`, `e2e/` | many | Build scripts, API tests, Playwright. e2e depends on `client` and `server`. |

The client uses the engine heavily (it runs local games in the browser), so `client` to `engine` and `ai` is a real, intended edge. The split would be by folder first (moon projects can point at subfolders of one package), with real packages only if wanted later.

## What a tool would enforce that the fences do not

| Gain | Detail |
|---|---|
| Declared edges | The dependency between projects becomes data (`dependsOn` or `package.json`), checked in one place. ESLint only sees imports it was told to look for; a new folder with no rule is unfenced. |
| Fences by default | `tagRelationships` is deny-by-default for a project's neighbours. ESLint fences are deny-by-list: each new forbidden import needs a new pattern. |
| Cannot reach in | With real packages and an `exports` map, one project cannot import another's internal files. Today any file can import any path in the tree if the layer order allows it. |
| Per-project config | A project could carry its own tsconfig, Vitest config and coverage gate, which the three tsconfigs approximate. |
| Affected tasks | Change a screen and skip the engine's tests. |

**What they would not enforce:** the rules that are not about project edges. The server's bans on `Date`, `Math.random`, `process.env`, `console` and `fetch`; the catalog-only text rule in `.tsx`; the presentation returning strings through `t()`; the rule that only components read hooks. Those stay in ESLint (about two thirds of `eslint.config.js`). The folder-level layers inside the client (screens over components over presentation over state) are finer than any sensible project split and also stay in ESLint. So the tool would sit beside the fences, not replace them.

## Effect on CI time (expected effects, no targets)

- **Today:** one long sequential chain inside a container. A change to any file runs everything.
- **With caching and affected-only:** a docs-only or scenario-data-only change would skip unrelated unit tests and the build when inputs are unchanged. Expect little change for a change to the engine, because nearly everything depends on it, and Playwright and the API tests depend on almost everything.
- **Parallelism:** moon and Turborepo would run independent tasks (lint, typecheck of three configs, infra tests) at once on a multi-core runner. Today they run in series.
- **Costs that stay:** the Docker container for the Linux render, LFS pull, DynamoDB Local, `npm ci`, and Playwright browser install. A remote cache needs a service or a self-hosted bucket; the local cache on a fresh CI runner is empty unless it is restored from the Actions cache.
- **Risk to the effect:** the cache is only as good as the declared inputs. A missed input (a scenario JSON, an LFS image, a `.env` value) gives a stale pass, which is worse than a slow pass.

## Migration cost

| Area | Cost |
|---|---|
| Import paths | Folder-only moon split: none. Real packages: every cross-layer relative import (`../../engine/...`) becomes a package import, across several hundred files, plus path aliases in tsconfig, Vite and Vitest. High. |
| Vite and Vitest | Folder-only: one config per project instead of one root config, and the coverage gate (branches 93%, others 92%) is computed across the whole tree today. Per-project gates would change what the number means; merged coverage would need extra tooling. Medium. |
| CDK bundling | `infra/lib/game-lambda.ts` bundles `src/server/lambda/*` by path with esbuild. It works unchanged for a folder-only split; with packages it must resolve workspace packages. `infra` keeps a separate lockfile deliberately, so it fits moon (own project) better than a single workspace. Low to medium. |
| Playwright | The e2e suite starts the dev server and the local server and compares Linux-only baselines inside Docker. It would be one `e2e` task that depends on `client` and `server` builds. Caching it is risky (screenshots, timing). Run it uncached. Low. |
| Git LFS | Images and the map geojson are LFS. Hashing inputs needs the real bytes, not pointers, so LFS must be pulled before any cached task runs, and asset folders must be declared as inputs. Low, but a likely source of stale cache bugs. |
| Toolchain | Switching Node to proto while mise still pins Java, LFS and the AWS CLI makes two version managers. See below. |
| CI | Replace the single `verify` chain with `moon ci`, rework the hand-made caches, and keep the Linux container wrapper. Medium. |
| People and agents | The project's skills, hooks and docs all say `npm run verify`. Every skill and agent brief would change. Medium. |

## Risks

- moon 2.0 is new this year (plugin toolchain, restructured CLI, WASM API breaks in 2.5), so config churn is likely over the next releases.
- A single owner and a small team: another config language and a second place to look for "what runs in CI".
- Stale-cache passes (see above) against a project rule of high coverage and trusted tests.
- The coverage gate and the "verify" contract the revision process relies on would be rewritten.
- The `build` script copies a file after `vite build`; every such shell detail must be mapped into task commands without losing it.
- Per project rules, no time or size targets are being proposed here; any speed claim must wait for the owner.

## Proto versus mise

| | mise (today) | proto |
|---|---|---|
| Pins Node | yes, `mise.toml` | yes, `.prototools` |
| Pins Java (Temurin), Git LFS, AWS CLI | yes | no first-class plugins for these in the supported list I found; asdf plugins could cover them |
| Named tasks | yes (`mise run deploy`, with dependencies) | no (tasks are moon's) |
| CI action | `jdx/mise-action` | moon/proto setup action |
| Used by moon | not natively, but moon can run with any Node on the path | native |

The overlap is only Node. The things this repo needs from mise (Java for DynamoDB Local, Git LFS, the AWS CLI, deploy tasks) are not proto's strength. Switching would gain nothing and would add a second manager or lose Java. If moon were adopted, keep mise and tell moon not to manage the toolchain (or pin the same Node in both, with a check that they agree).

## Verdict by option

- **moon plus proto:** don't adopt both. If anything, moon alone, with mise kept.
- **Turborepo or Nx:** not a better fit. Turborepo needs workspaces and is JS-centric; Nx is heavy for one game with one deployable.
- **npm workspaces:** the only step with a clear benefit that stands alone (enforced package boundaries and `exports`), but it is the costly import-path migration and the benefit is already mostly provided by the fences.

## Recommendation: don't adopt now

Reasons: the fences and three tsconfigs already enforce the boundaries that matter; the project has one deployable and one fast-moving shared core, so affected-only runs would rarely skip much; caching adds a stale-pass risk against the project's trust in its tests; the toolchain is already served by mise; and moon 2 is young.

**Revisit when** any of these is true: CI wall time becomes a real pain for the owner (the owner sets the bar, not this document); a second deployable or a second scenario era needs its own build; the engine is wanted as a published package; or a boundary mistake gets past the fences.

## Step plan if the owner decides to adopt moon anyway (smallest useful version)

1. Add moon beside mise and npm, not instead of them. Pin the moon version in `mise.toml`. No import path changes.
2. Declare eight projects by folder (the table above) with `layer` and `tags`. Turn on `enforceLayerRelationships` and `tagRelationships`; run `moon project-graph` to see any edge nobody intended. Fix or allow each one.
3. Move `lint`, `typecheck` (three configs), `test:unit`, `infra:test` and `build` into moon tasks with explicit `inputs` (source, tsconfigs, scenario JSON, LFS asset folders) and `outputs`. Leave Playwright, API tests and deploys as uncached tasks.
4. Keep `npm run verify` as the contract: it calls moon underneath, so skills, hooks and docs do not change.
5. In CI, run the moon tasks with the local cache restored through the Actions cache, and compare a few runs against today's for correctness (a cached pass must match a fresh pass). Only then consider a remote cache.
6. Decide on `moon ci` affected-only for pull requests; keep full runs on `main` and tags, since deploys are shipped from there.
7. After a few weeks, decide on real workspace packages (the costly step) only if folder-level projects prove too loose.
