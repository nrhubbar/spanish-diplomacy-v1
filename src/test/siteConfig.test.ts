import { afterEach, describe, expect, it } from "vitest";
import { loadSiteConfig, overlaySiteConfig, resetSiteConfig, siteValue } from "../main/siteConfig";
import { onlineConfigured } from "../main/screens/online/OnlineProvider";

const served = {
  VITE_API_URL: "https://api.example.com/",
  VITE_AUTH_CLIENT_ID: "client",
  VITE_AUTH_DOMAIN: "login.example.com",
  VITE_SOCKET_URL: "wss://socket.example.com/dev"
};
const json = (body: unknown, init: ResponseInit = {}): Promise<Response> =>
  Promise.resolve(new Response(JSON.stringify(body), { headers: { "content-type": "application/json" }, ...init }));

describe("the site's online settings", () => {
  afterEach(resetSiteConfig);

  it("a deployed site with no build-time address offers online play once /config.json has loaded", async () => {
    expect(onlineConfigured()).toBe(false);
    await loadSiteConfig(() => json(served));
    expect(onlineConfigured()).toBe(true);
    expect(siteValue("VITE_AUTH_DOMAIN")).toBe("login.example.com");
  });

  it("the build's own values win, and only the online keys are taken from the file", () => {
    const env = overlaySiteConfig(
      { VITE_API_URL: "http://localhost:8787/", VITE_SOCKET_URL: "" },
      { ...served, VITE_AUTH_MODE: "dev" }
    );
    expect(env["VITE_API_URL"]).toBe("http://localhost:8787/");
    expect(env["VITE_SOCKET_URL"]).toBe("wss://socket.example.com/dev");
    expect(env["VITE_AUTH_MODE"]).toBeUndefined();
  });

  it("no file, a page that is not JSON, or no connection leaves online play off", async () => {
    await loadSiteConfig(() => json(served, { status: 404 }));
    await loadSiteConfig(() => Promise.resolve(new Response("<html>", { headers: { "content-type": "text/html" } })));
    await loadSiteConfig(() => Promise.reject(new TypeError("offline")));
    await loadSiteConfig(() => json(["not", "settings"]));
    expect(onlineConfigured()).toBe(false);
  });
});
