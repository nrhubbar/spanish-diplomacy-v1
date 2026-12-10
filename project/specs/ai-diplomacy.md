# Computer player diplomacy: the `ai.diplomacy` block of both scenarios

Milestone 5 Revision 1, card `ai-diplomacy`. Files: the `ai.diplomacy` block in `src/scenarios/spanish-civil-war-1936/scenario.json` and `src/scenarios/third-coalition-1805/scenario.json`; code in `src/main/ai/diplomacy/`; tests in `src/test/ai/diplomacy/`. Sources: `milestone-5-initial-proposal.md` ("Computer players"), `diplomacy-data.md` (histories, trust starts), `price-table.md` (clause prices). **PROPOSED** marks a number no source gives. Every number below that is not marked comes from the proposal.

## 1. Shared numbers (both scenarios unless noted)

| Block | Number | Value | Source |
|---|---|---|---|
| scorer | closeCall | 1 | PROPOSED: a score within 1 Funds of zero is decided by the seeded stream (the proposal: ties and close calls) |
| scorer | needBoost | 0.5 | PROPOSED: money given costs up to 1.5 times at full need (the proposal's 1.5 multiplier) |
| scorer | promiseWeight | 0.3 | PROPOSED (price table: 0.1): three times the table's weight so peace between neighbours is worth signing for |
| scorer | patronBonus | 2 | PROPOSED |
| scorer | objectiveWant | 6 | PROPOSED: an objective not listed in `wants` |
| scorer | passageUse | 0.8 | PROPOSED |
| scorer | unitThreat | 0.05 | PROPOSED: Funds a turn per thousand men of a grantee |
| scorer | temptation | 0.2 | PROPOSED: share of a neighbour's income a promise not to attack gives up |
| scorer | pactValue | 1 | PROPOSED: a pact is worth this a turn per other member |
| scorer | visionValue | 0.6 | PROPOSED |
| scorer | warPenalty | 5 | PROPOSED |
| scorer | jointCost | 2 | PROPOSED |
| scorer | actionCost | 0.8 | PROPOSED: per thousand men of the defence it must beat |
| scorer | riskPerBreak, riskCap | 0.15, 0.6 | PROPOSED: each break by a promiser in the public ledger takes 15% of its promises' worth, up to 60% |
| scorer | veto | 100 | PROPOSED: a refusal whatever it pays (wary of a side, gift above the cap, a pact partner to attack) |
| scorer | horizon | 8 | PROPOSED: turns that count for flows |
| leader | margin, full | 0.12, 0.35 | PROPOSED: lead over second place as a share of the victory threshold; the brake begins and reaches full strength |
| leader | gain, coldness, aimed | 1, 8, 4 | PROPOSED: share of the leader's gain marked down; points off any treaty with the leader; bonus for an attack on the leader's ground |
| breaks | trustPrice | 0.018 | PROPOSED: Funds a point of trust is worth per turn of the horizon |
| breaks | horizon | 5 | PROPOSED |
| breaks | earlyTurns, earlyBonus | 6, 10 | The proposal: "rarely before turn 6"; the bonus is PROPOSED |
| breaks | noticeBelow | -2 | PROPOSED |
| breaks | oddsFloor | 0.2 | PROPOSED |
| drafting | perTurn | 1 Spain, 2 Europe | PROPOSED |
| drafting | cooldown, partners, minScore, subsidy | 4, 6, 1.5, 2 | PROPOSED |
| drafting | lifetime | 6 Spain, 8 Europe | PROPOSED |
| ultimatum | warBase, repeatTurns, repeatPenalty, every, firstTurn, minRatio | 8, 10, 6, 6, 3, 1.5 | PROPOSED |

Resource rates: Funds count 1, any other resource the price table's `manpowerFunds` (1).

## 2. Motives per faction
Fields: outlook (shown on screens), wants (territory: Funds), fears (side: 0 to 1), patron, opposeLeader, treasuryNeed, temperament (promises, margin, breakThreshold, deception, candour). All values PROPOSED; histories are from `diplomacy-data.md`.


### Spain 1936

| Faction | Outlook | Wants | Fears | Patron | Oppose leader | Need | Promises | Margin | Break | Deception | Candour |
|---|---|---|---|---|---|---|---|---|---|---|---|
| republic | Wary of both insurgent commands, hungry for the north coast and the south | pais-vasco 8, extremadura 8, andalucia 8, aragon 6 | north 0.7, south 0.5 | none | 0.7 | 0.3 | 1.0 | 1 | 6 | 0.3 | 0.7 |
| north | Leaning on the south, wary of the Republic, hungry for Madrid | madrid 12, asturias 8, pais-vasco 8, aragon 7 | republic 0.5, south 0.1 | south | 0.6 | 0.5 | 0.9 | 2 | 5 | 0.5 | 0.5 |
| south | Cut off in the south, needs the north's money, hungry for Extremadura and Andalucia | andalucia 9, extremadura 9, madrid 10, castilla-la-mancha 7 | republic 0.6, north 0.2 | north | 0.6 | 0.8 | 1.0 | 1 | 7 | 0.6 | 0.4 |

### Europe 1805

| Faction | Outlook | Wants | Fears | Patron | Oppose leader | Need | Promises | Margin | Break | Deception | Candour |
|---|---|---|---|---|---|---|---|---|---|---|---|
| france | Master of the continent, hungry for Austria and a landing in England | venetia 8, austria 10, southern-england 10, brandenburg 6 | united-kingdom 0.5, russia 0.6, austria 0.5 | none | 0.2 | 0.2 | 0.8 | 2 | 4 | 0.7 | 0.3 |
| united-kingdom | Rules the sea and pays others to fight France, fearful for Hanover | hanover 6, holland 8, belgium 7, naples 5, lisbon 4 | france 0.9 | none | 0.9 | 0.1 | 1.1 | 1 | 6 | 0.5 | 0.6 |
| prussia | Neutral and watchful, hungry for Hanover and Saxony, fearful of France | hanover 8, saxony 6, swedish-pomerania 4, hesse 4 | france 0.7, russia 0.4, austria 0.3 | none | 0.5 | 0.3 | 1.0 | 2 | 5 | 0.6 | 0.4 |
| russia | A distant giant, eyeing the Danube and the Straits, wary of France in Poland | moldavia 7, wallachia 7, finland 6, austrian-galicia 5, thrace 8 | france 0.5, ottoman-empire 0.3 | none | 0.7 | 0.2 | 1.0 | 2 | 5 | 0.4 | 0.5 |
| austria | Wounded and wary of France, hungry for Bavaria and Italy | bavaria 9, lombardy 9, swabia 5, franconia 5, silesia 8 | france 0.9, bavaria 0.3, prussia 0.3 | russia | 0.9 | 0.4 | 1.1 | 1 | 6 | 0.5 | 0.5 |
| ottoman-empire | Weak at the edges, wary of Russia, leaning on France | moldavia 5, crimea 6, egypt 5, ionian-islands 6 | russia 0.7, serbia 0.3, austria 0.3 | france | 0.3 | 0.5 | 0.9 | 2 | 5 | 0.5 | 0.4 |
| spain | France's reluctant ally, fearful of Britain at sea, hungry for Gibraltar | gibraltar 8, lisbon 4, northern-portugal 3 | united-kingdom 0.7, france 0.3, portugal 0.1 | france | 0.3 | 0.5 | 1.0 | 2 | 6 | 0.4 | 0.5 |
| portugal | Britain's oldest friend, squeezed between France and Spain | none | spain 0.6, france 0.7 | united-kingdom | 0.8 | 0.6 | 1.2 | 1 | 8 | 0.3 | 0.7 |
| batavian-republic | France's client, anxious about the British fleet and its trade | belgium 3 | united-kingdom 0.7, prussia 0.2 | france | 0.1 | 0.4 | 1.0 | 1 | 8 | 0.3 | 0.6 |
| denmark-norway | Neutral under arms, afraid of the British fleet and Swedish ambitions | none | united-kingdom 0.6, sweden 0.3 | russia | 0.5 | 0.4 | 1.1 | 1 | 8 | 0.4 | 0.6 |
| sweden | Wary of Russia and fond of Britain, hungry for Norway | southern-norway 5 | russia 0.8, france 0.4, denmark-norway 0.2 | united-kingdom | 0.7 | 0.5 | 1.0 | 1 | 6 | 0.5 | 0.5 |
| bavaria | Its crown rests on France, wary of Austria, hungry for the Tyrol | tyrol 8, swabia 5 | austria 0.9, france 0.3 | france | 0.1 | 0.5 | 1.0 | 1 | 7 | 0.4 | 0.5 |
| swabian-electorates | Small and leaning on France for rank, wary of Austria | none | austria 0.8 | france | 0.1 | 0.5 | 1.1 | 1 | 8 | 0.4 | 0.5 |
| hesse | Small and between great neighbours, selling soldiers to Britain | westphalia 3 | france 0.6, prussia 0.4 | united-kingdom | 0.4 | 0.5 | 1.1 | 1 | 8 | 0.3 | 0.6 |
| saxony | A small electorate in Prussia's shadow | bohemia 3 | prussia 0.6, france 0.4 | prussia | 0.4 | 0.4 | 1.1 | 1 | 8 | 0.3 | 0.6 |
| switzerland | Wants only to be left alone, under French guardianship | none | france 0.6, austria 0.3 | france | 0.3 | 0.4 | 1.2 | 1 | 9 | 0.2 | 0.8 |
| papal-states | Holds Rome by the courtesy of the Catholic courts | none | france 0.7, naples 0.2 | austria | 0.4 | 0.5 | 1.2 | 1 | 9 | 0.2 | 0.8 |
| naples | Tied to Austria and Russia, forced toward neutrality, afraid of France | none | france 0.8 | russia | 0.7 | 0.4 | 1.1 | 1 | 7 | 0.4 | 0.5 |
| sardinia | A court in exile, hungry for Piedmont back | piedmont 12, lombardy 4 | france 0.9 | united-kingdom | 0.9 | 0.8 | 1.0 | 1 | 4 | 0.3 | 0.7 |
| barbary-regencies | Corsairs who live off tribute and trade with the strongest | malta 4, balearics 3 | united-kingdom 0.4, spain 0.3 | ottoman-empire | 0.3 | 0.7 | 0.8 | 3 | 3 | 0.7 | 0.3 |
| morocco | Supplies Gibraltar, wary of Spain and the regencies | none | spain 0.4, barbary-regencies 0.3 | united-kingdom | 0.3 | 0.6 | 1.0 | 2 | 6 | 0.5 | 0.5 |
| serbia | A rising against the Porte, seeking Russia as protector | serbia 12, bosnia 5, bulgaria 4 | ottoman-empire 0.9 | russia | 0.4 | 0.9 | 1.2 | 0 | 3 | 0.2 | 0.8 |

## 3. Rules I chose where the proposal is silent

- **Score.** Each clause is valued from the side's own view: money at face value (times its need), ground by the price table plus what it wants, passage by the threat a grantee could bring, peace by the threat a neighbour poses against the ground it gives up attacking, with a bonus against a shared enemy. A promise made to it is scaled by its temperament and its trust in the promiser, then marked down for the promiser's breaks in the public ledger. Reasons are rounded to hundredths and the score is their sum. A promise with a side at or below the scenario's `wary` trust, a gift above the cap and an attack on a pact partner each add a veto line. Sign at or above `closeCall`, refuse at or below its negative, else one draw.
- **Items.** A tradeable item is valued at its authored price (`suggestedPrice`, give-manifest-item: full price if on the receiver's plan, half if not). Giving one costs the giver a quarter of that price, more to a side it is hostile to (the giver keeps the item). Drafting offers a swap of tradeable items between friends, or an item for a payment, rarely (one draw in four).
- **Leader brake.** The leader is the side with most territories; a lead over second place beyond `margin` of the victory threshold brakes, linearly to `full`, times each faction's `opposeLeader`. It marks down the leader's gain and any treaty that names the leader, and adds a bonus to an attack on the leader's ground. A faction never brakes on itself.
- **What would it take.** Edits on the asker's side only: shorter or longer, drop a clause, raise or add a payment (the least whole amount, within the gift cap and clause limits), add trade, a promise of peace or open books. Each is checked by scoring the edited draft. It reads the computer's own view and the public ledger only.
- **Drafting.** At the start of planning each computer weighs the six most promising sides (friends and neighbours first) for trade, peace, a defensive pact (borders only), joining a friend's pact, a subsidy with peace, passage with the least payment the other side would take, and a joint attack (only where both have an army that can march into the ground). It sends a draft only if its own score and every computer party's score is at least `minScore`, and not to a pair that failed to sign in the last `cooldown` turns. Joint attackers keep their best army still for the turn. It marks its own drafts Signed at once.
- **Ultimatums.** None to a side that already has one open, from any author, and so at most one on one side in a turn across all computers. At most one every `every` turns from `firstTurn`, only where its planned moves already go into a neighbour's ground with a force of at least `minRatio` times what stands there, and what it asks (passage or a small payment) the target would sign by the same answer rule. Those moves leave its own plan and ride on the ultimatum. It sends one with a draw of 0.35.
- **Vetoes, not prices.** Whatever it is paid, a computer refuses a treaty or an ultimatum that hands over its own objectives or its seat (or a passage across them), that gives a side the ground to reach the victory threshold, or that names a promise it could not keep (a joint attack or defensive pact without two armies to carry it out). A veto that rests on what only the computer knows (a secret pact) is not shown as itself: see section 6. A demand it cannot pay from its own treasury is a public veto, "They cannot afford that."
- **Signed but failed.** An ultimatum a target signed whose treaty then fails at reveal (it could not pay, a limit was hit) counts as refused for the attached orders and the war: the orders run, the war is declared, and the report says that it signed but could not carry it out. A purchase made the same turn can make a payment short after the orders were judged; the war follows, the orders stay dropped.
- **Answering.** The demand is scored as a treaty, at full value and with the vetoes above, whatever is threatened. Against it: the war avoided, which is the threat's credibility times the war's cost. Credibility is the force the sender has beside the NAMED ground over what stands there (at least a thousand men), as ratio / (ratio + `forceScale`), times the cap `credibilityCap`, a little likelier when trust is low, never more than the cap. The war's cost is `warBase` plus the ground it names, if the computer holds it, and nothing the demand itself asks. A threat with no army is called. Each yes in the last `repeatTurns` turns (the sender's, plus half of the others') raises the price by `repeatPenalty` times the square of the tally; at `refuseAfter` yes answers to the same side, or twice that to all sides together (demanders who alternate), it refuses outright and says so. While at war with the sender no yes is counted (a refusal then writes no war line). An offline human, like any side that leaves a draft unmarked, counts as refusing. The stand-in's extortion (sign any demand it can pay) is gone: a test shows a refusal of a 12-Funds demand with no army behind it, and refusal after repeated demands.
- **Keep or break.** For each promise the planned orders would break (the engine's `wouldBreach`): break if gain (the ground's price plus its want, times the odds from strengths, never below `oddsFloor`) beats the trust it loses over the horizon (victim 40 and friends of the victim by stance), the agreement's stay value if positive, its `breakThreshold` and the early bonus before turn 6; a net within the band is decided by the stream. Keeping removes the offending orders. A missed duty (a promised attack, a defensive debt) is kept by sending its strongest army that can march there, taking it from whatever it was ordered to do; if none can, it is recorded as a break. Every decision writes a `ReasonRecord` on the computer's seat (`FactionOrders.reasons`, copied into `TurnRecord.reasons`): the gain, the trust cost, the stay value, the agreement and the sides wronged.
- **Notices.** At the reveal a computer gives notice on a pact or a treaty with a lasting clause when it distrusts a member (trust at or below `wary`) or when staying scores at or below `noticeBelow` without margin. A treaty that formed a pact is not noticed twice.
- **Streams.** Planning draws from `rolls.computer(turn, index)` with index `n + i` (keep or break), `3n + i` (drafting), and at the reveal `2n + i` (marks), where `n` is the number of factions and `i` the faction's place. The existing streams use `i` alone, so none shifts. A scenario without `ai.diplomacy` or `diplomacy` draws nothing from any.

## 4. Measured
Fixture harness (`src/test/ai/diplomacy/harness.test.ts`, all-computer games through the real game service; no simulator run). Each agreement is counted once: a pact (a treaty that formed one is counted as the pact), or a signed treaty that holds another promise (passage, subsidy, act for me, leave pact, open books). One promise list (`promiseClauseTypes`) serves the scorer's wary rule and the harness. A break is an agreement with at least one promise-broken outcome.

| Fixture | Agreements formed | Broken | Rate | What the breaks are |
|---|---|---|---|---|
| Spain 1936, 16 seeds of 14 turns (the test's sample) | 25 | 6 | 24.0% | 5 attacks on a pact member, 1 passage abused |
| Spain 1936, 6 seeds of 14 turns | 10 | 0 | 0% | too few agreements to say anything: games end early |
| Europe 1805, 6 seeds of 14 turns | 132 | 22 | 16.7% | 13 joint attacks missed, 7 defensive duties missed, 2 passage abused |

Spain's breaks are the computer's decisions (gain against trust cost). Europe's are mostly missed duties (20 of 22): the army that could carry out the promise was not where it was needed when its turn came; only the 2 passages abused are deliberate. The default games show no war, so they never walk the ultimatum path; one fixture (`ultimatums between computers`) sends ultimatums every turn and shows a computer answering by signing and by refusing, with the wars that follow (Spain 2 refused and 2 wars over 2 seeds; Europe 6 signed, 9 refused, 9 wars). A computer now refuses a duty unless it has two armies that can reach the ground (`veto-duty`), and a duty move is never allowed to break another pact, but a march held back on the way still shows as a miss. The test holds the band 10% to 40%; the proposal's target is 15% to 30% over whole games, and the owner's simulator measures that. Europe is a little under the target on these short games. Time: 5 to 7.5 ms a computer side a turn with 22 sides, measured alone on turns 1 to 5 with each computer's real planned orders, so keep or break and the ultimatums run (keep or break, drafting, marks and notices; processor time, best of three; the orders themselves are the computer player's existing cost and are not counted). It is above the first estimate of a few milliseconds because drafting weighs six partners with several treaty shapes each; the test holds 15 ms for a loaded run.

## 5. Seams
- `chat-engine` reads: `scenario.ai.diplomacy.factions[id]` (`temperament.deception`, `temperament.candour`, `outlook`, wants, fears, patron), `TurnRecord.reasons` and `FactionOrders.reasons` (the log of what it kept and broke), `scoreTreaty(view, faction, draft, { sway })` with `sway` the tone, at most 2, and `markForComputers(scenario, state, computers, rolls)`. Stated intentions are the chat engine's own log.
- `diplomacy-ui` uses: `treatyViewFor(scenario, state, faction)`, `scoreTreaty`, `verdictOf`, `whatWouldItTake(view, faction, draft, { asker })`, `applyEdit`, and the words in `presentation/diplomacy/aiReasonWords.ts` (`loadAiDiplomacyWords`, `reasonLine`, `headlineLine`, `suggestionLine`, `recordLine`, `outlookText`).


## 6. A computer's score is the host's to give (for `diplomacy-ui`)
A computer's secret pacts and treaties are in its own view only, so a client that scores a draft with its own view shows a different number from the one the computer marks by. The score, reasons and "What would it take?" of a computer party must come from the host, which holds the game.

- **Local game (built):** `LocalHost.advise(asker: FactionId, body: DraftBody): Advice` (`game/localHost.ts`, over the pure `adviseOnDraft(scenario, record, asker, body)` in `game/advice.ts`), where `Advice` is `{ ok: true, advice: AskerAdvice[] }` or `{ ok: false, refusal }`. The body is first judged as the asker's own draft (`checkDraftBody`: the asker is a party, the limits on clauses, parties, lifetime and bytes hold). Only a human seat of this game whose turn has not ended may ask, and on a hotseat device only the seat whose turn screen is open; anything else is refused with a plain code (`not-your-seat`, `turn-ended`, `not-a-party`, ...) and no information. For each party of `body` that is a computer seat and not the asker it returns `{ faction, verdict ("sign" | "close" | "refuse"), reasons, suggestions }`, worked out from that computer's own view. No number is returned: each reason carries only for or against. A reason that rests on what only the computer knows (a secret pact, its own secret treaties) is left out, and where the public reasons alone would have let it sign, one generic reason, "They have their own reasons.", takes its place; so the answer is identical whether or not the computer holds a secret, except that a verdict which would flip because of one shows that generic line alone. Reasons on public facts (public trust, public pacts, the asker's own offer, the gift cap, the victory threshold, its objectives and seat, its treasury for what it is asked to pay) stay specific. It returns nothing of any other seat. An ultimatum body is answered by the ultimatum rule and carries no suggestions. Word the reasons with `reasonLine`, `headlineLine` and `suggestionLine` after `loadAiDiplomacyWords()`.
- **Online game (not built):** a server action `advise-treaty`. Request: `{ gameId, factionId (from the token, never the body), body: DraftBody }`. Reply: the same `ComputerAdvice[]`, for the computer parties only. The handler loads the record, calls `adviseOnDraft`, and answers only for a seat the caller holds; it is read-only and rate limited like a draft.
