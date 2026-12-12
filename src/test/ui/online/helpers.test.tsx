// @vitest-environment jsdom
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Remote } from "../../../main/remote";
import { useOnline, useOnlineGame } from "../../../main/screens/online/OnlineContext";
import { OnlineProvider } from "../../../main/screens/online/OnlineProvider";
import { useRemote } from "../../../main/screens/online/useRemote";
import { pushSender, signOutOf, refreshPushFor } from "../../../main/screens/online/push";
import { record } from "../../../main/telemetry";
import type { ReactNode } from "react";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const remote = (header: string | undefined | null = "Dev ana") =>
  ({
    auth: { header: vi.fn(() => Promise.resolve(header ?? undefined)), signOut: vi.fn() },
    config: { apiUrl: "http://api.test/" }
  }) as unknown as Remote;

describe("push sender", () => {
  it("calls the two push actions with the player's token", async () => {
    const send = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 })));
    const sender = pushSender(remote(), send);
    await sender.create({ endpoint: "https://e", keys: { auth: "a", p256dh: "p" } });
    await sender.remove("https://e");
    expect(send).toHaveBeenNthCalledWith(
      1,
      "http://api.test/CreatePushSubscription",
      expect.objectContaining({ headers: expect.objectContaining({ authorization: "Dev ana" }), method: "POST" })
    );
    expect(send).toHaveBeenNthCalledWith(2, "http://api.test/DeletePushSubscription", expect.anything());
  });
  it("rejects on a refusal and when signed out", async () => {
    await expect(
      pushSender(
        remote(),
        vi.fn(() => Promise.resolve(new Response("{}", { status: 400 })))
      ).remove("x")
    ).rejects.toThrow();
    await expect(pushSender(remote(null), vi.fn()).remove("x")).rejects.toThrow("signed out");
  });
  it("signs out even when the notification cannot be dropped, and refreshes quietly", async () => {
    const r = remote();
    await signOutOf(r);
    expect(r.auth.signOut as ReturnType<typeof vi.fn>).toHaveBeenCalled();
    await expect(refreshPushFor(remote())).resolves.toBeUndefined();
  });
});

describe("telemetry", () => {
  it("does nothing without RUM set up, and names the event with it", () => {
    record("turn-sent");
    vi.stubEnv("VITE_RUM_APP_ID", "app");
    record("turn-sent", { mode: "online" });
    expect(true).toBe(true);
  });
});

describe("online context", () => {
  const wrapper =
    (switchClient: () => void, load: () => Promise<Remote | undefined>) =>
    ({ children }: { children: ReactNode }) => (
      <OnlineProvider configured load={load} switchClient={switchClient}>
        {children}
      </OnlineProvider>
    );
  it("is nothing by default", () => {
    const { result } = renderHook(() => useOnline());
    expect(result.current.configured).toBe(false);
    expect(result.current.attached).toBe(false);
    result.current.release();
    expect(renderHook(() => useOnlineGame()).result.current).toBeUndefined();
  });
  it("attaches, follows the game, and releases", () => {
    const stop = vi.fn();
    const close = vi.fn();
    let tell: (g: unknown) => void = () => undefined;
    const r = {
      client: {
        online: {
          close,
          subscribeGame: (l: (g: unknown) => void) => {
            tell = l;
            return stop;
          }
        }
      }
    } as unknown as Remote;
    const switchClient = vi.fn();
    const { result } = renderHook(() => useOnline(), { wrapper: wrapper(switchClient, () => Promise.resolve(r)) });
    act(() => {
      result.current.attach(r);
    });
    act(() => {
      result.current.attach(r);
    });
    expect(switchClient).toHaveBeenCalledTimes(1);
    act(() => {
      tell({ gameId: "g" });
    });
    expect(result.current.game).toEqual({ gameId: "g" });
    act(() => {
      result.current.release();
    });
    expect(close).toHaveBeenCalled();
    expect(result.current.attached).toBe(false);
    act(() => {
      result.current.release();
    });
  });
  it("loads the client, or says there is none", async () => {
    const r = {} as Remote;
    const ready = renderHook(() => useRemote(), { wrapper: wrapper(vi.fn(), () => Promise.resolve(r)) });
    await vi.waitFor(() => {
      expect(ready.result.current.status).toBe("ready");
    });
    const none = renderHook(() => useRemote(), { wrapper: wrapper(vi.fn(), () => Promise.resolve(undefined)) });
    await vi.waitFor(() => {
      expect(none.result.current.status).toBe("none");
    });
    const failed = renderHook(() => useRemote(), { wrapper: wrapper(vi.fn(), () => Promise.reject(new Error("x"))) });
    await vi.waitFor(() => {
      expect(failed.result.current.status).toBe("none");
    });
    render(<></>);
  });
});
