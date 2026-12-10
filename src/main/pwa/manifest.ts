import { APP_IDENTITY, hexText } from "./identity.ts";

export const MANIFEST_PATH = "/manifest.webmanifest";
export const WORKER_PATH = "/sw.js";

/** Icon files under `public/icons/` (made by `scripts/build-icons.mjs` from `icon.svg`). */
export const ICONS = [
  { purpose: "any", sizes: "192x192", src: "/icons/icon-192.png", type: "image/png" },
  { purpose: "any", sizes: "512x512", src: "/icons/icon-512.png", type: "image/png" },
  { purpose: "maskable", sizes: "512x512", src: "/icons/icon-maskable-512.png", type: "image/png" }
] as const;
export const APPLE_TOUCH_ICON = "/icons/apple-touch-icon.png";

/** The web app manifest. `start_url` is the site root, where the hash router starts at the Start screen. */
export function webManifest(): Record<string, unknown> {
  return {
    background_color: hexText(APP_IDENTITY.paper),
    description: APP_IDENTITY.description,
    display: "standalone",
    icons: ICONS,
    id: "/",
    name: APP_IDENTITY.name,
    orientation: "any",
    scope: "/",
    short_name: APP_IDENTITY.shortName,
    start_url: "/",
    theme_color: hexText(APP_IDENTITY.ink)
  };
}

/** What the page's head carries so a browser finds the manifest and iOS runs the app full screen. */
export function headTags(): readonly {
  readonly tag: "link" | "meta";
  readonly attrs: Readonly<Record<string, string>>;
}[] {
  return [
    { tag: "link", attrs: { href: MANIFEST_PATH, rel: "manifest" } },
    { tag: "meta", attrs: { content: hexText(APP_IDENTITY.ink), name: "theme-color" } },
    { tag: "link", attrs: { href: APPLE_TOUCH_ICON, rel: "apple-touch-icon" } },
    { tag: "meta", attrs: { content: "yes", name: "mobile-web-app-capable" } },
    { tag: "meta", attrs: { content: "yes", name: "apple-mobile-web-app-capable" } },
    { tag: "meta", attrs: { content: "default", name: "apple-mobile-web-app-status-bar-style" } },
    { tag: "meta", attrs: { content: APP_IDENTITY.shortName, name: "apple-mobile-web-app-title" } }
  ];
}
