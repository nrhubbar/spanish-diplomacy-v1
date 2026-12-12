import { describe, expect, it, vi } from "vitest";
import { APP_IDENTITY, hexText } from "../../main/pwa/identity";
import { headTags, webManifest } from "../../main/pwa/manifest";
import { registerWorker } from "../../main/pwa/register";
import { updatedSinceLastVisit } from "../../main/pwa/updateNote";
import { pwaPlugin } from "../../main/pwa/buildPlugin";

describe("manifest", () => {
  it("takes its names from the one constant, runs standalone, and has the three icons", () => {
    const manifest = webManifest() as {
      display: string;
      icons: { purpose: string; sizes: string }[];
      name: string;
      short_name: string;
      theme_color: string;
    };
    expect(manifest.name).toBe(APP_IDENTITY.name);
    expect(manifest.short_name).toBe(APP_IDENTITY.shortName);
    expect(APP_IDENTITY.name).toBe("Spirit of Hegemony"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(APP_IDENTITY.shortName).toBe("Hegemony");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe("#251e18");
    expect(manifest.icons.map((icon) => `${icon.purpose} ${icon.sizes}`)).toEqual([
      "any 192x192",
      "any 512x512",
      "maskable 512x512"
    ]);
  });
  it("links the manifest and the iOS tags in the head", () => {
    const tags = headTags().map(({ attrs }) => attrs["rel"] ?? attrs["name"]);
    expect(tags).toEqual(
      expect.arrayContaining([
        "manifest",
        "apple-touch-icon",
        "apple-mobile-web-app-capable",
        "apple-mobile-web-app-title"
      ])
    );
  });
});

describe("palette", () => {
  it("writes the paper and ink as hex for the manifest", () => {
    expect(hexText(APP_IDENTITY.paper)).toBe("#fbf6ea");
    expect(hexText(APP_IDENTITY.ink)).toBe("#251e18");
    expect(hexText({ h: 0, l: 100, s: 0 })).toBe("#ffffff");
  });
});

describe("registration", () => {
  it("registers at the root when enabled", async () => {
    const register = vi.fn(() => Promise.resolve({}));
    expect(await registerWorker({ serviceWorker: { register } }, true)).toBe(true);
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/", updateViaCache: "none" });
  });
  it("does not register in dev or without support, and survives a failure", async () => {
    const register = vi.fn(() => Promise.resolve({}));
    expect(await registerWorker({ serviceWorker: { register } }, false)).toBe(false);
    expect(register).not.toHaveBeenCalled();
    expect(await registerWorker({}, true)).toBe(false);
    expect(await registerWorker({ serviceWorker: { register: () => Promise.reject(new Error("no")) } }, true)).toBe(
      false
    );
  });
});

describe("update note", () => {
  const storage = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        data.set(k, v);
      }
    };
  };
  it("shows once after a release, never on the first visit or the same build", () => {
    const s = storage();
    expect(updatedSinceLastVisit(s, "aaa")).toBe(false);
    expect(updatedSinceLastVisit(s, "aaa")).toBe(false);
    expect(updatedSinceLastVisit(s, "bbb")).toBe(true);
    expect(updatedSinceLastVisit(s, "bbb")).toBe(false);
  });
  it("ignores a page with no build stamp", () => {
    expect(updatedSinceLastVisit(storage(), null)).toBe(false);
    expect(updatedSinceLastVisit(storage(), "")).toBe(false);
  });
});

describe("build plugin", () => {
  it("emits the manifest and a worker that precaches the entry", () => {
    const plugin = pwaPlugin();
    const emitted: { fileName: string; source: string }[] = [];
    const bundle = {
      "assets/index-AAAAAAAA.js": {
        fileName: "assets/index-AAAAAAAA.js",
        imports: ["assets/vendor-BBBBBBBB.js"],
        isEntry: true,
        type: "chunk",
        viteMetadata: { importedCss: new Set(["assets/index-CCCCCCCC.css"]) }
      },
      "assets/lazy-DDDDDDDD.js": { fileName: "assets/lazy-DDDDDDDD.js", imports: [], isEntry: false, type: "chunk" },
      "assets/song-EEEEEEEE.ogg": { type: "asset" },
      "assets/index-AAAAAAAA.js.map": { type: "asset" }
    };
    const generate = plugin.generateBundle as unknown as (
      this: { emitFile: (f: { fileName: string; source: string }) => void },
      o: unknown,
      b: unknown
    ) => void;
    generate.call(
      {
        emitFile: (file) => {
          emitted.push(file);
        }
      },
      {},
      bundle
    );
    const worker = emitted.find((file) => file.fileName === "sw.js")?.source ?? "";
    expect(emitted.map((file) => file.fileName).sort()).toEqual(["manifest.webmanifest", "sw.js"]);
    expect(worker).toContain("/assets/lazy-DDDDDDDD.js");
    expect(worker).not.toContain("song-");
    expect(worker).not.toContain("index-AAAAAAAA.js.map");
  });
  it("emits the kill switch under PWA_KILL=1, and names the cache after the commit", () => {
    const run = (env: Record<string, string>): string => {
      for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
      const emitted: { fileName: string; source: string }[] = [];
      (
        pwaPlugin().generateBundle as unknown as (
          this: { emitFile: (f: { fileName: string; source: string }) => void },
          o: unknown,
          b: unknown
        ) => void
      ).call(
        {
          emitFile: (f) => {
            emitted.push(f);
          }
        },
        {},
        {}
      );
      vi.unstubAllEnvs();
      return emitted.find((f) => f.fileName === "sw.js")?.source ?? "";
    };
    expect(run({ BUILD_COMMIT: "0123456789abcdef0123" })).toContain('"sd-0123456789ab"');
    expect(run({ PWA_KILL: "1" })).toContain("unregister");
  });
  it("serves the manifest in dev and tags the page", () => {
    const plugin = pwaPlugin();
    const page = (plugin.transformIndexHtml as (html: string) => { html: string; tags: unknown[] })(
      "<head><title>Old</title></head>"
    );
    expect(page.tags.length).toBeGreaterThan(5);
    expect(page.html).toBe("<head><title>Spirit of Hegemony</title></head>"); // wording-ok: author or tool message, fixture or id, not player wording
    let handler:
      | ((req: unknown, res: { end: (s: string) => void; setHeader: (a: string, b: string) => void }) => void)
      | undefined;
    (plugin.configureServer as unknown as (s: unknown) => void)({
      middlewares: {
        use: (_path: string, h: typeof handler) => {
          handler = h;
        }
      }
    });
    let body = "";
    handler?.(
      {},
      {
        end: (s) => {
          body = s;
        },
        setHeader: () => undefined
      }
    );
    expect(JSON.parse(body)).toMatchObject({ short_name: "Hegemony" });
  });
});
