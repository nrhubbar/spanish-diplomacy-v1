# Diplomacy data: the `diplomacy` block of both scenarios

Milestone 5 Revision 1, card `diplomacy-data`. Files: the `diplomacy` block in `src/scenarios/spanish-civil-war-1936/scenario.json` and `src/scenarios/third-coalition-1805/scenario.json`; tests in `src/test/diplomacy/content/`. Sources: `milestone-5-initial-proposal.md` (cited "proposal"), `price-table.md`. **PROPOSED** marks a number no source gives; each has one line of reasoning.

## 1. Clauses, trade and gift cap (both scenarios)

- **All eleven clauses are allowed in both.** The proposal's own examples for the three-faction game need `act-for-me` ("the Republic paying the South to hit the North's flank") and `leave-pact`; `open-books` costs nothing to keep. Nothing is switched off. `give-item` hands over a finished item of the Manifest: there is no list of tradeable ids in the `diplomacy` block (the field `tradeableItems` is gone), tradeable means `kind: "common"` with `tradeable: true` in the `manifest` block (Spain 1936: six items; Europe 1805: four of the six shared ones that are flagged), and the loader refuses a tradeable item that grants stock, units or buildings. The giver keeps the item; the receiver gets it finished (marked traded, with its giver) at the training step, so its effects stand from the next turn; requirements are not asked of the receiver, but an item it has or is closed from is refused.
- **Gift cap: 1 turn of the giver's income** (proposal, "Guards for a three-player game"). `turnsOfIncome` is a whole number, so 1 is also the smallest.
- **Trade:** link `border-or-port`, resource `funds`, at most 2 agreements per faction in Spain (proposal); 3 in Europe (owner, Milestone 5 Revision 1), so Britain's goal of three agreements can be met. Spain 15% of the smaller partner's Funds income (proposal). Europe **PROPOSED 20%**: with 15% a partner under 6.7 Funds income gains nothing after rounding down, and 14 of the 22 sides are below that; at 20% the gain starts at 5 Funds.

## 2. Limits

Schema maxima: treaties per side 6, parties 8, clauses 8, passage territories 6, open drafts 3, drafts naming one side 6, draft bytes 2000, treaty bytes 6000, attached orders 16, pacts 32, lifetime 99. All values are **PROPOSED**.

| Limit | Spain (3 sides) | Europe (22 sides) | Reason |
|---|---|---|---|
| maxAmount | 30 | 60 | Under the largest starting treasury (40 and 80): no single clause moves a whole treasury |
| maxLifetime | 10 | 15 | A third and a half of the 30-turn game; longer pacts are renewed, so notice and trust stay live |
| maxClauses | 5 | 8 | Spain has few things to trade; Europe is at the schema maximum |
| maxParties | 3 | 8 | Spain: all sides (the loader refuses more than the faction count); Europe: the schema maximum, for coalitions |
| maxPassageTerritories | 3 | 6 | Spain has 18 territories; Europe has 105 |
| maxTreatiesPerSide | 3 | 6 | Spain has two possible partners |
| maxTreatyBytes | 2500 | 4500 | Under the 6000 maximum so the 22-side worst case leaves room (section 5) |
| maxOpenDrafts | 2 | 3 | Per author; Spain one per partner |
| maxDraftsNamingSide | 3 | 6 | Stops one side being buried in drafts |
| maxDraftBytes | 1200 | 1500 | Same reason as treaty bytes |
| maxPacts | 2 | 4 | Spain: one three-way pact and one pair; Europe is at the lowered maximum of 4 the coordinator announced |
| maxAttachedOrders | 3 | 8 | An ultimatum's orders are moves into one front; Spain's armies are small |
| trust.keepEntries | 40 | 60 | Public ledger lines; 60 is the size the engine's ledger test uses (maximum announced: 100) |

## 3. Trust numbers (both scenarios)

| Number | Value | Source |
|---|---|---|
| base | 50 | Proposal: "Each turn moves 1 toward 50" |
| drift | 1 | Same |
| kept | +2 a turn, cap 90 | Proposal trust table |
| carriedOut | 10 | Proposal |
| notice | 5, noticeTurns 1 | Proposal ("ending a pact with notice -5", "a turn's notice") |
| broke | victim 40, others 15 (times stance) | Proposal |
| defenceTurns | 2 | Proposal, pact table ("within 2 turns") |
| wary | 20 | Proposal ("at 20 or below, a computer player refuses promises") |
| ultimatum | 10 | **PROPOSED**: a quarter of a broken promise to the victim; a threat costs trust, a broken word costs more |

The schema has no separate war number (a war adds a ledger line with change 0) and no bystander number: the bystander share is `broke.others` times stance. Stance is read from wars, rivals and public pacts. All trust numbers are sized for at most +2 a turn per pair from public pacts (coordinator note).

## 4. Start values

Symmetric both ways (the schema takes each direction as its own entry, so each pair is two entries). Anything not listed is 50. Drift moves every pair 1 a turn toward 50, so a start value fades over about 30 turns unless events renew it. Starting wars and treaties are scenario data too since Milestone 5 Revision 1 attempt 2 (`diplomacy.start`, see `start-diplomacy-1805.md`): allies now also start in their historical pacts, and enemies at war.

### Spain 1936
| Pair | Value | Reason |
|---|---|---|
| North, South | 60 | Proposal table: the commands rose together |
| Republic, North | 35 | Proposal table; also the pacts-trust developer's note |
| Republic, South | 35 | Same |

Rivals: Republic with North, Republic with South. A command that breaks its word to the other earns the Republic 15 points of trust in it (a rival of the victim); the commands have no stance against each other until a public pact.

### Europe 1805
Pairs listed once (both directions are written). Reasoning is in one line per group.

| Group | Pairs and values | Reason |
|---|---|---|
| Coalition | UK-Russia 70, Russia-Austria 70, UK-Austria 65, UK-Sweden 65, Russia-Sweden 65, Austria-Sweden 55, UK-Naples 55, Russia-Naples 60, Austria-Naples 55 | Anglo-Russian and Russo-Austrian treaties of 1804-05; Sweden joined by subsidy treaty with Britain and alliance with Russia; Naples tied to Austria by dynasty and to Russia by the 1805 convention |
| French camp | France-Spain 70, France-Batavia 70, France-Bavaria 65, France-Swabian 65, Bavaria-Swabian 60, Spain-Batavia 55 | Subsidy treaty with Spain (1803), the Batavian client state, Bavaria's and Württemberg and Baden's alliances (Aug-Sep 1805) |
| Britain at war | UK-France 15, UK-Spain 20, UK-Batavia 20 | At war since 1803 (France, Batavia) and Dec 1804 (Spain) |
| Camp against camp | Russia-France 30, Austria-France 25, Sweden-France 25, Naples-France 30, Austria-Bavaria 20, Austria-Swabian 30, UK-Bavaria 30, Russia-Bavaria 30, Sweden-Bavaria 35, Sweden-Swabian 35, Naples-Bavaria 40, Naples-Swabian 40, Naples-Batavia 40, Naples-Spain 45, Russia-Spain 30, Austria-Spain 35, UK-Swabian 35, Russia-Swabian 35, Sweden-Spain 40, Sweden-Batavia 35, Russia-Batavia 35, Austria-Batavia 35 | Opposing camps, from cool (Naples, forced to neutrality in Sep 1805) to hostile (Austria and Bavaria, old rivals) |
| Prussia (wavering) | Prussia-Russia 55, Prussia-France 45, Prussia-Austria 40, Prussia-UK 40, Prussia-Saxony 60, Prussia-Hesse 55, Prussia-Denmark 55 | Within 10 of 50 on the great powers; closer to its northern neutrality line |
| Ottomans, Serbia | Ottoman-France 55, Ottoman-Russia 35, Ottoman-Austria 35, Ottoman-Serbia 15, Serbia-Russia 65, Serbia-Austria 40, Ottoman-Barbary 60 | France the traditional friend; Russia and Austria the traditional rivals (a defensive treaty with Russia was renewed in 1805, so only cool); the rising of 1804 against the Porte; the regencies are nominal vassals |
| Portugal | Portugal-UK 75, Portugal-France 25, Portugal-Spain 40 | The oldest alliance (1373, 1703); French pressure for neutrality payments; the war of 1801 with Spain |
| Denmark | Denmark-Russia 55, Denmark-UK 35, Denmark-Sweden 40 | Dynastic and armed neutrality ties; Copenhagen 1801; old Scandinavian rivalry |
| Hesse, Saxony | Hesse-UK 60, Hesse-France 40 | Subsidy troops for Britain; neutral under the Prussian line |
| Switzerland | Switzerland-France 55, Switzerland-Austria 45 | French-made Mediation of 1803 |
| Papacy | Papal-France 55, Papal-Austria 55, Papal-Spain 55, Papal-Portugal 55, Papal-UK 40 | Concordat of 1801, Catholic courts |
| Sardinia | Sardinia-France 10, Sardinia-UK 65, Sardinia-Russia 60 | Piedmont annexed by France in 1802; the court in exile protected by Britain |
| Barbary, Morocco | Barbary-UK 35, Barbary-Spain/Portugal/Naples/Sardinia/Sweden/Denmark/Papal 30, Barbary-France 45, Morocco-UK 55, Morocco-Barbary 55, Morocco-Spain 40, Morocco-Portugal 40 | Corsairs and tribute disputes with the Christian powers; Morocco supplies Gibraltar |

Rivals (stance -1): UK-France, Russia-France, Austria-France, Austria-Bavaria, Ottoman-Russia, Serbia-Ottoman, Sardinia-France, UK-Spain. Each is a standing quarrel older than 1805 or a war already on. Those pairs also start at or below 35.

## 5. Worst-case size

The content test builds the state at every limit: for 22 sides, 66 treaties filling 4500 bytes a side, 66 drafts (3 per author, 1500 bytes), 44 pacts, all 231 war pairs, a ledger with all 462 pairs touched and 60 entries, ten intents a side and 12 items a side: **138 kB** (limit 200 kB). Spain: 12.5 kB.

## 6. What the schema cannot say

- Start pacts and starting wars: now in `diplomacy.start` (`start-diplomacy-1805.md`). The trust starts above were set before it and stay as they are.
- A separate war trust number, and a bystander share (it is `broke.others`).
- Asymmetric starts need two entries (none used).
