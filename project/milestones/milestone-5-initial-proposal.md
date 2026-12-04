# Milestone 5 proposal: Manifesting and Diplomacy

Dec 2, 2026 · @Nicholas

## Summary

Revision 2 folds in your answers: Manifesting becomes partly shared technology, Diplomacy becomes treaties plus talk, and Milestone 5 runs three workstreams, the third being multiplayer.

- **Manifesting.** Each faction works through a tree of about 24 items in five or six branches, from one slot, or two once it builds the scenario's slot building (a Foreign Office in 1936). Starting an item is an order with a printed price and arrival turn.
- **Shared and tradeable items.** Most items belong to one faction. Some are common technology any faction can manifest, and those can be traded in a treaty, as in Empire: Total War. A few foreign-aid items go to one faction only.
- **Richer effects.** Items can need or exclude earlier items, grant buildings, discount units and buildings, and soften battle results (an *Attack checked* costing you 5% instead of 10%).
- **Treaties.** Any number of factions can be party to a treaty, built from any mix of requested and offered clauses. Each party marks it Signed, Refused or Abandoned. Signed and Refused are revealed only in the results; a treaty both sides abandon disappears at once.
- **What treaties can hold.** Passage through territory, ultimatums that declare war when refused and may carry the invasion orders with them, coalitions and pacts as group memberships, trade agreements that pay both sides, and requests that another faction act, such as attacking a third.
- **Talk.** Free chat, with group chats, beside the treaties. Computer players answer questions about their aims and past actions, and they may bluff or lie, as far as their persona allows.
- **Betrayal costs trust, and each faction reacts in its own way.** A rival of the victim may welcome it. Breaking a pact can itself be a clause in another treaty.
- **Three workstreams at once:** Manifesting, Diplomacy with the chat engine, and multiplayer.

The decisions you answered are recorded at the end, with eight new questions that came out of them.

## Principles

Every rule below was held to the tenets we agreed, and each one rules something out.

| Tenet | What it rules out here |
| --- | --- |
| A decision pays back within about 15% of the game | Items that take more than 3 turns, and items priced above 4 to 5 turns of their own benefit |
| Show the consequence before the commit | Rolls for whether an item succeeds, hidden acceptance rules, and breaking a promise by accident |
| Every result explains itself | Computer players that betray on a dice roll, and personalities the player cannot see |
| Show state; do not make players remember it | Hands, hidden inventories, and pacts with no end turn on screen |
| Reversible until the turn is committed | Instant plays in the middle of a turn, and buttons that fire at once |
| Depth without micromanagement | More than two Manifest slots, and upkeep on relationships |
| Extend the typed effects we have | One-off mechanics for a single faction or a single foreign power |
| The computer player can use every order | Chat that changes the game state: only signed treaties and orders do. Any model call the simulator depends on |
| The engine explains in codes; `presentation` words them | Sentences stored in outcomes, offers or pacts |

## Manifesting

A faction manifests one item at a time, or two once it has the slot building, from a tree it can see whole from turn one.

&#91;embedded content: Mock-up · the Manifest screen for the Republic on turn 8\]

The mock-up shows the four states an item can be in. The panel underneath is what a player reads before committing: price, arrival turn, what it needs, what it gives and what it opens.

**The rules**

1. **Slots.** A faction has one Manifest slot. A scenario building adds a second: the Foreign Office in 1936, a university in a Napoleonic scenario. Starting or switching an item is a Manifest order, editable until the turn is committed.
2. **A printed price and arrival turn.** An item costs Funds, Manpower or both, paid when it starts. It takes 1, 2 or 3 turns, and the screen shows the turn it lands.
3. **Progress is certain.** The active item gains one turn of progress at each resolution. Switching away pauses an item and keeps its progress.
4. **Requirements and exclusions.** An item may need earlier items, a state of the map, or both. It may also be excluded by an earlier item: finishing *Militarise the militias* closes *Revolutionary columns*. A locked item names every unmet condition, and a closed one names what closed it.
5. **Bypass.** If the map already gives what an item would grant, the item counts as done and its children open.
6. **Setback items** open only when the faction is threatened, such as an enemy next to its seat. They cost little and take 1 turn.

**Four kinds of item**

| Kind | Who can manifest it | Tradeable | 1936 example |
| --- | --- | --- | --- |
| Unique | One faction | No | Airlift across the Strait (South) |
| Common | Every faction, separately | Yes, if marked | Field radios |
| Contested | Several factions; the first to finish holds it | No | Condor Legion (North or South) |
| Repeatable | One or more factions, again and again | No | Recruitment drive |

Most items are unique, and how many are common is a per-scenario choice. A 1936 tree has about 18 unique items and 6 common ones per faction. A Napoleonic scenario might share far more.

**Trading an item.** A common item marked tradeable can be given in a treaty, like a technology in *Empire*. The receiver must meet the item's requirements and must not be excluded from it. The giver keeps it. A tied race for a contested item goes to a seeded roll, shown in the report.

**What an item can do**

Items reuse the effects the engine already resolves. Revision 2 adds seven effect types and no new combat rule.

| Kind of effect | Example | New to the engine? |
| --- | --- | --- |
| Standing modifier | roll-modifier, defence-roll, command-bonus, rally, replenish-discount, recruit-slots | No |
| Grant units | Two fighter squadrons arrive at an airfield you hold | Yes: `grant-units` |
| Grant stock | 12 Funds now | Yes: `grant-stock` |
| Grant a building | Fortifications in each part of Madrid that lacks them | Yes: `grant-building` |
| Unlock a unit type | Colonial veterans, tanks | Yes: `unlocks-recruit` |
| Discount a unit or building | Militia cost falls from 4 to 3 Funds; airfields cost 25% less | Yes: `cost-modifier` |
| Soften a battle result | When you attack and the result is *Attack checked*, you lose 5% instead of 10% | Yes: `battle-grade-modifier` |
| Add a Manifest slot | The Foreign Office building | Yes: `manifest-slots` |

`battle-grade-modifier` changes one row of the existing battle table for one side: the loss percentage, or whether units are demoralised. It never moves the roll, so the odds shown before an attack stay true, and the battle report names the item that changed the row. Granted units and buildings arrive only where the faction holds the named place; if it does not, the item stays locked and says so.

**Sizing**

- **About 24 items per faction in five or six branches.** With one slot, a 30-turn game finishes 10 to 12; with two, 16 to 18. No faction finishes its tree.
- **Chains are at most three items deep,** so the end of a branch takes 6 to 8 turns from one slot.
- **Prices follow the payback rule:** 4 to 5 turns of what the item returns, from the same table that prices buildings and units.
- **The Foreign Office** costs about 10 Funds, can be built only at the seat, and pays back through the second slot. A trade partner's gift of a common item is the other way to move faster.

**Rolls, for some items only**

No item rolls for whether it succeeds. Foreign-aid items marked with an aid table roll a d20 for how much arrives: one unit short, as stated, or one unit over. The table is printed on the item before you start it, and the shipment always lands on its printed turn.

## The 1936 trees

Each faction gets its own branches plus a common branch of tradeable technology, and the two insurgent commands share one foreign branch, so they compete for German and Italian aid.

&#91;embedded content: Draft 1936 trees · three factions, four branches each, one shared\]

Eight items show how the rules read in data. The prices are first drafts; the payback table sets the real ones.

| Item | Faction | Kind | Price | Turns | Needs or excluded by | Gives |
| --- | --- | --- | --- | --- | --- | --- |
| Militarise the militias | Republic | Unique | 4 Funds | 2 | Turn 4 or later. Excluded by Revolutionary columns | Militia upkeep falls from 1.5 to 1.0 Manpower |
| Revolutionary columns | Republic | Unique | 2 Manpower | 2 | Excluded by Militarise the militias | Militia cost falls from 4 to 3 Funds; one more recruit slot in Barcelona |
| Madrid Defence Junta | Republic | Unique, setback | 2 Funds | 1 | An enemy holds ground next to Madrid | Fortifications in each part of Madrid that lacks them |
| International Brigades | Republic | Unique, aid roll | 6 Funds | 2 | T-26s and I-16s done; you hold Valencia, Cartagena or Barcelona | Two infantry regiments at that port, give or take one on the aid roll |
| Airlift across the Strait | South | Unique | 5 Funds | 2 | You hold the Sevilla airfield | Two colonial veteran units at Sevilla |
| Condor Legion | North or South | Contested, aid roll | 8 Funds | 3 | German aircraft done; you hold an airfield | One fighter and one bomber squadron; your fighters get +1 in air battles |
| Infiltration tactics | Every faction | Common, tradeable | 5 Funds | 2 | A Barracks | When you attack and the result is Attack checked, you lose 5% instead of 10% |
| Anti-tank guns | Every faction | Common, tradeable | 6 Funds | 2 | Infiltration tactics, or tanks unlocked | When you defend and the result is Defender pushed back, you lose 10% instead of 20% |

- **The Republic's exclusion is the army question of autumn 1936:** a regular People's Army, or the revolutionary columns.
- **Each insurgent command has a claim to lead.** Unified command and Generalísimo give a command bonus; Requetés of Navarra and Viceroy of the South strengthen the home region instead.
- **The common branch is where trading pays.** Every faction can manifest Field radios, Infiltration tactics, Anti-tank guns, a Motor pool, Air-raid shelters and Wireless intercepts. A faction that has one can sell it, or swap it for another.
- **The shared foreign branch creates a race.** Condor Legion and the Italian volunteer corps each go to one command only, which gives North and South something to bargain over.
- **Setback items** are Madrid Defence Junta, Defence of Navarra and Fortress Cádiz. They open only when the seat is threatened.

The drawing shows the branches drafted so far, about 22 items per faction counting the common, tradeable branch along the bottom. The names and effects need a history pass against the scenario's sources before they ship.

## Diplomacy

Diplomacy has two channels: talk, which never changes the game, and treaties, which are built from clauses the engine records and partly enforces.

Some clauses are binding because the engine carries them out at once: money, ground, technology, passage. The rest are the board game's part: the engine records the promise, shows it to the parties, checks it each turn and reports a breach, but stops no one.

&#91;embedded content: Mock-up · the treaty screen: requests and offers, the computer's score, the three marks, and the warning before a breach\]

In the mock-up the Republic asks the Northern Command for passage and pays with a technology. The score shows the treaty is 2 short, and the marks show what each party sees before the turn resolves.

**How a treaty is made**

1. **Draft.** During planning, any faction drafts a treaty, names its parties (two or more), and adds clauses on both sides: what it requests and what it offers. Each clause is marked public or secret.
2. **Negotiate.** Every party can edit the draft, counter it and talk about it. A computer party's score and reasons are shown beside the draft.
3. **Mark.** Each party marks the draft Signed, Refused or Abandoned. A mark is like an order: it stays editable until the turn is committed. A draft left unmarked counts as Refused.
4. **Abandon.** If every party marks a draft Abandoned, it disappears at once, during planning, so the table stays clean.
5. **Results.** Signed and Refused are revealed only in the results phase, with each party's mark. A treaty takes effect only if every party signed it, and its binding clauses run in that same turn's resolution.

**Clauses**

| Clause | Binding or promised | What the engine does | Broken by |
| --- | --- | --- | --- |
| Funds or Manpower | Binding | Moves the amount at reveal | Cannot be broken |
| Hand over ground | Binding | Control of one part of a territory passes, if none of the giver's units stand in it | Cannot be broken |
| Give a Manifest item | Binding | The receiver gains a tradeable common item, finished, at reveal | Cannot be broken |
| Passage | Binding permission | The grantee's units move through the named territories without a battle and cannot take control there, for a set number of turns | The grantor revoking it by order, or the grantee attacking there |
| Trade agreement | Binding while it stands | Both sides gain Funds or Manpower each turn (below) | War between them, or either ending it with a turn's notice |
| Subsidy | Promise | Pays a set amount at each income step | A payment not made |
| Non-aggression | Promise | Records the parties and the end turn | Any attack, raid or move into the other's ground |
| Joint attack | Promise | Names a target territory and a turn | Not attacking it on that turn |
| Act for me | Promise, paid on delivery | Names an action (attack X, raid Y, stay out of Z, leave a pact) and a payment the engine releases only if it sees the action happen | Not acting: the payment is never released |
| Leave a pact | Promise | The party leaves a named pact or treaty with someone else | Staying in it |
| Open books | Promise | Shows the other side's treasury, queues and units in training | Ending it early |

**Ultimatums**

A treaty can be sent as an ultimatum. Its demand is ordinary clauses, often passage, and if every party signs it runs like any treaty. If the target refuses or leaves it unmarked, the two factions are at war from that results phase and any treaty between them ends. In a pact the two share, only the side that sent the ultimatum leaves it (as leaving without notice, which costs the full breach), so one sleeping member cannot be used to dissolve a coalition; the pact closes only if fewer than two members remain. When sending, the writer may also attach move orders, such as Moves into the target's ground: they run in the same turn only if the ultimatum is refused, and are dropped if it is signed. With several targets, an attached order runs only if it is not aimed solely at sides that signed. Once run, an attached order is an ordinary order of its sender in every record of the turn. An ultimatum with no orders attached is a bluff that still ends in war. The target sees the demand and the threatened territory, never whether orders are attached.

**Pacts and coalitions are groups**

A pact is one record with a type, a list of members, its terms and an end turn. Joining or leaving is a clause in a treaty. A six-faction coalition is one pact, not fifteen pairwise treaties, and gets its own group chat.

| Pact type | Members promise | The engine checks |
| --- | --- | --- |
| Coalition | Not to attack each other; to share vision; to fight the named enemies | Attacks between members; vision is shared automatically, so that part binds |
| Defensive pact | To attack anyone who attacks a member, within 2 turns | Whether each member attacked the aggressor in time |
| Aggression pact | To attack a named faction by a named turn | Whether each member did |
| Non-aggression | Not to attack each other | Attacks between members |

Trust stays between pairs, because a betrayal is personal: breaking a coalition's terms hurts trust with each member, by the amounts below.

**Asking another faction to act**

Any faction can ask any other, human or computer, to act, with the *Act for me* clause: France paying Russia to invade Austria, or the Republic paying the South to hit the North's flank. Payment on delivery makes the deal safe for the payer and still betrayable by the actor. A computer player prices the request by planning its turn with and without the action, so its answer reflects what the action really costs it.

**Trade agreements pay both sides**

A trade agreement adds income to both partners rather than moving it. In 1936 each partner gains Funds equal to 15% of the smaller partner's Funds income, rounded down, while they share a border or both hold a port. The rate, the resource and the link rule are scenario data. A faction may hold at most two, and the leader brake (below) applies to them.

**Breaking a promise, and who minds**

- **It is an order, not a button.** Any order that would break a clause shows a warning with the exact cost, and stays editable until you commit.
- **The engine detects it at resolution.** A broken public clause is announced to every faction. A broken secret clause is reported only to the parties.
- **There is a clean way out.** Ending a pact with a turn's notice costs little trust.
- **Breaking can be bought.** *Leave a pact* lets a third party pay you to walk out of an agreement.

Trust is one number from 0 to 100 for each pair and direction, built from named entries like a battle's modifiers.

| Event | Change |
| --- | --- |
| Start of the 1936 scenario | North and South 60 with each other; the Republic 35 with both |
| Each turn a promise is kept | +2, up to 90 |
| A joint attack or paid action carried out | +10 |
| Ending a pact with notice | −5 |
| Breaking a promise, to the victim | −40 |
| Breaking a promise, to every other faction | −15 × their stance toward the victim |
| Each turn | Moves 1 toward 50 |

**Stance** runs from −1 (at war with the victim, or its rival) to +1 (its ally). A friend of the victim loses up to 15 trust in the breaker; a rival gains up to 15. In a Napoleonic scenario, Britain warms to Russia when Russia breaks with France. Starting rivalries are scenario data; later stance follows wars and pacts.

At 20 or below, a computer player refuses promises but still trades binding clauses. Human players see the same ledger and judge for themselves.

**What everyone sees**

Public clauses of a signed treaty appear in every faction's results. Secret clauses stay with the parties unless broken publicly. Refused treaties are shown to their parties only.

**Talk**

- **Channels:** a table every faction sees, a private channel for each pair, and group chats for any set of factions. Each pact gets one automatically.
- **Talk never changes the game.** Only orders and signed treaties do. That holds for humans and computer players alike.
- **With a computer player, talk is a way to learn and to nudge.** Ask what it wants, why it did something, or whether it will attack somewhere; how it answers, and when it lies, is under Computer players.

&#91;embedded content: Mock-up · a chat with a computer player, with the engine's hidden choice beside each answer\]

The right-hand notes are for this proposal only: in play, the player sees only the chat, and spotting a lie is up to them.

**Guards for a three-player game**

- **A cap on gifts.** A one-sided transfer may not exceed one turn of the giver's income, so a losing player cannot hand the game to a rival in one move.
- **A brake on the leader.** Computer players mark down any treaty that helps whoever is closest to winning, trade agreements included.
- **Victory stays as it is for now:** a solo win by territories or cities. A shared win for factions in a coalition is the north star, and the pact record is built so it can be added later.

## Computer players

A computer player's motives are scenario data, every treaty it weighs is a number the player can see, and it talks through a chat engine that decides, turn by turn, whether to tell the truth.

**Motives are data**

The scenario already holds `ai.profiles`, `ai.personas` and each faction's motivation. Milestone 5 adds a `diplomacy` entry per faction, which a persona may override.

| Setting | Meaning |
| --- | --- |
| wants | Territories it values and by how much; defaults to its objectives |
| threat | How much it fears each rival's strength on a shared border |
| stance | Its starting rivalries and friendships, from −1 to +1 |
| opposeLeader | How hard it marks down treaties that help the leader |
| margin | The profit it asks before it signs |
| breakThreshold | How much it must gain before it breaks its word |
| deception | How readily it hedges or lies about its plans |
| candour | How truthfully it explains what it has already done; a low setting lets it lie about the past too |
| voice | Which set of stock lines it speaks with |
| manifestPlans | Ordered lists of Manifest items, one chosen by seed |

France in 1805 and France in 1914 would differ only in these numbers and lists, and in the scenario's rules. No code changes between scenarios.

**How it scores a treaty**

Each computer party scores the whole draft for itself, in Funds: what it receives, minus what it gives, plus a strategic term, minus its margin. It signs at zero or above, with no dice.

| Clause | Value to the computer player |
| --- | --- |
| Funds | Face value; 1.5 times that if it cannot cover next turn's upkeep |
| Manpower | A scenario rate per point, with the same need multiplier |
| Ground | 5 turns of the income it changes. A part that completes a territory is worth that territory's income |
| Manifest item | Its price if it is on the player's plan, half that if not |
| Passage, given | Minus the threat the grantee could bring through those territories |
| Trade agreement | Its own gain per turn × turns left, discounted by trust |
| A promise to it | Base weight × threat on the shared border × turns × trust ÷ 100 |
| Act for me | The payment, minus what the action costs it: its best plan with the action against its best plan without |
| Leave a pact | Minus the value of the pact it leaves, and the trust its partners would take off |
| Strategic term | Minus any net gain to the leader; plus a bonus for pacts aimed at the leader |
| Talk | At most ±2, from the tone of recent chat with the proposer |
| Veto | The treaty would hand a rival the win, or a party is its current target |

- **The player sees the score before marking.** Each line is listed with its sign, and a "What would it take?" control fills in what is missing.
- **The number says whether it will sign, not whether it will keep its word.** Trust is shown beside it for that reason.
- **Computer players use the same function with each other,** so they form coalitions against a leading human and against a leading computer player.
- **Ultimatums are weighed by what it can see.** It cannot tell whether orders are attached either, so it estimates the threat from the armies next to the named territory. A thin ultimatum is a bluff it may call.

**When it breaks a promise**

1. Each turn it compares its best plan that keeps every promise with its best plan that breaks one.
2. It breaks only if the gain beats the trust it would lose over the turns left, plus its breakThreshold.
3. A tie goes to a seeded roll.
4. It stores a reason record: the promise, what it gained, and the numbers.

The tuning target is that computer players break 15% to 30% of their pacts, and rarely before turn 6.

**How it manifests and trades technology**

It follows one ordered plan, chosen by seed, and finishes a chain before starting another. When it holds a tradeable item a partner lacks, it offers it for Funds or for an item on its own plan, unless the partner is its target.

**The chat engine**

The chat engine ships in Milestone 5 and runs without a language model, so the simulator can test it and it costs nothing per message.

1. **Read.** A pattern grammar built from the scenario's own names (factions, territories, items) turns a message into an intent and a subject. A VADER-style word list scores its tone. Intents: ask aims, ask why, ask willingness ("will you attack Extremadura?"), propose, threaten, flatter, insult, small talk, not understood.
2. **Find the truth.** The answer planner reads the computer player's real state: its plan for next turn, its reason records, its trust and stance.
3. **Choose: tell, hedge or lie.** Its persona sets what it may lie about: a frank one tells the truth about resolved turns and keeps its lies for plans, while a scheming one may lie about anything. Wherever a lie is allowed, it scores the cost of the truth against its trust in the asker and its deception setting; a tie goes to a seeded roll.
4. **Word it.** Stock lines per intent, choice and voice, with slots filled from codes: "Breaking our pact gave me 15% better odds at Madrid. Your trust was worth less than that." Each line has variants chosen by seed.
5. **Remember.** Every stated intention is logged. The chat log keeps every answer, so a player can set what it said against what it did. A caught lie costs nothing in the engine: talk is not a treaty, and the player decides what the lie is worth.
6. **Be swayed, a little.** Tone moves its next treaty score with the speaker by at most 2 Funds, fading over 3 turns. Flattery cannot buy a treaty; it can tip a close one.

**The three ways to build it**

| Design | Simulator can play it | Risk | Verdict |
| --- | --- | --- | --- |
| Grammar, word list and stock lines, with decisions in the engine | Yes, fully seeded | Repetitive if the lines are thin | Ship in Milestone 5 |
| As above, plus a language model that reads free text into the same intents and rewords the chosen line | Yes, with the model switched off | Misread text; a cost per message | Optional adapter behind the same interface, once the stock version works |
| A language model plays the diplomat | No | In a 2025 study, models broke 35% to 51% of promises, and one small model obeyed injected text 31% of the time | Reject |

Whatever reads or words the text, the decision to tell, hedge or lie, and every treaty mark, stay in the engine. That keeps typed manipulation from moving a computer player more than the ±2 sway allows.

## Data and engine changes

Both systems arrive the way the economy and air did: a rule module for each, a scenario block for each, and new order kinds the computer player can also give. The chat engine is a new layer beside the computer player, and online play is the multiplayer workstream's.

**Scenario data**

| Block | Holds |
| --- | --- |
| `rules.manifest`, `rules.diplomacy` | Which module each uses, so a scenario can leave either out |
| `manifest` | Branches and items: kind (unique, common, contested, repeatable), tradeable flag, price, turns, requirements, exclusions, effects, aid table |
| `diplomacy` | Clauses allowed, pact types and their terms, trade-agreement rate and link rule, trust numbers, gift cap |
| `ai.diplomacy` | Each faction's motives, as in the table above |
| `voices` | Stock chat lines per intent, choice and voice, with variants |
| A building with `manifest-slots` | The Foreign Office in 1936 |

An item reads like a building does today:

```json
{
  "id": "anti-tank-guns",
  "branch": "common",
  "kind": "common",
  "tradeable": true,
  "cost": { "funds": 6 },
  "turns": 2,
  "requires": [{ "@type": "any-of", "@data": { "items": ["infiltration-tactics"], "unlocked": ["tank-company"] } }],
  "excludedBy": [],
  "effects": [{ "@type": "battle-grade-modifier", "@data": { "side": "defender", "grade": "defender-pushed-back", "lossPercent": 10 } }]
}
```

**Orders and marks**

| Order | What it does | Computer player's path |
| --- | --- | --- |
| Manifest | Starts or switches the item in a slot | Follows its plan |
| Draft treaty | Creates or edits a draft with its parties and clauses | Best-scoring draft per rival or group, at most one open per group |
| Mark treaty | Signed, Refused or Abandoned | Signs at a score of zero or above |
| Ultimatum | A draft plus the orders to run if refused | When its threat is strong and the demand scores well |
| Revoke passage, end pact | Ends a binding permission or gives a pact notice | When the pact scores below zero |

Breaking a promise needs no order of its own. The engine detects it from the Move, air mission or missing payment that broke it.

**Conditions and effects**

- **Conditions** are a typed list: item done, item excluded, any of, holds territory, holds city, holds airfield, has building, turn at least, enemy next to seat.
- **Effects** add seven types: `grant-units`, `grant-stock`, `grant-building`, `unlocks-recruit`, `cost-modifier`, `battle-grade-modifier`, plus `manifest-slots` on buildings.

**Where each step sits in the turn**

| Step | What is added |
| --- | --- |
| Planning | Drafts, marks and chat. Drafts every party abandons are removed at once |
| Reveal | Marks are revealed; signed treaties run their binding clauses; refused ultimatums declare war and run any attached orders |
| Transit | Passage lets the grantee's units through without a battle |
| Battles, occupation, control | Unchanged; ultimatum orders fight here; outcomes are read afterwards for broken clauses |
| Training | Each active Manifest item gains a turn; finished items apply their effects |
| Income | Trade agreements, subsidies and paid-on-delivery actions pay; trust and stance update; expired pacts close |
| Results | Public clauses, broken clauses and refusals, worded by `presentation` |

**Rules the project already has, applied here**

- **Codes, not sentences.** Clauses, marks, reasons, intents and chat choices are codes with parameters. `presentation` and the scenario's voices word them.
- **Views.** A faction's view holds its own drafts, its secret clauses and its chats only. The computer player plans and talks from that view, as it plans today.
- **Seeded.** Contested ties, aid rolls, tell-or-lie ties and line variants draw from the seeded roll streams.
- **Server authority.** Drafts, marks and chat pass through `game/commandSchema.ts`. The multiplayer workstream closes the forged-order and seed problems in the readiness audit before any of this goes online.

## Milestone plan

Milestone 5 runs three workstreams at once, Manifesting, Diplomacy and multiplayer, and ends with one shared balance phase. Simulator runs happen only when you ask; each phase names what a run must show.

| Phase | What ships | Exit test | The simulator must show |
| --- | --- | --- | --- |
| A1. Manifest engine | The `manifest` block and schema; the Manifest order; requirements, exclusions and bypass; the seven new effects; slots and the Foreign Office; the plan follower. A thin tree of 8 items per faction, 2 of them common | Unit tests for every condition and effect; a replay gives the same result from the same seed | Computer players finish 8 or more items by turn 25; seat win rates move less than 10 points |
| A2. Manifest screen and the 1936 trees | The tree screen, detail panel and report lines; about 24 items per faction with sources; tradeable common items | A new player starts an item and reads its arrival turn unaided; Playwright covers start, switch, locked and excluded items | No plan wins more than 60% of games from any seat |
| B1. Treaty engine | Drafts, marks and the three outcomes; every clause in the table; passage; pacts as groups; ultimatums; paid-on-delivery actions; trade agreements; breach detection; trust and stance; the scorer and keep-or-break; treaties between computer players | No computer treaty fails its own score when run from another party's side; forged and malformed drafts are refused | Treaties form in 60% or more of games; 15% to 30% of pacts are broken; games decided by turn 8 stay at 5% or less |
| B2. Chat engine | The grammar and word list, the answer planner, tell, hedge or lie, voices for three factions, a log of stated intentions, sway | A scripted conversation test per intent; the same question and seed give the same answer | Not needed |
| B3. Treaty and chat screens | The treaty builder, marks, the score and its reasons, the trust ledger, the breach warning, chat channels and group chats | A player builds a treaty, sees why it would be refused and fixes it unaided; the warning appears before every breaking order | Not needed |
| C1. Server authority | Per-order sender checks, parsed commands, no seed or hidden state sent to clients (audit items S1 to S4) | The audit's forged-order, malformed-order and seed tests fail closed | Not needed |
| C2. Online games | Lobbies with any mix of human and computer seats; asynchronous turns with notifications; saved games | A three-player online game runs to the end with one computer seat | Not needed |
| C3. Live diplomacy | Chat and drafts shared during planning; marks hidden until results; abandoned drafts removed live | Two browsers negotiate, sign and see the same results | Not needed |
| D. Balance | Prices from the payback table; a design-of-experiments round on item prices, trust numbers and trade rates | Your playtest list | Each seat wins 28% to 39%; median length 24 to 40 turns |

- **Order inside each workstream is fixed; across them it is not.** B1 and B2 build on the shared-screen game and computer players, so they need nothing from C until C3.
- **One correctness review per workstream,** with workers in sibling worktrees, as the project rules set out.
- **The static tables come first.** Before A1, extend the price-per-roll-point table to every item and clause, so prices start near the payback rule.

## Risks and what is left out

The largest risk is scope: three workstreams, about seventy items, eleven clauses and a chat engine, landing on a game whose seats are not yet even.

| Risk | Why it is likely | Guard |
| --- | --- | --- |
| The tree gets solved | Strong players and the computer player will find one best order | Several seeded plans, exclusions, contested items, setback items; the simulator reports win rate per plan |
| Tech trading snowballs | Two partners swapping common items race ahead of the third | Only items marked tradeable; the receiver must meet requirements; the leader brake applies |
| Trade agreements snowball | Both partners gain income every turn | At most two per faction; the rate is scenario data, tuned in phase D |
| Ultimatums become free attacks | A refused ultimatum is an attack the target could not see coming | The target sees the demand and the threatened territory, and refusal declares war in the open; breaking a pact by ultimatum still costs trust |
| Lying feels unfair | A computer player that lies about plans can look like cheating | Lying is a persona trait, and the faction card names it (frank, guarded or scheming), so a player knows how far to take its word |
| Chat feels thin | Stock lines repeat | Variants per voice and trust band; every answer carries a real number or reason; a language model can reword later |
| Computer players gang up on the human | They share one scoring function | The leader term applies to everyone; test that coalitions form against a leading computer player as often |
| Kingmaking | A player who cannot win picks the winner | The gift cap now; shared wins later, as the north star |
| Online play is late | The readiness audit found forged orders are accepted | C1 comes first in its workstream, and Diplomacy works on a shared screen until C3 |
| The content never appears | In the November runs the median game was 12 turns | Milestone 5 assumes the 13-territory and treasury changes are in |

**Left out of Milestone 5**

- A language model deciding anything. A model adapter for reading and wording is optional and comes after the stock chat works.
- Shared victory for a coalition, kept as the north star.
- Public ultimatums staged over several turns, as in Victoria 3.
- Favours owed and traded units.
- Standing with each foreign power as its own number.
- A second scenario. The data shapes are built for one, but only 1936 is written.

## Decisions for you

All eighteen answers are folded in above. Nothing is open; the next questions will come from building the first workstream.

**Decided**

| # | Question | Your answer |
| --- | --- | --- |
| 1 | Does Manifesting roll? | Only for some items: the size of foreign aid |
| 2 | How many slots? | One, plus one from a scenario building: a Foreign Office in 1936 |
| 3 | How many items? | About 24 per faction; most unique, some common, some tradeable |
| 4 | Shared foreign aid? | Yes: Condor Legion and the Italian corps go to one command only |
| 5 | Cost of breaking a promise? | Trust only, but each faction reacts by its stance toward the victim; breaking can be a clause |
| 6 | May computer players betray? | Yes, when the gain beats the cost, tuned to 15% to 30% of pacts; and they explain why in chat |
| 7 | Talking to computer players? | Chat and treaties are separate; chat can ask aims, reasons and intentions, can sway a little, and the computer may bluff or lie |
| 8 | What is public? | Each clause is public or secret; only broken public clauses are announced |
| 9 | How does a game end? | As now; a shared win is the north star |
| 10 | Build order? | All at once, with multiplayer as the third workstream |
| 11 | What happens when an ultimatum is refused? | Refusal declares war between the two factions. The writer may attach move orders, which then run that turn, or attach none and bluff; the target cannot tell which |
| 12 | What does a traded Manifest item give the receiver? | The finished item, at once |
| 13 | How binding is passage? | An engine permission until the grantor revokes it by order |
| 14 | Paid actions paid on delivery? | Yes: the engine holds the payment until it sees the action |
| 15 | How does a trade agreement generate value? | A share of the smaller partner's income, from scenario data |
| 16 | When may a computer player lie in chat? | About anything, as its persona allows |
| 17 | What does a caught lie cost? | Nothing mechanical; the player remembers |
| 18 | What does an unmarked draft count as? | Refused |

## Research behind this

Seven write-ups fed this proposal. They are attached to the chat as files, and each ends with the list of pages it was built from.

| Write-up | Main finding used here |
| --- | --- |
| 1. Avalon Digital's cards | The Hearthstone feel comes from random draws, a hidden hand of up to 10, drag-to-play and instant reveals in battle. The historical content is worth keeping; the delivery is not |
| 2. Hearts of Iron IV focus trees | One slot and a fully visible tree are what players praise. Long timers, early forks and free rewards are what they criticise |
| 3. Crusader Kings III technology | Steered chance works only over hundreds of rolls. A 30-turn game needs certain progress with a printed arrival turn |
| 4. Victoria 3 diplomacy | Named reasons and a fixed threshold make acceptance readable. Hidden terms cause most complaints about its computer players |
| 5. Total War and other trees | Three Kingdoms' deal screen, with a signed value per item and a control that fills in what is missing, is the model for ours |
| 6. Diplomacy bots | Working bots use five or six promise types and a trust number. Language models as diplomats are unreliable and open to typed manipulation |
| 7. Deal levers and valuation | Twilight Imperium's rule is the cleanest split: what resolves at once binds, and anything about the future can be broken |

Points the write-ups could not confirm are marked in the files. None of them carries a number in this proposal.
