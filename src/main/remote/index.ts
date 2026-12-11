import type { AuthPort } from "./auth";
import { createCognitoAuth } from "./cognito";
import { createRemoteClient, type RemoteClient } from "./client";
import { siteEnv } from "../siteConfig";
import { browserSocket } from "./socket";

/**
 * The online game's one entrance. Everything under `src/main/remote/` loads lazily: a screen that
 * wants an online game does `const { loadRemote } = await import("../remote")`, and a local game never
 * does. `loadRemote()` returns the same `Remote` every time.
 */

export interface RemoteEnv {
  readonly VITE_API_URL?: string | undefined;
  readonly VITE_AUTH_CLIENT_ID?: string | undefined;
  readonly VITE_AUTH_DOMAIN?: string | undefined;
  /** `dev`: the local API's `Authorization: Dev <name>` sign-in. Honoured in a development build only. */
  readonly VITE_AUTH_MODE?: string | undefined;
  readonly VITE_SOCKET_URL?: string | undefined;
}

export interface RemoteConfig {
  readonly apiUrl: string;
  readonly authClientId?: string;
  readonly authDomain?: string;
  readonly socketUrl?: string;
}

/** The addresses the build was given. Nothing without an API address: the site then offers no online play. */
export function remoteConfig(env: RemoteEnv): RemoteConfig | undefined {
  const apiUrl = env.VITE_API_URL?.trim();
  if (apiUrl === undefined || apiUrl === "") return undefined;
  const pick = (value: string | undefined): string | undefined =>
    value === undefined || value.trim() === "" ? undefined : value.trim();
  const socketUrl = pick(env.VITE_SOCKET_URL);
  const authDomain = pick(env.VITE_AUTH_DOMAIN);
  const authClientId = pick(env.VITE_AUTH_CLIENT_ID);
  return {
    apiUrl,
    ...(authClientId === undefined ? {} : { authClientId }),
    ...(authDomain === undefined ? {} : { authDomain }),
    ...(socketUrl === undefined ? {} : { socketUrl })
  };
}

/** The browser pieces the sign-in and the client lean on, injectable for tests. */
export interface Platform {
  readonly crypto: Pick<Crypto, "getRandomValues"> & { readonly subtle: Pick<SubtleCrypto, "digest"> };
  readonly fetch: typeof fetch;
  readonly location: {
    readonly href: string;
    readonly origin: string;
    readonly pathname: string;
    assign: (address: string) => void;
  };
  readonly replaceAddress: (address: string) => void;
  readonly session: Pick<Storage, "getItem" | "removeItem" | "setItem">;
  readonly storage: Pick<Storage, "getItem" | "removeItem" | "setItem">;
  readonly visible: () => boolean;
}

export const browserPlatform = (): Platform => ({
  crypto: window.crypto,
  fetch: (input, init) => window.fetch(input, init),
  location: {
    get href() {
      return window.location.href;
    },
    assign: (address) => {
      window.location.assign(address);
    },
    origin: window.location.origin,
    pathname: window.location.pathname
  },
  replaceAddress: (address) => {
    window.history.replaceState(null, "", address);
  },
  session: window.sessionStorage,
  storage: window.localStorage,
  visible: () => document.visibilityState !== "hidden"
});

export interface Remote {
  readonly auth: AuthPort;
  readonly client: RemoteClient;
  readonly config: RemoteConfig;
}

/** Cognito where the build has its Hosted UI; the dev sign-in only in a development build, only when `VITE_AUTH_MODE=dev`, and so only with the local API. */
async function chooseAuth(config: RemoteConfig, platform: Platform, dev: boolean): Promise<AuthPort | undefined> {
  if (config.authDomain !== undefined && config.authClientId !== undefined) {
    const { location } = platform;
    return createCognitoAuth(
      {
        clientId: config.authClientId,
        domain: config.authDomain,
        redirectUri: `${location.origin}${location.pathname}`
      },
      {
        fetch: platform.fetch,
        navigate: (address) => {
          location.assign(address);
        },
        now: Date.now,
        random: platform.crypto,
        session: platform.session,
        storage: platform.storage,
        subtle: platform.crypto.subtle
      }
    );
  }
  // `import.meta.env.DEV` is replaced by `false` in a production build, so this branch and the dev module go with it.
  if (import.meta.env.DEV && dev) {
    const { createDevAuth } = await import("./devAuth");
    return createDevAuth(platform.storage);
  }
  return undefined;
}

/** Builds the online client and picks up the sign-in (a return from the Hosted UI, or an earlier session). */
export async function createRemote(env: RemoteEnv, platform?: Platform): Promise<Remote | undefined> {
  const config = remoteConfig(env);
  if (config === undefined) return undefined;
  const here = platform ?? browserPlatform();
  const auth = await chooseAuth(config, here, env.VITE_AUTH_MODE === "dev");
  if (auth === undefined) return undefined;
  const address = new URL(here.location.href);
  const returning = ["code", "error", "state"].some((name) => address.searchParams.has(name));
  const signedIn = await auth.complete(here.location.href);
  // The sign-in's one-time answer leaves the address bar whether or not it worked.
  if (returning) {
    for (const name of ["code", "error", "error_description", "state"]) address.searchParams.delete(name);
    here.replaceAddress(`${address.pathname}${address.search}${address.hash}`);
  }
  if (!signedIn) await auth.restore();
  const client = createRemoteClient({
    apiUrl: config.apiUrl,
    auth,
    fetch: here.fetch,
    makeSocket: browserSocket,
    visible: here.visible,
    ...(config.socketUrl === undefined ? {} : { socketUrl: config.socketUrl })
  });
  return { auth, client, config };
}

let loaded: Promise<Remote | undefined> | undefined;
/** The app's one online client, made on first use from the build's environment. Undefined: this build has no online play. */
export function loadRemote(): Promise<Remote | undefined> {
  loaded ??= createRemote(siteEnv());
  return loaded;
}

export type { AuthPort, AuthState } from "./auth";
export type { RemoteClient } from "./client";
