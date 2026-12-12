import { spawn, type ChildProcess } from "node:child_process";
import { createWriteStream, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { TestProject } from "vitest/node";
import { resolveTarget, type Capabilities } from "./support/env";
import { fastClockScale, fastSweepMs, type Provided } from "./support/provided";

/**
 * Starts the local target: the real handlers behind `scripts/dev-server.ts`, run as child processes
 * (the suite talks to them over HTTP only, as it would to a deployed stage), on free ports.
 * Two of them: one on the real clock, and one whose clock runs `fastClockScale` times faster so
 * the deadline and idle-stop suites need seconds, not 10-minute timers. Their logs go to
 * build/logs/api-integration/. On the dev target nothing is started.
 */
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const logDir = resolve(root, "build/logs/api-integration");

interface Started {
  readonly child: ChildProcess;
  readonly socketUrl: string;
  readonly url: string;
}

function startServer(label: string, env: Record<string, string>): Promise<Started> {
  mkdirSync(logDir, { recursive: true });
  const log = createWriteStream(resolve(logDir, `server-${label}.log`));
  const child = spawn(process.execPath, [resolve(root, "scripts/dev-server.ts")], {
    cwd: root,
    env: { ...process.env, ...env, DEV_SERVER_PORT: "0", NODE_ENV: "test" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.stderr.pipe(log);
  return new Promise((done, fail) => {
    let text = "";
    const timer = setTimeout(() => {
      child.kill();
      fail(
        new Error(
          `The ${label} dev server did not start within 120 s. Its log: ${resolve(logDir, `server-${label}.log`)}`
        )
      );
    }, 120_000);
    child.stdout.on("data", (chunk: Buffer) => {
      log.write(chunk);
      text += chunk.toString("utf8");
      const ready = /ready on (http:\/\/127\.0\.0\.1:\d+) \(socket (ws:\/\/127\.0\.0\.1:\d+)\)/u.exec(text);
      if (ready?.[1] !== undefined && ready[2] !== undefined) {
        clearTimeout(timer);
        text = "";
        done({ child, socketUrl: ready[2], url: ready[1] });
      }
      // After startup the text is only a log; keep nothing.
      if (text.length > 10_000) text = "";
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      fail(
        new Error(
          `The ${label} dev server exited with code ${String(code)} before it was ready. Its log: ${resolve(logDir, `server-${label}.log`)}`
        )
      );
    });
  });
}

const stop = (started: readonly Started[]): void => {
  for (const { child } of started) child.kill("SIGTERM");
};

export default async function setup(project: TestProject): Promise<() => void> {
  const target = resolveTarget(process.env);
  const runId = randomBytes(3).toString("hex");
  if (target.kind === "skip") throw new Error(`Nothing to run: ${target.reason}`);
  if (target.kind === "dev") {
    const capabilities: Capabilities = {
      fastClock: false,
      maxActors: target.people.length,
      minGapMs: 120,
      realTimers: target.realTimers,
      seeds: false,
      socket: target.socketUrl !== undefined
    };
    const provided: Provided = {
      baseUrl: target.apiUrl,
      capabilities,
      kind: "dev",
      people: target.people,
      runId,
      ...(target.cognito === undefined ? {} : { cognito: target.cognito }),
      ...(target.socketUrl === undefined ? {} : { socketUrl: target.socketUrl })
    };
    project.provide("target", provided);
    return () => undefined;
  }
  const store = target.store === "dynamo" ? "dynamo" : "memory";
  const started: Started[] = [];
  const attempts = await Promise.allSettled([
    startServer("main", { DEV_STORE: store, DEV_SWEEP_MS: "1000" }),
    startServer("fast", {
      DEV_CLOCK_SCALE: String(fastClockScale),
      DEV_STORE: store,
      DEV_SWEEP_MS: String(fastSweepMs)
    }),
    // Test seams (scripts/dev-server.ts): calls answered in the order a test names, and the sweep seen and held;
    // and a turn service that is down for End Turn.
    startServer("ordered", { DEV_STORE: store, DEV_SWEEP_MS: "1000", DEV_TEST_SEAMS: "on" }),
    startServer("down", { DEV_INLINE_RESOLVE: "down", DEV_STORE: store, DEV_SWEEP_MS: "1500", DEV_TEST_SEAMS: "on" })
  ]);
  for (const attempt of attempts) if (attempt.status === "fulfilled") started.push(attempt.value);
  const [main, fast, ordered, down] = attempts;
  if (
    main.status !== "fulfilled" ||
    fast.status !== "fulfilled" ||
    ordered.status !== "fulfilled" ||
    down.status !== "fulfilled"
  ) {
    stop(started);
    const failed = attempts.find((attempt) => attempt.status === "rejected");
    throw (failed?.status === "rejected" ? failed.reason : new Error("The dev servers did not start.")) as Error;
  }
  project.provide("target", {
    baseUrl: main.value.url,
    capabilities: { fastClock: true, maxActors: 8, minGapMs: 0, realTimers: false, seeds: true, socket: true },
    downUrl: down.value.url,
    fastUrl: fast.value.url,
    orderedUrl: ordered.value.url,
    kind: "local",
    people: [],
    runId,
    socketUrl: main.value.socketUrl
  } satisfies Provided);
  return () => {
    stop(started);
  };
}
