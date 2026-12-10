import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

/**
 * DynamoDB Local for the store's tests: the 1.x jar (it runs on Java 8 or newer; 2.x needs 17).
 * AWS publishes no dated archive for the 1.x line: this URL is the line's last release (1.25.1,
 * the file has not changed since 6 November 2024), so the download is pinned by its sha256 instead
 * and a different file is refused. The jar is looked for in `DYNAMODB_LOCAL_HOME` (the CI image
 * installs it there at build time), else in `build/dynamodb-local-1x`, where it is downloaded once.
 *
 * With no Java (`mise install` provides it), no network for the first download, or `SKIP_DYNAMODB_LOCAL=1`, there is no
 * emulator and the DynamoDB tests skip, on a laptop. When `CI` is set they fail instead (see
 * `requireEmulator`). `DYNAMODB_ENDPOINT` points the tests at one already running.
 */
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const home = process.env["DYNAMODB_LOCAL_HOME"] ?? join(root, "build", "dynamodb-local-1x");
export const archive = {
  sha256: "55b425a9a42cfc728436eaf0e4ae64d688b64d177c99c4f4c4d7e3dbb3ac6c09",
  url: "https://d1ni2b6xgvw0s0.cloudfront.net/dynamodb_local_latest.tar.gz"
};

export interface Emulator {
  readonly endpoint: string;
  stop(): void;
}

/**
 * The Java to run: the one on the path, else the one mise installed from `mise.toml` (a shell that
 * does not activate mise, such as an editor's or an agent's, has no `java` on its path).
 */
function javaCommand(): string | undefined {
  if (spawnSync("java", ["-version"], { stdio: "ignore" }).status === 0) return "java";
  const where = spawnSync("mise", ["where", "java"], { cwd: root, encoding: "utf8" });
  if (where.status !== 0) return undefined;
  const found = [
    join(where.stdout.trim(), "bin", "java"),
    join(where.stdout.trim(), "Contents", "Home", "bin", "java")
  ].find((path) => existsSync(path));
  return found !== undefined && spawnSync(found, ["-version"], { stdio: "ignore" }).status === 0 ? found : undefined;
}

async function download(): Promise<boolean> {
  if (existsSync(join(home, "DynamoDBLocal.jar"))) return true;
  const staging = `${home}.${String(process.pid)}-${String(Date.now())}`;
  try {
    const response = await fetch(archive.url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) return false;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== archive.sha256) return false;
    mkdirSync(staging, { recursive: true });
    const file = join(staging, "download.tgz");
    const { writeFile } = await import("node:fs/promises");
    await writeFile(file, bytes);
    if (spawnSync("tar", ["xzf", file, "-C", staging]).status !== 0) return false;
    // Whichever test file finishes first wins; the others find the jar in place.
    if (!existsSync(join(home, "DynamoDBLocal.jar"))) renameSync(staging, home);
    return true;
  } catch {
    return false;
  } finally {
    rmSync(staging, { force: true, recursive: true });
  }
}

const freePort = (): Promise<number> =>
  new Promise((done, fail) => {
    const server = createServer();
    server.on("error", fail);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        done(typeof address === "object" && address !== null ? address.port : 0);
      });
    });
  });

export function localClient(endpoint: string): DynamoDBDocumentClient {
  const client = new DynamoDBClient({
    credentials: { accessKeyId: "local", secretAccessKey: "local" },
    endpoint,
    maxAttempts: 1,
    region: "us-east-1"
  });
  return DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } });
}

async function ready(endpoint: string): Promise<boolean> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      await localClient(endpoint).config.credentials();
      const response = await fetch(endpoint, { method: "POST", signal: AbortSignal.timeout(2000) });
      if (response.status > 0) return true;
    } catch {
      await new Promise((done) => setTimeout(done, 250));
    }
  }
  return false;
}

/** Starts an emulator on a free port, or returns `undefined` when this machine cannot. */
export async function startDynamoLocal(): Promise<Emulator | undefined> {
  const given = process.env["DYNAMODB_ENDPOINT"];
  if (given !== undefined && given !== "") return { endpoint: given, stop: () => undefined };
  const java = process.env["SKIP_DYNAMODB_LOCAL"] === "1" ? undefined : javaCommand();
  if (java === undefined || !(await download())) return undefined;
  const port = await freePort();
  const child = spawn(
    java,
    [
      `-Djava.library.path=${join(home, "DynamoDBLocal_lib")}`,
      "-jar",
      join(home, "DynamoDBLocal.jar"),
      "-inMemory",
      "-port",
      String(port)
    ],
    { cwd: home, stdio: "ignore" }
  );
  const endpoint = `http://127.0.0.1:${String(port)}`;
  const stop = (): void => {
    child.kill();
  };
  if (await ready(endpoint)) return { endpoint, stop };
  stop();
  return undefined;
}

/** On CI the DynamoDB tests must run: an emulator that would not start is a failure, not a skip. */
export function requireEmulator(emulator: Emulator | undefined): void {
  if (emulator === undefined && process.env["CI"] === "true")
    throw new Error("CI needs DynamoDB Local (Java and the pinned jar), and it did not start.");
}
