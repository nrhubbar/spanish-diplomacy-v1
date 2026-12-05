# Starting diplomacy: Europe 1805 (and Spain 1936)

Milestone 5 Revision 1 attempt 2, card `start-diplomacy` (item 7 of "Battles with several sides", owner answer B1). Data: `diplomacy.start` in `src/scenarios/third-coalition-1805/scenario.json` and `src/scenarios/spanish-civil-war-1936/scenario.json`. Schema: `src/main/scenarios/schema/diplomacyStartSchema.ts`. Engine: `src/main/engine/diplomacy/start.ts`.

## The rule for 1805: what was in force on 1 September 1805

The scenario starts on 1 September 1805 (`snapshotLabel`; the calendar's turn 1 is early September). One rule decides every row: **a war or treaty is in the start if it was in force on 1 September 1805.** Anything signed or begun later, even within turn 1, is left to play, and is listed below so a player can do it.

"At war" means a formal state of war (or, for Serbia, open war with the Sultan's army). A coalition treaty is not a declaration of war. On 1 September Austria, Russia and Sweden were allied against France and arming, but none was yet at war with it.

"Confirmed" means a web reference checked during this card (December 2026) states the fact. "Not confirmed" means the books cited are the standard accounts, but no reference could be checked online.

## Wars on turn 1

| War | Since | Source | Checked |
|---|---|---|---|
| United Kingdom and France | 18 May 1803 (Britain declared war; the Peace of Amiens ended) | Wikipedia, War of the Third Coalition; Glover, Britain at Bay | Confirmed |
| United Kingdom and Batavian Republic | 18 May 1803 (the war resumed with France's Batavian ally) | Wikipedia, Batavian Republic | Confirmed |
| United Kingdom and Spain | 12 or 14 December 1804 (Spain declared war after the British seized its treasure frigates off Cape Santa Maria, 5 October 1804) | Wikipedia, Action of 5 October 1804; Esdaile, The Peninsular War, ch. 1 | Confirmed (sources differ on the day) |
| Ottoman Empire and Serbian Rising | February 1804 rising; on 18 August 1805 the Serbs beat the Sultan's regular army at Ivankovac, and the Sultan declared a holy war | Wikipedia, First Serbian Uprising; Battle of Ivankovac | Confirmed. A rising, not a war between states |

## Treaties in force on turn 1

Every treaty counts as signed before turn 1, so it is in force on turn 1. It ends at its `endTurn`, which the game caps at 15 turns (mid-April 1806). After that the sides renew it in play.

| Treaty (id) | Sides | Clauses in the game | History | Source | Checked |
|---|---|---|---|---|---|
| Third Coalition (`third-coalition`) | United Kingdom, Russia, Austria | Coalition pact of the three. Passage for Russia through Austrian Galicia, Moravia and Austria. Ends turn 15. | The Anglo-Russian treaty of Saint Petersburg, 11 April 1805, ratified 16 July. Austria joined on 9 August 1805. The agreed Russian march ran through Galicia, Moravia and Upper Austria to Braunau. | Wikipedia, Treaty of Saint Petersburg (1805) and War of the Third Coalition; Duffy, Austerlitz 1805; Schroeder, Transformation of European Politics, ch. 5 | Treaty and accession confirmed. The march route is confirmed; the date of the Austro-Russian march convention (July 1805) is not. |
| British subsidies (`british-subsidies`) | United Kingdom, Russia, Austria | Subsidy of 1 Funds a turn from Britain to Russia, and 1 to Austria. Ends turn 10. | British money for the coalition armies under the 1805 treaty. | Wikipedia, Treaty of Saint Petersburg (1805); Schroeder | Subsidies confirmed. The sums (£1.25 million a year per 100,000 men) are not confirmed online. |
| Anglo-Swedish convention (`anglo-swedish-convention`) | United Kingdom, Sweden | Subsidy of 1 Funds a turn from Britain to Sweden. Passage for Britain in Swedish Pomerania. Ends turn 15. | December 1804: Sweden let Britain use Swedish Pomerania as a base against France, in exchange for payments. | Wikipedia, War of the Third Coalition ("December 1804 when Sweden entered into an alliance with the United Kingdom"); Franco-Swedish War | Confirmed. The exact day (3 December 1804) is not. |
| Russo-Ottoman alliance (`russo-ottoman-alliance`) | Russia, Ottoman Empire | Plain non-aggression. Ends turn 15. | The defensive alliance of 3 January 1799, signed for eight years. It was renewed on 23 September 1805, but the Sultan never ratified the renewal. | Wikipedia, Russo-Ottoman alliance | Treaty and renewal confirmed. The eight-year term is in one source only. |
| French alliance (`french-alliance`) | France, Spain, Batavian Republic | Coalition pact of the three. Passage for France in Holland. Ends turn 15. | Spain: the Second Treaty of San Ildefonso, 1796, an offensive and defensive alliance. Batavian Republic: the Treaty of The Hague, 1795, an offensive and defensive alliance, with a French army in the Republic (35,000 French and Batavian troops under the 1803 convention). | Wikipedia, Anglo-Spanish War (1796-1808) and Batavian Republic; Esdaile; Schroeder | Confirmed. A Franco-Spanish naval convention of January 1805 is not confirmed and is not used. |
| Bogenhausen (`bogenhausen`) | France, Bavaria | Defensive pact, public (see below). Ends turn 15. | The secret treaty of 25 August 1805. Bavaria would support France in any war; France would protect Bavaria against Austria with 110,000 men. | Wikipedia, Treaty of Bogenhausen; München Wiki "Geheimvertrag von Bogenhausen"; Chandler | Treaty and secrecy confirmed. Ratification dates are not. |
| Methuen treaty (`methuen-treaty`) | United Kingdom, Portugal | Trade agreement. Ends turn 15. | The commercial treaty of 27 December 1703 (English cloth for Portuguese wine), still the frame of Anglo-Portuguese trade in 1805. | Wikipedia, Methuen Treaty; Esdaile | Signing confirmed. That it was in force in 1805 is not stated in the reference (standard accounts give 1836 as its end). |

## Where the game simplifies

- **Small subsidies.** The gift cap (`giftCap.turnsOfIncome: 1`) counts every turn of a subsidy against one turn of the payer's income. Britain's is 21 Funds, so its starting subsidies are 1 Funds a turn: two of them over 10 turns in one treaty (20), and one over 15 turns in another (15). Each starting treaty is judged on its own, as if signed on its own turn, as the real ones were. A turn's British gold is token money; the trust each paid turn earns, and the goals that need the subsidy, matter more. Austria's subsidy treaty ends on turn 10, after Pressburg (26 December 1805, turn 8).
- **One French pact, not two.** Spain's and the Batavian Republic's alliances with France are one coalition pact, not two bilateral ones. A side may be in 4 pacts at once. France starts in 2 (this one and Bogenhausen), so it has room for the peace pacts with Austria and Russia that its goal needs.
- **The Russo-Ottoman alliance is plain non-aggression.** A defensive pact would bind Russia to attack whoever attacked the Ottomans, including the Serbs it backed.
- **Coalition, not defensive, for the Third Coalition and the French alliance.** These were offensive alliances. The game's coalition pact means no attacks on each other and shared sight, with no duty to answer an attack within two turns.
- **Passage stands for the armies one side kept or marched through another's ground:** the Russian march through Austria, the French army in Holland, the British base in Swedish Pomerania.
- **Starting treaties are public, Bogenhausen included.** The scenario file ships to every player, and starting pact ids are plain hashes of the treaty id (there is no game entropy before turn 1), so a secret starting clause could not stay secret. The loader refuses `secret` in `diplomacy.start`. Bogenhausen was secret in 1805; here every side sees it from turn 1.

## Left to play (after 1 September 1805)

| Event | Date | Source | Checked |
|---|---|---|---|
| Austria invades Bavaria (war with Bavaria and France) | 7 or 8 September 1805 | Napoleon.org, Max I of Bavaria; Chandler | Confirmed (sources differ on the day) |
| Württemberg and Baden ally with France | September to October 1805 (Wikipedia gives 5 September for Württemberg; Baden's treaty is dated to September; Napoleon was at Ludwigsburg on 2 October) | Wikipedia, War of the Third Coalition; Napoleon.org | Dates not confirmed: sources differ |
| Naples joins the coalition, then signs neutrality with France | 10 or 11 September, and 21 September 1805 | Wikipedia, War of the Third Coalition (11 September) | Accession confirmed; the neutrality date is not |
| Sweden's full accession, and its war on France | 9 August or 3 October 1805 (sources differ); war on 31 October 1805 | Wikipedia, Franco-Swedish War; Treaty of Saint Petersburg (1805) | Confirmed, with the accession date disputed. If 9 August is right, Sweden belongs in the starting coalition: a question for the owner |
| Russia and France at war | No declaration. Relations had been broken since 1804, and the armies met in November 1805 | Schroeder | Not confirmed |
| Prussia: neutral, then the treaty of Potsdam with Russia | 3 November 1805 | Wikipedia, War of the Third Coalition ("Prussia remained neutral") | Neutrality confirmed |

Not modelled: the Anglo-Ottoman alliance of January 1799 (its term is not confirmed); Portugal's neutrality payments to France (the 19 March 1804 convention: 16 million francs, 1 million a month from December 1803, so paid off by spring 1805); French garrisons in the Apulian ports of Naples (an occupation, not a treaty Naples kept by choice); Sardinia's quarrel with France (no formal war; it is a rivalry in `trust.rivals`).

## Goals

- **No `ends: true` goal holds at the start.** The loader's L9 check reads the board with the starting treaties. France needs 18 territories, the UK peace with France, Russia 17 territories, Prussia 11, and Austria 2 of Lombardy, Bavaria, Franconia and Swabia.
- **Two hold-out goals now hold from turn 1** (both `ends: false`, so neither ends the game):
  - Sweden: Finland and Swedish Pomerania, plus a subsidy treaty with the UK.
  - Portugal: its two territories, plus a trade agreement with the UK.

  Both goals name the historical treaty. Each side must keep its land and renew the treaty before it lapses on turn 15, because the game ends on turn 40. These are hold-out goals, so that reads as intended.
- **Goals that name a treaty still make sense.**
  - Spain's "non-aggression with France" and Bavaria's "non-aggression with France" are met by the starting pacts. Both sides still need a gain in ground.
  - Russia's "subsidy treaty with the UK" is met until turn 10.
  - The Batavian Republic's "trade agreement with France" and Naples' "subsidy with the UK" still need a treaty in play.
  - Württemberg and Baden's "non-aggression with France" needs the alliance it signed in September 1805.
  - **The UK's goal.** It needs three trade agreements in force at once: with Russia, with Austria, and with Naples or Sardinia. The owner raised Europe's `trade.maxPerFaction` from 2 to 3 so it can be met (Spain keeps 2). The starting Methuen treaty takes one of the UK's three slots until it lapses after turn 15. So while it stands, the UK can hold two more (Russia and Austria), and the third (Naples or Sardinia) needs Methuen to lapse unrenewed. Treaties in this game cannot be ended early. The game runs to turn 40, so that leaves 25 turns. Portugal's hold-out goal needs a UK trade agreement, so the UK cannot meet its own goal and keep Portugal's trade at the same time. That is a choice for the UK to make, not a dead end.

## Spain 1936

Every pair of sides starts formally at war: the Republic with each insurgent command (history since 17 and 18 July 1936; Thomas, Beevor), and, by the owner's rule (B1), the two commands with each other. That last one is not history: the commands fought on the same side. In this game they fight as separate armies until they sign a pact, which is the peace between them. There are no starting treaties.

What it changes:
- The commands' trust in each other stays 60. War gives them stance -1 toward each other. A promise broken to one command now raises the other's trust in the breaker, instead of leaving it unchanged.
- The computer players used to choose treaty partners only among sides not at war. With everyone at war they would never draft again. They now also turn to a side at war, but offer it only a peace: a draft whose one clause is a new non-aggression pact between the two, with nothing bundled (no subsidy, payment or ground) and never as an ultimatum. Any other draft to a side at war is never offered. The scorer already charged war (`warPenalty`) on any other kind.
