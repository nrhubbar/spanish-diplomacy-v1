// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "../../main/i18n";
import "../../main/i18n/en/home";
import { CreditsScreen } from "../../main/screens/CreditsScreen";
import { RegistryContext } from "../../main/hooks";
import { SettingsScreen } from "../../main/screens/SettingsScreen";
import { testRegistry, testStore } from "../support/support";
import MapCredits from "../../main/screens/shell/MapCredits";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function show(screenToShow: "credits" | "settings") {
  render(
    <Provider store={testStore()}>
      <RegistryContext value={testRegistry()}>
        <MemoryRouter>{screenToShow === "credits" ? <CreditsScreen /> : <SettingsScreen />}</MemoryRouter>
      </RegistryContext>
    </Provider>
  );
  return userEvent.setup();
}

describe("Settings", () => {
  it("has Back at the top, a gear before its title, and no Credits button", () => {
    show("settings");
    const first = screen.getAllByRole("button")[0];
    expect(first).toHaveTextContent(t("home.back"));
    expect(screen.getByRole("heading", { level: 1 }).querySelector("[data-icon]")).toHaveAttribute(
      "data-icon",
      "settings"
    );
    expect(screen.queryByRole("button", { name: t("home.credits") })).toBeNull();
  });
});

describe("Credits", () => {
  it("has six closed sections, named for what they credit", () => {
    show("credits");
    const titles = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(titles).toEqual(
      ["music", "effects", "fonts", "icons", "maps", "software"].map((key) =>
        t(`home.credits.${key}` as "home.credits.music")
      )
    );
    expect(document.querySelectorAll("details.credit-section[open]")).toHaveLength(0);
    expect(screen.getAllByRole("button")[0]).toHaveTextContent(t("home.back"));
  });

  it("shows every work as a card with its name, author and licence, and a Source link where it has one", () => {
    show("credits");
    const track = screen.getByRole("heading", { name: t("home.credits.work.shadows") }).closest("article");
    expect(track).toHaveTextContent(t("home.credits.work.shadowsBy"));
    expect(within(track as HTMLElement).getAllByRole("link")).toHaveLength(2);
    expect(within(track as HTMLElement).getByRole("link", { name: t("home.credits.source") })).toBeInTheDocument();
    const fonts = screen.getByRole("heading", { name: t("home.credits.fontsName") }).closest("article");
    expect(fonts).toHaveTextContent(t("home.credits.fontsNotBundled"));
    expect(within(fonts as HTMLElement).queryByRole("link")).toBeNull();
    const lucide = screen.getByRole("heading", { name: t("home.credits.lucideName") }).closest("article");
    expect(lucide?.querySelector("details.licence")).toHaveTextContent(t("home.credits.licence"));
  });

  it("fetches the software list when Software opens, and lists each library", async () => {
    const list = [{ licence: "MIT", name: "react", text: "The licence", version: "19.0.0" }];
    const fetcher = vi.fn(() => Promise.resolve(new Response(JSON.stringify(list))));
    vi.stubGlobal("fetch", fetcher);
    const user = show("credits");
    expect(fetcher).not.toHaveBeenCalled();
    await user.click(screen.getByRole("heading", { name: t("home.credits.software") }));
    expect(await screen.findByRole("heading", { name: "react 19.0.0" })).toBeInTheDocument();
    const card = screen.getByRole("heading", { name: "react 19.0.0" }).closest("article");
    expect(card).toHaveTextContent("MIT");
    expect(card?.querySelector("details.licence")).toHaveTextContent(t("home.credits.licence"));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("says so when the list cannot be loaded, and tries again when reopened", async () => {
    const fetcher = vi.fn(() => Promise.reject(new Error("offline")));
    vi.stubGlobal("fetch", fetcher);
    const user = show("credits");
    const heading = screen.getByRole("heading", { name: t("home.credits.software") });
    await user.click(heading);
    expect(await screen.findByText(t("home.credits.softwareFailed"))).toBeInTheDocument();
    await user.click(heading);
    await user.click(heading);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("Map credits", () => {
  it("names each map once, by the first scenario that uses it, and skips an unlisted scenario", () => {
    const registry = testRegistry();
    const first = registry.list().find((summary) => summary.listed);
    if (first === undefined) throw new Error("no listed scenario");
    const sameMap = { ...first, id: `${first.id}-again`, name: "Same map again" };
    const hidden = { ...first, id: `${first.id}-hidden`, listed: false, name: "Hidden one" };
    const shown = [first, sameMap, hidden] as unknown as ReturnType<typeof registry.list>;
    // Every id resolves to the one package, so all three share a map.
    const require = () => registry.require(first.id);
    render(
      <RegistryContext value={{ ...registry, list: () => shown, require }}>
        <MapCredits />
      </RegistryContext>
    );
    expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([first.name]);
  });
});
