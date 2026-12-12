// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InstallButton } from "../../main/pwa/InstallButton";
import { currentInstallState, resetInstallStore, watchInstall } from "../../main/pwa/installStore";
import { t } from "../../main/i18n";
import "../../main/i18n/en/pwa";

type Listener = (event: Event) => void;

/** A fake platform that lets the test fire the browser's install events. */
function platform(options: { ios?: boolean; standalone?: boolean } = {}) {
  const listeners = new Map<string, Listener>();
  watchInstall({
    addEventListener: (type, listener) => {
      listeners.set(type, listener);
    },
    ios: options.ios ?? false,
    standalone: options.standalone ?? false
  });
  return {
    fire: (type: string, event: Event = new Event(type)) => {
      act(() => {
        listeners.get(type)?.(event);
      });
    }
  };
}

function promptEvent(outcome: "accepted" | "dismissed" = "accepted") {
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome })
  });
  return event;
}

afterEach(() => {
  cleanup();
  resetInstallStore();
});

describe("Install button", () => {
  it("is absent where the platform can't install", () => {
    platform();
    render(<InstallButton variant="start" />);
    expect(screen.queryByRole("button", { name: /^Install( the app)?$/ })).toBeNull();
  });

  it("is absent when already installed (standalone)", () => {
    platform({ ios: true, standalone: true });
    render(<InstallButton variant="start" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(currentInstallState()).toBe("installed");
  });

  it("shows the browser's prompt when pressed, then goes away", async () => {
    const host = platform();
    render(<InstallButton variant="row" />);
    const event = promptEvent();
    host.fire("beforeinstallprompt", event);
    expect(event.defaultPrevented).toBe(true);
    const button = await screen.findByRole("button", { name: /^Install( the app)?$/ });
    expect(button).toHaveClass("action-row");
    await userEvent.click(button);
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /^Install( the app)?$/ })).toBeNull();
  });

  it("hides after the browser reports the app installed", async () => {
    const host = platform();
    render(<InstallButton variant="start" />);
    host.fire("beforeinstallprompt", promptEvent());
    expect(await screen.findByRole("button", { name: /^Install( the app)?$/ })).toHaveClass("secondary-button");
    host.fire("appinstalled");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("does nothing without a captured prompt", async () => {
    const { promptInstall } = await import("../../main/pwa/installStore");
    platform();
    expect(await promptInstall()).toBe(false);
  });

  it("reports a dismissed prompt as not accepted", async () => {
    const { promptInstall } = await import("../../main/pwa/installStore");
    const host = platform();
    host.fire("beforeinstallprompt", promptEvent("dismissed"));
    expect(await promptInstall()).toBe(false);
  });

  it("opens the two steps on iPhone, focuses the title and closes with Escape or Close", async () => {
    platform({ ios: true });
    render(<InstallButton variant="start" />);
    const button = screen.getByRole("button", { name: /^Install( the app)?$/ });
    await userEvent.click(button);
    const dialog = screen.getByRole("dialog", { name: t("pwa.ios.title.iphone") });
    expect(dialog).toHaveTextContent("Tap Share");
    expect(dialog).toHaveTextContent(t("pwa.ios.step2"));
    expect(screen.getByRole("heading", { name: t("pwa.ios.title.iphone") })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();
    await userEvent.click(button);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("names the iPad on an iPad", async () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPad; CPU OS 17_0)");
    platform({ ios: true });
    render(<InstallButton variant="start" />);
    await userEvent.click(screen.getByRole("button", { name: /^Install( the app)?$/ }));
    expect(screen.getByRole("dialog", { name: t("pwa.ios.title.ipad") })).not.toHaveTextContent("Safari");
    vi.restoreAllMocks();
  });

  it("closes the sheet on the dialog's own cancel", async () => {
    platform({ ios: true });
    render(<InstallButton variant="row" />);
    await userEvent.click(screen.getByRole("button", { name: /^Install( the app)?$/ }));
    const dialog = screen.getByRole("dialog");
    act(() => {
      dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
