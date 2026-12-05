# The installable app (`src/main/pwa`)

- `identity.ts`: the app's name and palette, in one place.
- `manifest.ts`: the manifest and head tags (colours as hex, derived from the palette).
- `worker.ts`: the service worker text, written to `/sw.js` by `buildPlugin.ts`.
- `installState.ts`, `installStore.ts`, `InstallButton.tsx`, `IosInstallSheet.tsx`: the Install button.

## Kill switch

If a worker ships broken: build with `PWA_KILL=1` (for example `PWA_KILL=1 npm run build`), then
publish. `/sw.js` becomes a no-op worker that takes over at once, deletes every `sd-*` cache and
unregisters itself, so the site works as a plain website. Browsers re-fetch `/sw.js` on every
launch (it is served `no-cache`), so players recover on their next visit. Build again without the
flag to restore offline play.

## The cache name

The worker's cache is `sd-<first 12 characters of BUILD_COMMIT>` (a hash of the build's files when
there is no commit). `sw.js` holds that string, so the dye test can check it.
