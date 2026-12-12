// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { JSX } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { RegistryContext } from "../../main/hooks";
import { PushButton } from "../../main/pwa/PushButton";
import * as push from "../../main/pwa/push";
import type { PushHost, PushSender } from "../../main/pwa/push";
import { testRegistry, testStore } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/pwa";
import "../../main/i18n/en/onlineMore";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

const KEY = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
  vi.unstubAllGlobals();
});

function host(over: { ios?: boolean; permission?: "default" | "denied" | "granted"; subscribed?: boolean } = {}) {
  const request = vi.fn(() => Promise.resolve("granted" as const));
  let current: { endpoint: string; toJSON: () => unknown; unsubscribe: () => Promise<boolean> } | null =
    over.subscribed === true ? sub() : null;
  function sub() {
    return {
      endpoint: "https://fcm.googleapis.com/x",
      toJSON: () => ({ endpoint: "https://fcm.googleapis.com/x", keys: { auth: "A", p256dh: "P" } }),
      unsubscribe: () => {
        current = null;
        return Promise.resolve(true);
      }
    };
  }
  const fake: PushHost = {
    ios: over.ios ?? false,
    notification: { permission: over.permission ?? "default", requestPermission: request },
    pushManager: true,
    serviceWorker: {
      getRegistration: () =>
        Promise.resolve({
          pushManager: {
            getSubscription: () => Promise.resolve(current as never),
            subscribe: () => {
              current = sub();
              return Promise.resolve(current as never);
            }
          }
        })
    },
    standalone: false
  };
  return { fake, request };
}
const sender = (): PushSender => ({ create: vi.fn(() => Promise.resolve()), remove: vi.fn(() => Promise.resolve()) });

describe("the notifications button", () => {
  it("shows the button without asking, and asks only when tapped", async () => {
    const { fake, request } = host();
    const s = sender();
    render(<PushButton host={fake} publicKey={KEY} sender={s} />);
    const button = await screen.findByRole("button", { name: t("pwa.push.enableLong") });
    expect(request).not.toHaveBeenCalled();
    await userEvent.setup().click(button);
    expect(request).toHaveBeenCalledTimes(1);
    expect(s.create).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: t("pwa.push.disableLong") })).toBeVisible();
  });

  it("turns them off again", async () => {
    const { fake } = host({ permission: "granted", subscribed: true });
    const s = sender();
    render(<PushButton host={fake} publicKey={KEY} sender={s} variant="start" />);
    await userEvent.setup().click(await screen.findByRole("button", { name: t("pwa.push.disableLong") }));
    expect(s.remove).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: t("pwa.push.enableLong") })).toBeVisible();
  });

  it("tells iPhone players to install first, and blocked players where to change it, with no button", async () => {
    render(<PushButton host={host({ ios: true }).fake} publicKey={KEY} sender={sender()} />);
    expect(await screen.findByText(/add the game to your Home Screen first/u)).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    render(<PushButton host={host({ permission: "denied" }).fake} publicKey={KEY} sender={sender()} />);
    expect(await screen.findByText(/Notifications are blocked/u)).toBeVisible();
  });

  it("shows nothing where push cannot work", async () => {
    const probe = vi.spyOn(push, "pushState");
    const { container } = render(
      <PushButton host={{ ios: false, pushManager: false, standalone: false }} publicKey={KEY} sender={sender()} />
    );
    // Wait for the probe's own answer, then for the screen to take it in.
    await waitFor(() => expect(probe).toHaveBeenCalled());
    await act(async () => {
      await probe.mock.results[0]?.value;
    });
    expect(container).toBeEmptyDOMElement();
  });

  it("says quietly, where a player could expect it (Menu), that this browser has no notifications", async () => {
    render(
      <PushButton
        host={{ ios: false, pushManager: false, standalone: false }}
        publicKey={KEY}
        saysIfUnavailable
        sender={sender()}
      />
    );
    expect(await screen.findByText(t("onlineMore.push.unavailable"))).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says so when the server refuses, and when the player says no", async () => {
    const { fake } = host();
    const s = sender();
    vi.mocked(s.create).mockRejectedValueOnce(new Error("409"));
    render(<PushButton host={fake} publicKey={KEY} sender={s} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: t("pwa.push.enableLong") }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t("pwa.push.failed"));
    cleanup();
    const no = host();
    no.request.mockResolvedValueOnce("denied" as never);
    render(<PushButton host={no.fake} publicKey={KEY} sender={sender()} />);
    await user.click(await screen.findByRole("button", { name: t("pwa.push.enableLong") }));
    expect(await screen.findByText(/Notifications are blocked/u)).toBeVisible();
  });

  it("keeps the player subscribed and says so when turning off fails", async () => {
    const { fake } = host({ permission: "granted", subscribed: true });
    const s = sender();
    vi.mocked(s.remove).mockRejectedValueOnce(new Error("503"));
    render(<PushButton host={fake} publicKey={KEY} sender={s} />);
    await userEvent.setup().click(await screen.findByRole("button", { name: t("pwa.push.disableLong") }));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.getByRole("button", { name: t("pwa.push.disableLong") })).toBeEnabled();
  });
});

describe("no prompt before an online game", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      addEventListener: vi.fn(),
      matches: true,
      media: query,
      removeEventListener: vi.fn()
    }));
  });

  it("nothing calls Notification.requestPermission at load or in a local game", async () => {
    const request = vi.fn(() => Promise.resolve("granted"));
    vi.stubGlobal(
      "Notification",
      Object.assign(
        function Notification() {
          /* fake */
        },
        { permission: "default", requestPermission: request }
      )
    );
    const user = userEvent.setup();
    const page: JSX.Element = (
      <Provider store={testStore()}>
        <RegistryContext value={testRegistry()}>
          <MemoryRouter initialEntries={["/"]}>
            <App />
          </MemoryRouter>
        </RegistryContext>
      </Provider>
    );
    render(page);
    await user.click(screen.getByRole("button", { name: "Local" }));
    await user.click(screen.getByRole("button", { name: /^Start/u }));
    await screen.findByRole("application", { name: /map/ });
    await waitFor(() => {
      expect(request).not.toHaveBeenCalled();
    });
  });

  it("the only place in the app that asks is push.ts, which only enablePush calls", () => {
    const root = resolve(import.meta.dirname, "../../main");
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) =>
        statSync(join(dir, name)).isDirectory() ? files(join(dir, name)) : [join(dir, name)]
      );
    const asking = files(root)
      .filter((file) => /\.tsx?$/u.test(file) && readFileSync(file, "utf8").includes("requestPermission"))
      .map((file) => file.slice(root.length + 1));
    expect(asking).toEqual(["pwa/push.ts"]);
    const callers = files(root)
      .filter((file) => /\.tsx?$/u.test(file) && /\benablePush\b/u.test(readFileSync(file, "utf8")))
      .map((file) => file.slice(root.length + 1))
      .sort();
    expect(callers).toEqual(["pwa/PushButton.tsx", "pwa/push.ts"]);
  });
});
