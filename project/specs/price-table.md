# Price table: first prices for items and clauses

Milestone 5 Revision 1, card `price-table`. Extends the price-per-roll-point table (Milestone 3 Revision 5, `project/milestones/milestone-3-rev-5-balance/static-tables.md`) from units and buildings to Manifest items and treaty clauses. The helper is `src/main/engine/economy/pricing.ts`; its tests are `src/test/economy/pricing.test.ts`. It is a tool for content authors and a consistency test. The engine never calls it during a game.

Sources: `project/milestones/milestone-5-initial-proposal.md` (cited "proposal" below) and the Milestone 3 documents cited by name. Numbers marked **PROPOSED** are not in any source; they are listed together at the end for the owner.

## 1. The payback rule

An item's first price is what its effect is worth per turn, times the payback turns:

```
price (Funds-equivalent) = round( valuePerTurn x paybackTurns )
paybackTurns = gameTurns x paybackShare = 30 x 0.15 = 4.5
```

- `gameTurns` = 30 and `paybackShare` = 15%: proposal, Principles table ("A decision pays back within about 15% of the game"), and the 30-turn game in Sizing and in the Milestone 3 answer R3B-7 (A).
- Proposal, Manifesting: "Prices follow the payback rule: 4 to 5 turns of what the item returns." 4.5 is the tenet's own arithmetic, 15% of 30, and sits in that range.
- An item that takes more than 3 turns to start is out of the table (proposal, Principles).

**Manpower.** One Manpower is priced at 1 Funds (`manpowerFunds` = 1). Source: `static-tables.md` section 3, "Manpower counted as 1". Prices are written as one Funds-equivalent number; a Manpower-only price is that number.

**Flow and one-off.** A flow effect (it returns something each turn) is priced at (value per turn) x 4.5. A one-off (a grant, a transfer) has no stream, so it is priced at its worth times `grantRatio` (PROPOSED 1.0: a grant costs what it is worth; a pure cash grant is therefore no bargain on its own), and the payback rule does not apply to it.

**Rounding, stated once.** A value of zero or less is priced at 0. A positive value rounds half up to a whole Funds-equivalent (4.5 becomes 5, 2.5 becomes 3), and never below `minimumPrice` (PROPOSED 1). Float error is absorbed before a tie is rounded (1e-9). A trade gain is rounded down first (the proposal says so), then paid over the payback turns.

**Refusals.** An unknown type, or any input that is not a finite number in its range, is refused with an error. It is never priced at zero.

## 2. Standing modifiers

The six existing effect kinds that the proposal lists under "Standing modifier". One roll point is valued per turn at `rollPointValuePerTurn`.

| Type | Formula (Funds-equivalent) | Inputs | Worked example | Source |
|---|---|---|---|---|
| `roll-modifier` | points x 0.45 x scope x 4.5 | points (roll points); scope (share of battles it touches, 0 to 1, exclusive of 0) | Fighter on Ground Support, +3 unopposed: 3 x 0.45 x 1 x 4.5 = 6.08, **6** | `static-tables.md` section 1: the fighter's +3 is 6 Funds. The fighter is the cheapest source of a roll point, 2.0 per point |
| `defence-roll` | points x 0.45 x scope x 4.5 | as above, for defenders | Fortifications, -2 to the attacker: 2 x 0.45 x 4.5 = 4.05, **4** | Section 1 of `static-tables.md` and the rev-3 content note 7 ("worth 2 on the die"). The table prices them 3 Funds + 2 Manpower = 5; the rule gives 4. See section 6 |
| `command-bonus` | points x 0.45 x scope x 4.5 | as above, for the command roll | One point on every battle: 0.45 x 4.5 = 2.03, **2** (hypothetical) | Proposal, "Each insurgent command has a claim to lead": a bonus, size not given |
| `rally` | manpowerPerTurn x 1 x 4.5 | Manpower restored each turn | One Manpower a turn: 1 x 1 x 4.5 = 4.5, **5** (hypothetical) | Proposal lists the type; its meaning is not defined. Taken here as Manpower restored a turn. Confirm against `manifest-engine` |
| `replenish-discount` | discount x replenishSpend x 4.5 | discount (0 to 1); Funds-equivalent a turn spent on replenishment | 25% off, with 8 Funds a turn replenished: 0.25 x 8 x 4.5 = 9, **9** (hypothetical) | Proposal lists the type; the size is set per item |
| `recruit-slots` | slots x spendPerSlot x 4.5 | slots added; Funds-equivalent a turn one slot lets through | One more slot in Barcelona, 1 Funds a turn through it: 1 x 1 x 4.5 = 4.5, **5** (hypothetical) | Proposal, Revolutionary columns: "one more recruit slot in Barcelona" |

Check: the rev-5 fighter row (+3 for 6 Funds) is reproduced by the `roll-modifier` row. The artillery row (+1 for 6 Funds) is not: the rule gives 2, because an artillery group's price also buys its attack, which a roll modifier does not count. The rule prices standalone modifiers only.

## 3. The seven new effect types

Proposal, "What an item can do": "Items reuse the effects the engine already resolves. Revision 2 adds seven effect types."

| Type | Formula (Funds-equivalent) | Inputs | Worked example | Source |
|---|---|---|---|---|
| `grant-units` | round(sum of count x unit cost x 1) | per unit: count; cost in Funds-equivalent (Funds + Manpower) | Two colonial veteran units at 8 (7 Funds + 1 Manpower): 2 x 8 x 1 = 16 | Unit costs: `static-tables.md` section 3 (colonial veterans 7+1). The proposal's draft price for Airlift is 5; see section 6 |
| `grant-stock` | round((funds + manpower x 1) x 1) | Funds and Manpower granted | 12 Funds now: 12 x 1 = 12 | Proposal, "Grant stock: 12 Funds now" |
| `grant-building` | round(sites x building cost x 1) | sites that lack the building; cost of one in Funds-equivalent | Fortifications in two parts of Madrid, 5 each (3 Funds + 2 Manpower): 2 x 5 x 1 = 10 | Proposal, Madrid Defence Junta; building cost `static-tables.md` / rev-3 note 7 |
| `unlocks-recruit` | round(spend x (newRatio / bestRatio - 1) x 4.5) | spend on units a turn (Funds-equivalent); attack per Funds of the unlocked unit and of the best one already recruitable | 10 Funds a turn; colonial veterans 0.75 against infantry 0.667 (4/6): 10 x (1.125 - 1) = 1.25; x 4.5 = 5.6, **6** | Attack per Funds, Manpower counted as 1: `static-tables.md` section 3. A unit no better than the best one already available is worth 0 |
| `cost-modifier` | saving x boughtPerTurn x 4.5 | saving per unit (Funds-equivalent); units or buildings of that kind bought a turn | Militia 4 to 3 Funds, one bought a turn: 1 x 1 x 4.5 = 4.5, **5** | Proposal, Revolutionary columns: "Militia cost falls from 4 to 3 Funds" |
| `battle-grade-modifier` | round(pointsSaved / 100 x armyFundsPerTurn x checkedShare x 4.5) | points of loss saved (0 to 100); Funds-equivalent of the army in the attacks each turn; share of those attacks that take the named result | Infiltration tactics, 5 points: 0.05 x 110 x 0.2 = 1.1; x 4.5 = 4.95, **5** | Proposal, Infiltration tactics, which has a 5 Funds draft price. The army and share are context inputs |
| `manifest-slots` | round(slots x slotValuePerTurn x 4.5) | slots added; Funds-equivalent a turn of the best item the slot then runs | Foreign Office, one slot, next item worth 2.2 a turn: 2.2 x 4.5 = 9.9, **10** | Proposal, Sizing: "The Foreign Office costs about 10 Funds" |

`battle-grade-modifier` never moves the roll (proposal), so the rule prices only the loss saved.

## 4. Clause types

Proposal, Diplomacy, "Clauses" lists eleven. Clause prices are the value to the party that receives the clause, and serve as the starting ask. Proposal, "How it scores a treaty" gives the value to a computer player; the rules below follow it where a number exists.

| Clause | Formula (Funds-equivalent) | Inputs | Worked example | Source |
|---|---|---|---|---|
| `funds-or-manpower` | round(funds + manpower x 1) | amounts | 6 Funds and 2 Manpower: **8** | Proposal scoring table: "Funds: face value"; Manpower "a scenario rate per point" (set to 1 here, as in `static-tables.md`) |
| `hand-over-ground` | round(incomeFundsPerTurn x 5) | income the transfer changes (the territory's income if it completes the territory) | Income 3 a turn: 3 x 5 = **15** | Proposal scoring table: "Ground: 5 turns of the income it changes" |
| `give-manifest-item` | round(itemPrice), or round(itemPrice / 2) if not on the receiver's plan | item price; whether it is on the receiver's plan | Item at 5 on plan: **5**; not on plan: 2.5, **3** | Proposal scoring table: "Its price if it is on the player's plan, half that if not" |
| `passage` | round(threatFundsPerTurn x turns) | threat the grantee could bring through the named territories, per turn; turns granted | Threat 2 a turn for 3 turns: 2 x 3 = **6** | Proposal scoring table gives the sign ("minus the threat the grantee could bring"). The threat number is an input. **PROPOSED formula** (no number in the source) |
| `trade-agreement` | round(floor(0.15 x smallerPartnerIncome) x 4.5) | the smaller partner's Funds income a turn | Smaller partner 8 Funds: floor(1.2) = 1 a turn; x 4.5 = 4.5, **5** | Proposal, "Trade agreements pay both sides": 15% of the smaller partner's Funds, rounded down. The computer's discount by trust is applied in the AI, not in the price |
| `subsidy` | round(fundsPerTurn x 4.5) | Funds paid each income step (once a turn) | 2 Funds a turn: 2 x 4.5 = 9 | Proposal, Clauses: "Pays a set amount at each income step"; payback rule |
| `non-aggression` | round(0.1 x threat x turns x trust / 100) | threat on the shared border (Funds-equivalent a turn); turns the promise runs; trust from 0 to 100 | Threat 6 a turn, 10 turns, trust 50: 0.1 x 6 x 10 x 0.5 = 3 | Proposal scoring table: "Base weight x threat on the shared border x turns x trust / 100". The base weight is **PROPOSED** at 0.1 |
| `joint-attack` | round(targetIncome x 5 x 0.5) | income of the target territory a turn | Target income 4 a turn: 4 x 5 x 0.5 = **10** | Ground rule from `hand-over-ground`; the 0.5 is **PROPOSED** |
| `act-for-me` | round(actionCost) | what the action costs the actor: its best plan with the action against its best plan without | Action costs the actor 7: **7** | Proposal, "Asking another faction to act": the planner's difference. A payment equal to the cost is the least the actor accepts (proposal scoring table: "payment, minus what the action costs it"). Formula **PROPOSED** |
| `leave-pact` | round(pactValuePerTurn x 4.5) | value of the pact the party leaves, a turn | Pact worth 2 a turn: 2 x 4.5 = 9 | Proposal scoring table: "Minus the value of the pact it leaves". Trust lost is not priced here. Formula **PROPOSED** |
| `open-books` | round(openBooksValuePerTurn x 4.5) | none (the view a turn) | 1 Funds a turn: 1 x 4.5 = **5** | Proposal lists the clause without a value. The 1 Funds a turn is **PROPOSED** |

## 5. Constants

Every number is a field of `PriceConstants`, passed to `suggestedPrice` as data. `DEFAULT_PRICE_CONSTANTS` mirrors this table; scenario data can override it later.

| Field | Value | Source |
|---|---|---|
| `gameTurns` | 30 | Proposal, Sizing; R3B-7 (A) |
| `paybackShare` | 0.15 | Proposal, Principles (tenet) |
| `manpowerFunds` | 1 | `static-tables.md` section 3 |
| `rollPointValuePerTurn` | 0.45 | **PROPOSED** (see the list) |
| `grantRatio` | 1 | **PROPOSED** |
| `groundTurns` | 5 | Proposal, scoring table |
| `tradeRate` | 0.15 | Proposal, trade agreements |
| `promiseBaseWeight` | 0.1 | **PROPOSED** |
| `jointAttackShare` | 0.5 | **PROPOSED** |
| `openBooksValuePerTurn` | 1 | **PROPOSED** |
| `minimumPrice` | 1 | **PROPOSED** |

## 6. Where the rule and the drafts disagree

The proposal says the drafts are first drafts and "the payback table sets the real ones." These checks are informational. They are not tuned to match.

| Item | Draft price | Rule | Note |
|---|---|---|---|
| Airlift across the Strait (two colonial veterans) | 5 | 8 | The grant is worth 16; the grant ratio of 1 gives 16. Draft is cheaper |
| Madrid Defence Junta (fortifications, two parts) | 2 | 10 | Draft is a setback price; the grant ratio does not know that |
| Infiltration tactics | 5 | 5 | Matches (section 3 example) |
| Foreign Office | about 10 | 10 | Matches (section 3 example, with 2.2 a turn as input) |
| Fortifications (defence roll) | 3 F + 2 M (5) | 4 | The rule gives 4 for 2 points. The existing price was set by hand |
| Fighter on Ground Support, +3 | 6 | 6 | Matches; it is also what calibrates `rollPointValuePerTurn` |

## 7. Proposed numbers, for the owner

Each has one line of reasoning.

1. **`rollPointValuePerTurn` = 0.45 Funds.** Chosen so the rev-5 fighter (+3 for 6 Funds, the cheapest roll point) reproduces under the payback rule (3 x 0.45 x 4.5 = 6.08).
2. **`grantRatio` = 1.** A one-off grant has no per-turn stream, so it is priced at its full worth (it was 0.5 in the first draft; the content review found that half price made cash grants a gift).
3. **`promiseBaseWeight` = 0.1.** At full trust a promise is worth a tenth of the border threat it covers each turn, so ten turns of a 6-Funds threat are worth 6.
4. **`jointAttackShare` = 0.5.** A promised attack is worth half the ground it names, because the giver can still choose not to attack.
5. **`openBooksValuePerTurn` = 1 Funds.** A standing view of a rival's treasury is worth about one Funds a turn; the clause then prices at 5.
6. **`minimumPrice` = 1.** A small positive value should not round to a free item.
7. **Passage formula** (threat x turns). The sign is in the source; the formula is the simplest reading of it.
8. **Act-for-me price = the actor's cost.** The actor accepts no less; a margin is for the payer to add.
9. **Leave-pact formula** (pact value x 4.5). Trust lost is left out of the price.
10. **`rally` means Manpower restored a turn.** The proposal names the type without defining it; confirm against `manifest-engine`.
11. **Hypothetical worked inputs** (command bonus of 1 point, the replenish spend, 1 Funds a turn through a recruit slot). They show the formula; the scenario sets the real values.

## 8. Alignment with the engine cards

The helper's type names are the proposal's. They are kept in a small local union, because the `manifest-engine` and `treaty-engine` cards define the real types. When those cards merge, the discriminant `type` of `PricedEffect` and `PricedClause` must be aligned with their types, and `PRICED_EFFECT_TYPES` and `PRICED_CLAUSE_TYPES` must match the engine's lists exactly.
