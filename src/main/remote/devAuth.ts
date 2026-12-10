import { authState, type AuthPort } from "./auth";

/**
 * DEV-SIGN-IN: the local API trusts `Authorization: Dev <name>`. Only `index.ts` imports this, behind
 * `import.meta.env.DEV`, so a production build never contains it (`remoteBundle.test.ts` checks).
 */
export function createDevAuth(storage: Pick<Storage, "getItem" | "removeItem" | "setItem">): AuthPort {
  const cell = authState();
  const key = "dev-sign-in-name";
  const enter = (name: string): void => {
    cell.set({ kind: "signed-in", name });
  };
  return {
    complete: () => Promise.resolve(false),
    expire: () => {
      storage.removeItem(key);
      cell.set({ kind: "signed-out" });
    },
    header: () => {
      const state = cell.get();
      return Promise.resolve(state.kind === "signed-in" ? `Dev ${state.name ?? ""}` : undefined);
    },
    restore: () => {
      const name = storage.getItem(key);
      if (name !== null) enter(name);
      return Promise.resolve();
    },
    signIn: (name = "player") => {
      const clean = name.replace(/[^A-Za-z0-9_-]/gu, "").slice(0, 40) || "player";
      storage.setItem(key, clean);
      enter(clean);
      return Promise.resolve();
    },
    signOut: () => {
      storage.removeItem(key);
      cell.set({ kind: "signed-out" });
    },
    state: cell.get,
    subscribe: cell.subscribe
  };
}
