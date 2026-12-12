// The local server for the online game, and the remote-dev UI launcher.
//   npm run dev:server   the real application (src/server/app) on the local platform: HTTP and the
//                        WebSocket on http://127.0.0.1:8787, the deadline sweep, web push recorded
//   npm run dev:remote   the Vite dev server pointed at the deployed dev stage
// See readme.md, "Running locally". This file only hosts: it turns an HTTP request or a WebSocket
// frame into one call of `createApp(local())` and the answer back. The fake sign-in lives in
// src/server/platform/local, which no Lambda bundle reaches.
//
// src/ is loaded through Vite's SSR loader (vite is already a dev dependency), because the server
// code uses extensionless imports and a JSON import that plain Node cannot resolve.
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CreateTableCommand, UpdateTimeToLiveCommand } from "@aws-sdk/client-dynamodb";
import { createServer as createViteServer } from "vite";
import { WebSocketServer } from "ws";
import type { App } from "../src/server/app/index.ts";
import type { GameStore, PushStore } from "../src/server/app/ports.ts";

export interface DevServerOptions {
  /** The time, for tests and demos that move it by hand. Defaults to `Date.now`. */
  readonly clock?: () => number;
  /** Defaults to process.env. `NODE_ENV=production` refuses to start. */
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** One line per action (JSON) and per turn. Defaults to console.log. */
  readonly log?: (line: string) => void;
  /** Port 0 picks a free one. Defaults to DEV_SERVER_PORT, else 8787. */
  readonly port?: number;
  /**
   * Makes the server's clock run this many times faster than real time (DEV_CLOCK_SCALE), so a
   * 10-minute turn timer expires in seconds: the headless API suite (`integration/`) uses it. Defaults
   * to 1. Ignored when `clock` is given.
   */
  readonly clockScale?: number;
  /** How often the deadline sweep runs. Defaults to DEV_SWEEP_MS, else 5 s. */
  readonly sweepMs?: number;
  /**
   * TEST ONLY: replaces the timer that runs the sweep. It is given the pass to run (which resolves when the
   * pass is done, at once if it was skipped) and the interval, and returns how to stop; a test keeps the pass
   * and runs it itself, so the sweep does not depend on real time.
   */
  readonly sweepScheduler?: (pass: () => Promise<void>, ms: number) => () => void;
  /**
   * TEST ONLY, off by default (DEV_TEST_SEAMS=on): lets the headless suite order what it races and see
   * the sweep. A request with `x-dev-after: <tag>` is held until the one sent with `x-dev-tag: <tag>` has
   * been answered (ten seconds at most), so two calls sent together land in the order a test chose.
   * `GET /dev/sweeps` says how many sweep passes have finished, and `POST /dev/sweeps` with
   * `{"paused":true|false}` holds the sweep or lets it run again.
   */
  readonly testSeams?: boolean;
  /**
   * TEST ONLY, off by default (DEV_INLINE_RESOLVE=down): the resolve job an End Turn asks for never runs, and
   * its item goes, as when its run gave up doing nothing; the job the sweep asks for still runs. The suite uses it to hold a turn
   * that every seat has ended unresolved.
   */
  readonly inlineResolveDown?: boolean;
}

export interface DevServer {
  readonly close: () => Promise<void>;
  /** The platform's recorded web pushes (nothing leaves the machine). */
  readonly pushes: () => readonly { readonly url: string }[];
  /** `ws://127.0.0.1:<port>`: the socket, on the same port as the API. */
  readonly socketUrl: string;
  readonly url: string;
}

const root = fileURLToPath(new URL("..", import.meta.url));
const origins = new Set(["http://127.0.0.1:5173", "http://localhost:5173"]);
const remoteKeys = ["VITE_API_URL", "VITE_SOCKET_URL", "VITE_AUTH_DOMAIN", "VITE_AUTH_CLIENT_ID"] as const;

function portFrom(env: Readonly<Record<string, string | undefined>>): number {
  const raw = env["DEV_SERVER_PORT"];
  if (raw === undefined || raw === "") return 8787;
  const port = Number(raw);
  if (!/^\d{1,5}$/u.test(raw) || port > 65535) throw new Error(`DEV_SERVER_PORT must be a port number, not "${raw}".`);
  return port;
}

function positive(env: Readonly<Record<string, string | undefined>>, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a positive number, not "${raw}".`);
  return value;
}

/** Starts the local server. Throws when NODE_ENV is production, or when DynamoDB Local is asked for and cannot start. */
export async function startDevServer(options: DevServerOptions = {}): Promise<DevServer> {
  const env = options.env ?? process.env;
  if (env["NODE_ENV"] === "production") throw new Error("npm run dev:server refuses to run with NODE_ENV=production.");
  const storeKind = env["DEV_STORE"] ?? "memory";
  if (storeKind !== "memory" && storeKind !== "dynamo")
    throw new Error(`DEV_STORE must be "memory" or "dynamo", not "${storeKind}".`);
  const port = options.port ?? portFrom(env);
  const log =
    options.log ??
    ((line: string) => {
      console.log(line);
    });
  const scale = options.clockScale ?? positive(env, "DEV_CLOCK_SCALE", 1);
  const sweepMs = options.sweepMs ?? positive(env, "DEV_SWEEP_MS", 5000);
  const began = Date.now();
  const clock =
    options.clock ?? (scale === 1 ? Date.now : (): number => Math.floor(began + (Date.now() - began) * scale));

  const vite = await createViteServer({
    appType: "custom",
    configFile: false,
    logLevel: "silent",
    root,
    server: { hmr: false, middlewareMode: true, watch: null }
  });
  let emulator: { readonly endpoint: string; stop: () => void } | undefined;
  let stopSweep: (() => void) | undefined;
  let server: ReturnType<typeof createServer> | undefined;
  let sockets: WebSocketServer | undefined;
  try {
    const load = <T>(file: string): Promise<T> => vite.ssrLoadModule(resolve(root, file)) as Promise<T>;
    const core = await load<typeof import("../src/server/app/index.ts")>("src/server/app/index.ts");
    const platform = await load<typeof import("../src/server/platform/local/index.ts")>(
      "src/server/platform/local/index.ts"
    );

    let store: GameStore | undefined;
    let push: PushStore | undefined;
    if (storeKind === "dynamo") {
      // DynamoDB Local behind the same store port the cloud uses. The table's code is the cloud platform's; only its client is local.
      const dynamoStore = await load<typeof import("../src/server/platform/cloud/dynamoStore.ts")>(
        "src/server/platform/cloud/dynamoStore.ts"
      );
      const dynamoPush = await load<typeof import("../src/server/platform/cloud/dynamoPushStore.ts")>(
        "src/server/platform/cloud/dynamoPushStore.ts"
      );
      const table = await load<typeof import("../src/server/store/table.ts")>("src/server/store/table.ts");
      const local = await load<typeof import("../src/test/server/dynamoLocal.ts")>("src/test/server/dynamoLocal.ts");
      emulator = await local.startDynamoLocal();
      if (emulator === undefined)
        throw new Error(
          "DynamoDB Local did not start. It needs Java and the jar (see readme.md, Running locally), or use the default DEV_STORE."
        );
      const client = local.localClient(emulator.endpoint);
      const tableName = `dev-${randomBytes(4).toString("hex")}`;
      await client.send(new CreateTableCommand(table.createTableInput(tableName)));
      await client.send(
        new UpdateTimeToLiveCommand({
          TableName: tableName,
          TimeToLiveSpecification: { AttributeName: table.gameTable.ttlAttribute, Enabled: true }
        })
      );
      store = dynamoStore.createDynamoStore({ client, tableName });
      push = dynamoPush.createDynamoPushStore({ client, tableName });
    }

    const local = platform.local({
      clock,
      env,
      log: (line) => {
        log(JSON.stringify(line));
      },
      ...(push === undefined ? {} : { push }),
      ...(store === undefined ? {} : { store })
    });
    // The test seams (off by default): see `testSeams` and `inlineResolveDown`.
    const seams = options.testSeams ?? env["DEV_TEST_SEAMS"] === "on";
    const inlineDown = options.inlineResolveDown ?? env["DEV_INLINE_RESOLVE"] === "down";
    const inStopSeat = new AsyncLocalStorage<true>();
    // Down: the resolve job an End Turn asks for is never run (as if the table's stream were down); the sweep's own request still runs.
    const platformForApp = inlineDown
      ? {
          ...local,
          jobs: {
            started: (...args: Parameters<typeof local.jobs.started>) => {
              if (inStopSeat.getStore() !== true) local.jobs.started(...args);
              else void local.store.deleteJob(args[0]);
            }
          }
        }
      : local;
    const real: App = core.createApp(platformForApp);
    const app: App = inlineDown
      ? {
          ...real,
          http: (call) => (call.action === "StopSeat" ? inStopSeat.run(true, () => real.http(call)) : real.http(call))
        }
      : real;
    const stage = local.settings.stage;

    // The deadline sweep, as the turn Lambda runs it, every 5 s. A pass never overlaps the next.
    let sweeping = false;
    const sweeps = { finished: 0, paused: false };
    const pass = (): Promise<void> => {
      if (sweeping || sweeps.paused) return Promise.resolve();
      sweeping = true;
      return app
        .sweep()
        .catch((error: unknown) => {
          log(
            JSON.stringify({
              error: error instanceof Error ? error.name : "Error",
              event: "sweep-failed",
              message: error instanceof Error ? error.message : String(error),
              stage
            })
          );
        })
        .then(() => undefined)
        .finally(() => {
          sweeping = false;
          sweeps.finished += 1;
        });
    };
    stopSweep =
      options.sweepScheduler?.(pass, sweepMs) ??
      ((): (() => void) => {
        const timer = setInterval(() => void pass(), sweepMs);
        return () => {
          clearInterval(timer);
        };
      })();
    const order = requestOrder();

    const cors = (origin: string | undefined): Record<string, string> =>
      origin !== undefined && origins.has(origin)
        ? {
            "access-control-allow-headers": "authorization, content-type",
            "access-control-allow-methods": "POST, OPTIONS",
            "access-control-allow-origin": origin,
            "access-control-max-age": "600",
            vary: "Origin"
          }
        : {};

    server = createServer((request: IncomingMessage, response: ServerResponse) => {
      const headers = cors(request.headers.origin);
      const answer = async (): Promise<void> => {
        if (seams && new URL(request.url ?? "/", "http://127.0.0.1").pathname === "/dev/sweeps") {
          await serveSweeps(request, response, sweeps);
          return;
        }
        if (seams) await order.waitFor(request.headers["x-dev-after"]);
        try {
          // Only CreateGame takes a seed; on any other action the header is ignored.
          const creating = new URL(request.url ?? "/", "http://127.0.0.1").pathname === "/CreateGame";
          const seed = creating ? request.headers["x-dev-seed"] : undefined;
          // TEST ONLY: a seed makes the game this request creates roll repeatable dice (see platform/local/seed).
          if (seed !== undefined && (typeof seed !== "string" || !platform.seedPattern.test(seed))) {
            response.writeHead(400, { ...headers, "content-type": "application/json" });
            response.end(JSON.stringify({ code: "malformed" }));
            return;
          }
          const send = (): Promise<void> =>
            serve(request, response, headers, { app, maxBody: core.maxBodyBytes, tokens: local.tokens });
          await (seed === undefined ? send() : local.seeded(seed, send));
        } finally {
          // A request that fails is still answered: the one held behind it goes on now, not at the hold's limit.
          // The jobs it asked for (a turn to resolve) finish first, as if the worker were quick: the order a test chose holds for them too.
          if (seams) {
            await local.idle();
            order.answered(request.headers["x-dev-tag"]);
          }
        }
      };
      answer().catch(() => {
        if (!response.headersSent) {
          response.writeHead(500, { ...headers, "content-type": "application/json" });
          response.end(JSON.stringify({ code: "internal" }));
        }
      });
    });
    // Node closes an idle connection after 5 s by default. A client that reuses it at that very moment
    // (likely when a busy machine delays the server's event loop) gets "read ECONNRESET". Keep idle
    // connections longer than any pause between a client's calls, as a load balancer does.
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;
    // The socket: the real protocol, through app.socket.*. Every connection is also registered with the in-process hub, which is how the app's pushes reach it.
    // 1024 characters is the protocol's message limit; 128 KB is generous, and a bigger frame closes the connection.
    sockets = new WebSocketServer({ maxPayload: 128 * 1024, noServer: true });
    const wss = sockets;
    server.on("upgrade", (request: IncomingMessage, socket, head) => {
      // A socket that errors (a reset, a malformed frame) is dropped, never an unhandled event; this covers the wait for authorize too.
      socket.on("error", () => {
        socket.destroy();
      });
      // A browser page sends its origin: only the local UI's (the HTTP side's list) may open a socket. Other clients send none.
      const origin = request.headers.origin;
      if (origin !== undefined && !origins.has(origin)) {
        socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        return;
      }
      const token = new URL(request.url ?? "/", "http://127.0.0.1").searchParams.get("token") ?? undefined;
      app.socket.authorize(token).then(
        (sub) => {
          if (sub === undefined) {
            socket.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
            return;
          }
          wss.handleUpgrade(request, socket, head, (ws) => {
            ws.on("error", () => {
              ws.terminate();
            });
            const connectionId = randomUUID();
            local.hub.open(connectionId, (data) => {
              ws.send(data);
            });
            app.socket.connect();
            ws.on("message", (data) => {
              app.socket.message({ connectionId, data: data.toString(), sub }).catch(() => undefined);
            });
            ws.on("close", () => {
              local.hub.close(connectionId);
              app.socket.disconnect(connectionId).catch(() => undefined);
            });
          });
        },
        () => {
          socket.destroy();
        }
      );
    });
    const listening = server;
    await new Promise<void>((done, fail) => {
      listening.once("error", fail);
      listening.listen(port, "127.0.0.1", () => {
        done();
      });
    });
    const address = listening.address();
    const bound = typeof address === "object" && address !== null ? address.port : port;

    return {
      close: async () => {
        stopSweep?.();
        // Jobs still running finish first: none is left touching a closed store.
        await local.idle();
        for (const client of wss.clients) client.terminate();
        wss.close();
        listening.closeAllConnections();
        await new Promise<void>((done) => {
          listening.close(() => {
            done();
          });
        });
        await vite.close();
        emulator?.stop();
      },
      pushes: () => local.sent,
      socketUrl: `ws://127.0.0.1:${String(bound)}`,
      url: `http://127.0.0.1:${String(bound)}`
    };
  } catch (error) {
    stopSweep?.();
    sockets?.close();
    server?.close();
    emulator?.stop();
    await vite.close();
    throw error;
  }
}

/** How long a request held for another (`x-dev-after`) waits at most, so a test that names a tag it never sends does not hang. */
const holdMs = 10_000;

/** TEST ONLY: requests answered by tag, and the waits of those held until a tag is answered. */
function requestOrder(): {
  readonly answered: (tag: string | string[] | undefined) => void;
  readonly waitFor: (tag: string | string[] | undefined) => Promise<void>;
} {
  const tags = new Map<string, { readonly done: Promise<void>; readonly mark: () => void }>();
  const entry = (tag: string) => {
    let found = tags.get(tag);
    if (found === undefined) {
      let mark = (): void => undefined;
      const done = new Promise<void>((resolve) => {
        mark = resolve;
      });
      found = { done, mark };
      tags.set(tag, found);
    }
    return found;
  };
  return {
    answered: (tag) => {
      if (typeof tag === "string") entry(tag).mark();
    },
    waitFor: async (tag) => {
      if (typeof tag !== "string") return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, holdMs);
      });
      await Promise.race([entry(tag).done, late]);
      clearTimeout(timer);
    }
  };
}

/** TEST ONLY: `GET /dev/sweeps` reads how many sweep passes have finished; `POST` with `{"paused":true|false}` holds or frees the sweep. */
async function serveSweeps(
  request: IncomingMessage,
  response: ServerResponse,
  sweeps: { finished: number; paused: boolean }
): Promise<void> {
  if (request.method === "POST") {
    const asked = JSON.parse((await readBody(request, 1024)) || "{}") as { readonly paused?: unknown };
    if (typeof asked.paused === "boolean") sweeps.paused = asked.paused;
  }
  response.writeHead(200, { "cache-control": "no-store", "content-type": "application/json" });
  response.end(JSON.stringify(sweeps));
}

/**
 * Reads the body, keeping at most a little past the application's limit (the application refuses
 * what is over it). The rest is read and thrown away, up to a bound, so the answer does not reset
 * a connection the client means to reuse.
 */
async function readBody(request: IncomingMessage, limit: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const piece = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    if (size <= limit) chunks.push(piece);
    size += piece.length;
    if (size > 32 * limit) break;
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** HTTP in: the method, the path's action name, the body and who `Authorization: Dev <name>` says; the application's answer out. */
async function serve(
  request: IncomingMessage,
  response: ServerResponse,
  cors: Record<string, string>,
  {
    app,
    maxBody,
    tokens
  }: { app: App; maxBody: number; tokens: { readonly verify: (token: string) => Promise<string | undefined> } }
): Promise<void> {
  if (request.method === "OPTIONS") {
    response.writeHead(204, cors);
    response.end();
    return;
  }
  const header = request.headers.authorization;
  // `Authorization: Dev <name>`; any other scheme is no sign-in.
  const name = /^Dev (.+)$/u.exec(header ?? "")?.[1];
  const sub = name === undefined ? undefined : await tokens.verify(name);
  const reply = await app.http({
    action: new URL(request.url ?? "/", "http://127.0.0.1").pathname.replace(/^\//u, ""),
    body: await readBody(request, maxBody),
    method: request.method ?? "",
    sub
  });
  response.writeHead(reply.status, { ...cors, "cache-control": "no-store", "content-type": "application/json" });
  response.end(JSON.stringify(reply.body));
}

/** KEY=VALUE lines; `#` comments; optional quotes around a value. */
function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/u)) {
    const line = raw.trim();
    const eq = line.indexOf("=");
    if (line === "" || line.startsWith("#") || eq < 1) continue;
    const value = line.slice(eq + 1).trim();
    out[line.slice(0, eq).trim()] = /^(["']).*\1$/u.test(value) ? value.slice(1, -1) : value;
  }
  return out;
}

/** `npm run dev:remote`: the Vite dev server with the deployed dev stage's values. */
function runRemote(): void {
  const file = resolve(root, ".env.development.remote");
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    console.error(
      `dev:remote needs ${file}, which is git-ignored and not in the repository.\nCopy .env.development.remote.example to it and fill in the dev stage's values. Nothing is deployed yet, so there are no values to fill in until the dev stage is.`
    );
    process.exitCode = 1;
    return;
  }
  const values = parseEnvFile(text);
  const missing = remoteKeys.filter((key) => (values[key] ?? "") === "");
  if (missing.length > 0) {
    console.error(`.env.development.remote is missing: ${missing.join(", ")}.`);
    process.exitCode = 1;
    return;
  }
  const child = spawn(process.execPath, [resolve(root, "node_modules/vite/bin/vite.js"), "--host", "127.0.0.1"], {
    cwd: root,
    env: { ...process.env, ...values },
    stdio: "inherit"
  });
  child.on("exit", (code) => {
    process.exitCode = code ?? 0;
  });
}

if (import.meta.main) {
  if (process.argv.includes("--remote")) {
    runRemote();
  } else {
    try {
      const dev = await startDevServer();
      console.log(`ready on ${dev.url} (socket ${dev.socketUrl})`);
      for (const signal of ["SIGINT", "SIGTERM"] as const) {
        process.once(signal, () => {
          void dev.close().then(() => {
            process.exit(0);
          });
        });
      }
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
  }
}
