# Milestone 4 Revision 1: era audit of Europe 1805

Workstream `theme`, for the screen workers (`shell`, `orders`, `report`, `words`). U-35: a scenario without aircraft, trucks, rail or sea moves never shows them or their words, and era words come from data.

What 1805's data contains, from `scenarioFeatures` (`src/main/presentation/features.ts`):

| | Spain 1936 | Europe 1805 |
|---|---|---|
| `aircraft` | yes | **no**, though `rules.air` is `missions` (its generals need the module) |
| `trucks` | yes | **no** |
| `rail` | yes | **no** (no rail rule, no lines, no `linkProjects`, no sub-territory may build rail) |
| `sea` | yes | yes (90 sea lanes) |
| `generals`, `buildings`, `development` | yes | yes |
| `moveModes` | March, Motor, Rail, Sea | March, **Ride**, Sail |

**Motor exists in 1805.** An all-mounted army (cavalry, horse artillery) has an allowance of 2, so the engine gives it the `march` route shape, mode `motor` (`src/test/features.test.ts`: d'Hautpoul's cuirassiers reach Swabia by `motor`). The engine's id stays `motor`; players must see the scenario's word, `moveModeName(scenario, "motor")`, which is "Ride" in 1805. Resources are "Funds" and "Manpower" in both scenarios, from data.

Line numbers are on `m4r1` at `ab32f0d`.

## Shows in 1805 today and must not

| Where | What 1805 shows | Hide or name with |
|---|---|---|
| `presentation/moveModes.ts:16` (`cardModes`), `:18` (`modeNames`), `presentation/muster.ts:449` (`modeLabel`) | Invade and Reinforce cards always show March, **Motor** and **Rail** chips; Rail is greyed with a rail reason | `scenarioFeatures(s).moveModes` for which chips exist; `moveModeName` for their words |
| `presentation/refusals.ts:50-59` (`motor-*` codes) | "**Motor** needs trucks for every unit.", "Motor reaches at most 2 territories.", "Motor can't cross the ... pass." An infantry army in 1805 gets `motor-needs-trucks` for any territory two steps away (`engine/network/reach.ts:86`) | `moveModeName(s, "motor")`; with `trucks` false the rule is "every unit mounted", not "trucks" |
| `presentation/muster.ts:243` | "Motor needs trucks for every unit on foot, or cavalry, and dry roads." | as above |
| `presentation/musterFit.ts:54`, `:75` | "By Motor, their trucks must carry every unit on foot."; "Motor needs trucks for every unit on foot ..." | as above |
| `presentation/movement.ts:97-104` (`transportText`), `screens/movement/ArmyLeaving.tsx:15` | Every 1805 army on foot reads "**no trucks**", beside a truck icon | `trucks` false: say nothing about transport (or "all mounted"), no truck icon |
| `audio/cues.ts:35` (`modeCues`) | A cavalry ride plays the **truck** engine sound | `trucks` false: the march cue for `motor` |
| `presentation/siteCard.ts:76`, `screens/pane/build/SiteCard.tsx:78` | Every place card shows a **Rail** row with 0 of 1 pips (1805 has an `improvements.rail` block because the schema requires one) | `rail` |
| `presentation/mapLayers.ts:13` (`rail` layer), `:29-30` (preset notes), `map/layers/LayersToolbar.tsx` | The **Rail** layer switch and "Rail, roads and mountain passes" in Logistics | `rail`: leave the layer out of `layerIds` and the notes |
| `screens/report/groups.ts:51` | Transit moves are grouped as "By **rail** and sea" | build the label from `moveModes` present (1805: "By sea", or the ride) |
| `screens/pane/ProductionTab.tsx:56` | "A **raid** on a sub-territory cuts its yield for a turn." | `aircraft` |
| `presentation/odds.ts:171` | "**Barricades** (city held)" | era word: plain "City held", or a scenario word |
| `presentation/outcomeText.ts:121` | "**Trenches** and barricades now cover the approaches to {city}." | an era-neutral variant ("Works now cover ...") |

## Not era words, but scenario words or jargon in code

| Where | Text | Fix |
|---|---|---|
| `presentation/replenish.ts:34`, `presentation/refusals.ts:169`, `presentation/feedback.ts:113` | "Funds or Manpower" written in code | name `scenario.resources` |
| `screens/BattleBasics.tsx:27`, `screens/report/BattleRoll.tsx:23` | "Battles roll a **d20**", "the ... column of the **d20** table" | text audit: "a twenty-sided die", or drop |
| `presentation/mapLayers.ts:15`, `:29`, `screens/pane/ProductionTab.tsx:56` | "Sub-territories" | "district" (U-24). 1805 has no word of its own; "district" fits it. No data field needed |

## The colour scheme of the whole UI

The theme sets the eight variables of contract 2.5 on the document root while a game is on screen (`src/main/display.ts`). Colours written as literals do not follow it. For workstream `shell`, which owns `styles/**`:

- About 230 colour literals in 23 stylesheets: `_map.scss` 23, `_shell.scss` 22, `_pane.scss` 20, `_report.scss` 16, `_controls.scss` 16, `_layers.scss` 15, `_odds.scss`, `_movement.scss` and `_counters.scss` 11 each, then fewer.
- They include 70 of `rgb(36 29 24 / a)` (ink with alpha), 18 of `rgb(251 246 234 / a)` (paper with alpha), `#fffdf7` 3 times (one on `select` in `_base.scss`), `#fbf0dc` on `.inline-feedback` in `_base.scss`, and `--route-halo` in `_base.scss`. Use `color-mix(in srgb, var(--ink) N%, transparent)` and the paper variables.
- 16 literals in components: `map/RouteLayer.tsx:141,175,181-185` and `map/WorksBadge.tsx:13-22` (`#241d18`, `#fffaf0`), `map/markup.ts:72`, `#5b4d40` in `screens/ResultPanels.tsx:82`, `map/MapLegend.tsx:67` and `screens/report/BattleSides.tsx:31`, and `#d8c59d` in `map/VectorLayer.tsx:141` and `map/layers/SubTerritoryLayer.tsx:56`.
- Not themed by design: `--focus`, `--route`, the golds, `--bounce`, `--disband` and `--success`. They carry meaning, not period.

## Already follow the data (no change)

- Map legend rail and aircraft entries: `map/MapLegend.tsx:37`, `:42`.
- The report's air group, and the air battle card: shown only when there are air outcomes.
- Build lists: rail and port improvements come from `buildable`, link works from `linkProjects`, and building effects from data.
- Weather: grounded aircraft come from `effects`, which 1805's rain does not have.
- The engine's rail reasons, gated on `linkModifiers.rail` (`engine/network/reach.ts:94`).

## 1805 data

- Added: `theme.ui` (laid paper, iron-gall ink, Empire green) and `movement.modeNames` (March, Ride, Sail).
- Nothing else is plainly wrong for the era:
  - The `air` block stays: generals' deaths read `generalDeathRoll`.
  - `improvements.rail` stays: the schema requires it, and no place may build it.
  - Unit `symbol` codes (heavy cavalry `armour`, guard `security`) are NATO function ids that reach no player.
  - "Funds" and "Manpower" are left for the owner to rename if he wishes.
