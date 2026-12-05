# Europe 1805: Manifest part files

`npm run manifest:build:1805` merges these files into the `manifest` block of `../scenario.json`
(`--check` fails on drift, `--print` shows the block). Never edit the block by hand.

## Files

- `common.json`: `{ branches, items, slots, sources, note }`. The common branch (`common`, ids `common-...`) and the slot defaults. The slot building is `war-ministry`.
- `rivalry-<card letter>.json`: `{ branches, items, sources, note }`. Contested items only: branch `rivalry`, ids `rivalry-...`, `kind: "contested"`. No `factionId`, no plan. The `rivalry` branch is defined once (in `rivalry-a.json`); `branches` may be empty or missing in the others.
- `<faction-id>.json`: `{ factionId, branches, items, plan: { id, items }, sources }`. One per side; `factionId` equals the file name. Item and branch ids start with the faction id. No contested items here.

## Sources

Any file may declare book sources in its own `sources` array: `{ "id": "...", "title": "Author, Title (Publisher, Year)" }` (`url` optional). The assembler collects them from every file, dedupes by id, fails if two files give the same id different text, and appends them to the scenario's own `sources` list, where every `{ "sourceId": ... }` citation of an item resolves. A source may be cited from a file other than the one that declares it. Only cite a work you are sure exists.

## Order and checks

Common, then rivalry files, then sides in the scenario's faction order. The assembler fails on an item whose branch no file defines. The loader checks the rest (references, cycles, chain depth, reachability).
