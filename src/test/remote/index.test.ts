import { build, type Rolldown } from "vite";
import { describe, expect, it, vi } from "vitest";
import { createRemote, loadRemote, remoteConfig, type Platform } from "../../main/remote";
import { useAuthState } from "../../main/remote/useAuth";
import { browserSocket, socketAddress } from "../../main/remote/socket";
import { memoryStorage } from "./support";

const platform = (
  address = "https://game.example.com/#/online"
): Platform & { readonly replaced: string[]; readonly navigated: string[] } => {
  const navigated: string[] = [];
  const replaced: string[] = [];
  const url = new URL(address);
  return {
    crypto: globalThis.crypto,
    fetch: () => Promise.resolve(new Response("{}", { status: 400 })),
    location: {
      assign: (to) => {
        navigated.push(to);
      },
      href: address,
      origin: url.origin,
      pathname: url.pathname
    },
    navigated,
    replaceAddress: (to) => {
      replaced.push(to);
    },
    replaced,
    session: memoryStorage(),
    storage: memoryStorage(),
    visible: () => true
  };
};

describe("the online entrance", () => {
  it("reads its addresses from the environment, and offers no online play without an API", () => {
    expect(remoteConfig({})).toBeUndefined();
    expect(remoteConfig({ VITE_API_URL: "  " })).toBeUndefined();
    expect(
      remoteConfig({
        VITE_API_URL: "https://api.test",
        VITE_AUTH_CLIENT_ID: "c",
        VITE_AUTH_DOMAIN: "login.test",
        VITE_SOCKET_URL: "wss://s.test"
      })
    ).toEqual({ apiUrl: "https://api.test", authClientId: "c", authDomain: "login.test", socketUrl: "wss://s.test" });
    expect(remoteConfig({ VITE_API_URL: "https://api.test", VITE_AUTH_DOMAIN: "" })).toEqual({
      apiUrl: "https://api.test"
    });
  });

  it("uses Cognito where the build has a Hosted UI, and finishes a sign-in the page returns from", async () => {
    const env = { VITE_API_URL: "https://api.test", VITE_AUTH_CLIENT_ID: "c", VITE_AUTH_DOMAIN: "login.test" };
    const here = platform();
    const remote = await createRemote(env, here);
    expect(remote?.auth.state()).toEqual({ kind: "signed-out" });
    await remote?.auth.signIn();
    expect(here.navigated[0]).toContain("https://login.test/oauth2/authorize?");
    const claims = btoa(JSON.stringify({ exp: Date.now() / 1000 + 3600, email: "ana@example.com" }));
    const state = new URL(here.navigated[0] ?? "").searchParams.get("state") ?? "";
    const back = {
      ...here,
      fetch: (() =>
        Promise.resolve(
          new Response(JSON.stringify({ id_token: `x.${claims}.y`, refresh_token: "r" }), { status: 200 })
        )) as typeof fetch,
      location: { ...here.location, href: `https://game.example.com/?code=1&state=${state}#/online` }
    };
    const again = await createRemote(env, back);
    expect(again?.auth.state()).toEqual({ kind: "signed-in", name: "ana@example.com" });
    expect(back.replaced).toEqual(["/#/online"]);
  });

  it("takes the one-time answer out of the address bar even when the exchange fails", async () => {
    const env = { VITE_API_URL: "https://api.test", VITE_AUTH_CLIENT_ID: "c", VITE_AUTH_DOMAIN: "login.test" };
    const here = platform("https://game.example.com/?code=1&state=nope&keep=me#/online");
    const remote = await createRemote(env, here);
    expect(remote?.auth.state().kind).toBe("signed-out");
    expect(here.replaced).toEqual(["/?keep=me#/online"]);
    const denied = platform("https://game.example.com/?error=access_denied&error_description=no#/x");
    await createRemote(env, denied);
    expect(denied.replaced).toEqual(["/#/x"]);
  });

  it("uses the dev sign-in in a development build with no Hosted UI, and the socket only when given", async () => {
    const remote = await createRemote(
      { VITE_API_URL: "http://127.0.0.1:8787", VITE_AUTH_MODE: "dev", VITE_SOCKET_URL: "ws://localhost:3002" },
      platform()
    );
    await remote?.auth.signIn("ana");
    expect(await remote?.auth.header()).toBe("Dev ana");
    expect(remote?.config.socketUrl).toBe("ws://localhost:3002");
    expect(typeof remote?.client.online.open).toBe("function");
  });

  it("offers no sign-in without a Hosted UI unless the dev mode is asked for", async () => {
    expect(await createRemote({ VITE_API_URL: "http://127.0.0.1:8787" }, platform())).toBeUndefined();
  });

  it("is absent from a build that has no API address", async () => {
    expect(await loadRemote()).toBeUndefined();
    expect(await createRemote({}, platform())).toBeUndefined();
  });

  it("puts the token in the socket's address and keeps hooks and sockets thin", () => {
    expect(socketAddress("wss://s.test/stage?x=1", "tok en")).toBe("wss://s.test/stage?x=1&token=tok+en");
    expect(typeof useAuthState).toBe("function");
    expect(typeof browserSocket).toBe("function");
  });
});

describe("the production bundle", () => {
  const bundle = async (mode: "development" | "production"): Promise<string> => {
    const built = (await build({
      build: {
        lib: { entry: "src/main/remote/index.ts", formats: ["es"], fileName: "remote" },
        minify: false,
        write: false
      },
      configFile: false,
      logLevel: "silent",
      mode
    })) as Rolldown.RolldownOutput | Rolldown.RolldownOutput[];
    return (Array.isArray(built) ? built : [built])
      .flatMap((out) => out.output)
      .map((chunk) => ("code" in chunk ? chunk.code : ""))
      .join("\n");
  };

  it("contains no dev sign-in code, and a development build does", async () => {
    const dev = await bundle("development");
    expect(dev).toContain("dev-sign-in-name");
    vi.stubEnv("NODE_ENV", "production");
    const production = await bundle("production");
    vi.unstubAllEnvs();
    expect(production).not.toContain("dev-sign-in-name");
    expect(production).not.toMatch(/Dev \$\{|createDevAuth|devAuth/u);
    expect(production).toContain("oauth2/authorize");
  }, 120_000);
});
