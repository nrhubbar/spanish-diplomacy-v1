import { type ChildProcess, spawn } from "node:child_process";
import { createServer, request as httpRequest, type Server } from "node:http";

// Everything an online browser test needs, for e2e/online.spec.ts and the screenshot script:
//  - the local API (`node scripts/dev-server.ts`, the same code as `npm run dev:server`) on a free port;
//  - a thin proxy in front of it on ONLINE_API_PORT (8941) that adds the CORS headers for this
//    test's own origin, because the API only allows the dev site's (localhost:5173);
//  - the app's Vite dev server on E2E_PORT + 2, built with VITE_API_URL and VITE_AUTH_MODE=dev,
//    separate from the shared one so the other specs' Start screen does not change.

export interface OnlineHarness {
  readonly apiUrl: string;
  /** The app's address (it is served under /assets/). */
  readonly appUrl: string;
  /**
   * Gives the dev sign-in `user` a display name, as the app would ask for it the first time, so the
   * flow under test goes straight to the games list. Call it before that user signs in.
   */
  readonly nameUser: (user: string) => Promise<void>;
  readonly stop: () => Promise<void>;
}

async function waitFor(address: string, what: string): Promise<void> {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      if ((await fetch(address)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${what} did not start`);
}

/** The local API on a free port: resolves with its address once it says it is ready. */
function startApi(): Promise<{ readonly child: ChildProcess; readonly url: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["scripts/dev-server.ts"], {
      env: { ...process.env, DEV_SERVER_PORT: "0" },
      stdio: ["ignore", "pipe", "inherit"]
    });
    let seen = "";
    child.stdout.on("data", (chunk: Buffer) => {
      seen += chunk.toString();
      const match = /ready on (http:\/\/\S+)/u.exec(seen);
      if (match?.[1] !== undefined) resolve({ child, url: match[1] });
    });
    child.on("exit", () => {
      reject(new Error("the local API stopped before it was ready"));
    });
  });
}

/** Passes each request to the API, with CORS for any origin of this machine. */
function startProxy(port: number, target: string): Promise<Server> {
  const to = new URL(target);
  const server = createServer((incoming, outgoing) => {
    const cors = {
      "access-control-allow-headers": "authorization, content-type",
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-origin": incoming.headers.origin ?? "*",
      vary: "Origin"
    };
    if (incoming.method === "OPTIONS") {
      outgoing.writeHead(204, cors);
      outgoing.end();
      return;
    }
    const forwarded = httpRequest(
      { headers: incoming.headers, host: to.hostname, method: incoming.method, path: incoming.url, port: to.port },
      (answer) => {
        outgoing.writeHead(answer.statusCode ?? 502, { ...answer.headers, ...cors });
        answer.pipe(outgoing);
      }
    );
    forwarded.on("error", () => {
      outgoing.writeHead(502, cors);
      outgoing.end();
    });
    incoming.pipe(forwarded);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      resolve(server);
    });
  });
}

export async function startOnline(): Promise<OnlineHarness> {
  const apiPort = Number(process.env["ONLINE_API_PORT"] ?? "8941");
  const appPort = Number(process.env["E2E_PORT"] ?? "5173") + 2;
  const api = await startApi();
  const proxy = await startProxy(apiPort, api.url);
  const apiUrl = `http://127.0.0.1:${String(apiPort)}`;
  const app = spawn(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "--host",
      "127.0.0.1",
      "--port",
      String(appPort),
      "--strictPort",
      "--mode",
      "e2e"
    ],
    {
      env: { ...process.env, VITE_API_URL: apiUrl, VITE_AUTH_MODE: "dev" },
      stdio: "ignore"
    }
  );
  const appUrl = `http://127.0.0.1:${String(appPort)}/assets/`;
  try {
    await waitFor(appUrl, "the app");
  } catch (error) {
    app.kill();
    api.child.kill();
    proxy.close();
    throw error;
  }
  return {
    apiUrl,
    appUrl,
    nameUser: async (user) => {
      const reply = await fetch(`${apiUrl}/SetName`, {
        body: JSON.stringify({ name: user }),
        headers: { authorization: `Dev ${user}`, "content-type": "application/json" },
        method: "POST"
      });
      if (!reply.ok) throw new Error(`The name ${user} was not set: HTTP ${String(reply.status)}`);
    },
    stop: async () => {
      app.kill();
      api.child.kill();
      proxy.closeAllConnections();
      await new Promise<void>((done) => {
        proxy.close(() => {
          done();
        });
      });
    }
  };
}
