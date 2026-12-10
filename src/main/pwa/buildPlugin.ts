import { createHash } from "node:crypto";
import type { Plugin } from "vite";
import { APP_IDENTITY } from "./identity.ts";
import { headTags, ICONS, APPLE_TOUCH_ICON, MANIFEST_PATH, webManifest, WORKER_PATH } from "./manifest.ts";
import { killSwitchSource, workerSource } from "./worker.ts";

/** Files the browser never needs to precache: maps for debugging, and the music (large, streamed by range). */
const skipped = /\.(map|ogg|m4a|mp3)$/u;

/**
 * Makes the app installable: head tags and the manifest from the one name constant, and the
 * service worker written beside the page at build time (never in dev, where a worker would
 * serve stale modules). The worker's version is the commit when CI sets BUILD_COMMIT, else a
 * hash of the built files, so a local rebuild still replaces the cache.
 */
export function pwaPlugin(): Plugin {
  const manifestText = JSON.stringify(webManifest(), null, 2);
  return {
    name: "spanish-diplomacy-pwa",
    // The tab's title is the app's name too, from the one constant.
    transformIndexHtml: (html: string) => ({
      html: html.replace(/<title>[^<]*<\/title>/u, `<title>${APP_IDENTITY.name}</title>`),
      tags: headTags().map(({ attrs, tag }) => ({ attrs: { ...attrs }, injectTo: "head" as const, tag }))
    }),
    configureServer(server) {
      server.middlewares.use(MANIFEST_PATH, (_request, response) => {
        response.setHeader("Content-Type", "application/manifest+json");
        response.end(manifestText);
      });
    },
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle)
        .filter((name) => !skipped.test(name))
        .sort();
      const entry = Object.values(bundle).find((item) => item.type === "chunk" && item.isEntry);
      const entryFiles =
        entry === undefined || entry.type !== "chunk"
          ? []
          : [entry.fileName, ...entry.imports, ...(entry.viteMetadata?.importedCss ?? [])];
      const own = ["/", "/index.html", MANIFEST_PATH, APPLE_TOUCH_ICON, ...ICONS.map((icon) => icon.src)];
      const shell = [...own, ...entryFiles.map((name) => `/${name}`)];
      const warm = built
        .map((name) => `/${name}`)
        .filter((url) => !shell.includes(url) && !url.endsWith("/index.html"));
      const commit = process.env["BUILD_COMMIT"];
      const hash = createHash("sha256")
        .update(JSON.stringify(Object.keys(bundle).sort()))
        .update(manifestText)
        .digest("hex")
        .slice(0, 12);
      const version = commit === undefined || commit === "" ? hash : commit.slice(0, 12);
      this.emitFile({ fileName: MANIFEST_PATH.slice(1), source: manifestText, type: "asset" });
      // PWA_KILL=1 ships the no-op worker that removes the caches and itself (see worker.ts).
      const source = process.env["PWA_KILL"] === "1" ? killSwitchSource() : workerSource({ shell, version, warm });
      this.emitFile({ fileName: WORKER_PATH.slice(1), source, type: "asset" });
    }
  };
}
