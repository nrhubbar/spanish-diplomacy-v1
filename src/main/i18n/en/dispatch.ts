import { addMessages } from "../index";

/**
 * Field dispatches for battle results and unit statuses (`presentation/report/outcomeText.ts` says which
 * line may be used when): a staff officer's note, restrained and factual, past tense.
 *
 * Era-neutral, so Spain 1936 and Europe 1805 both read right: no aircraft, lorries, rail, wire or
 * radio. Factions are "the attackers" and "the defenders", never named: scenario faction names do not
 * all take "the". `{unit}` is a unit's name, `{losses}` a number of men.
 */
export const dispatch = addMessages({
  "dispatch.attackerEliminated.title": "Attacker eliminated",
  "dispatch.attackerEliminated.1": "The attack on {territory} failed. No attacking unit returned to its lines.",
  "dispatch.attackerEliminated.2": "The columns sent against {territory} were lost to the last unit.",
  "dispatch.attackerEliminated.3": "The attackers went forward at {territory} and did not come back.",
  "dispatch.attackerEliminated.4": "The assault on {territory} broke on its defences. None of the attackers came back.",
  "dispatch.attackerEliminated.5":
    "The defenders of {territory} stood firm. The force sent against them no longer exists.",
  "dispatch.attackerEliminated.city": "Nothing more has been heard of the columns sent against {city}.",

  "dispatch.attackerAttrition.title": "Attacker attrition",
  "dispatch.attackerAttrition.1":
    "The attack on {territory} gained no ground and cost {losses, plural, one {# man} other {# men}}.",
  "dispatch.attackerAttrition.2":
    "Repeated assaults on {territory} broke against prepared positions, at a cost of {losses, plural, one {# man} other {# men}}.",
  "dispatch.attackerAttrition.3":
    "The attackers pressed hard at {territory} all day and were held. They lost {losses, plural, one {# man} other {# men}}.",
  "dispatch.attackerAttrition.4":
    "No ground was won at {territory}, for the loss of {losses, plural, one {# man} other {# men}}.",
  "dispatch.attackerAttrition.city":
    "The approaches to {city} were under fire all day. The attack cost {losses, plural, one {# man} other {# men}} and was called off.",
  "dispatch.attackerAttrition.cityOrigin":
    "The line before {city} held through the day. The attackers returned to {origin} having lost {losses, plural, one {# man} other {# men}}.",

  "dispatch.attackerDemoralized.title": "Attacker demoralized",
  "dispatch.attackerDemoralized.1":
    "The assault on {territory} stalled under steady fire. The attackers fell back in disorder.",
  "dispatch.attackerDemoralized.2":
    "The defenders held {territory}. The attackers withdrew, shaken, and are in no state to attack again soon.",
  "dispatch.attackerDemoralized.3":
    "The attack on {territory} lost its nerve halfway. The survivors are regrouping, badly shaken.",
  "dispatch.attackerDemoralized.4":
    "Officers could not get the men forward again at {territory}. The attack was abandoned.",
  "dispatch.attackerDemoralized.cityOrigin":
    "The attack came apart short of {city}. Its columns are regrouping at {origin}.",

  "dispatch.bothDemoralized.title": "Both factions demoralized",
  "dispatch.bothDemoralized.1":
    "Neither faction could hold the field at {territory}. Both withdrew, shaken and short of ammunition.",
  "dispatch.bothDemoralized.2":
    "A day of confused fighting around {territory} settled nothing. Both factions are badly shaken.",
  "dispatch.bothDemoralized.3": "Both factions fought themselves to a standstill at {territory}.",
  "dispatch.bothDemoralized.4": "The fighting at {territory} ended with neither faction willing to go on.",
  "dispatch.bothDemoralized.city": "Fighting before {city} ended in exhaustion on both factions.",

  "dispatch.defenderDemoralized.title": "Defender demoralized",
  "dispatch.defenderDemoralized.1":
    "The line at {territory} gave way under steady pressure. Its defenders withdrew in poor order.",
  "dispatch.defenderDemoralized.2": "The defenders of {territory} were shaken and gave ground.",
  "dispatch.defenderDemoralized.3": "Resistance at {territory} faltered by evening. The defenders are badly shaken.",
  "dispatch.defenderDemoralized.4": "The defence of {territory} wavered, and its units fell back.",
  "dispatch.defenderDemoralized.retreat": "The defenders fell back from {territory} on {retreat}, shaken but intact.",
  "dispatch.defenderDemoralized.taken": "The attackers occupied {territory} after its defenders withdrew.",

  "dispatch.defenderExchange.title": "Exchange",
  "dispatch.defenderExchange.1":
    "Both factions paid heavily at {territory}. The attackers lost {losses, plural, one {# man} other {# men}}.",
  "dispatch.defenderExchange.2":
    "The fighting for {territory} was close and costly. The attackers lost {losses, plural, one {# man} other {# men}}.",
  "dispatch.defenderExchange.3":
    "Every position at {territory} was fought for. The attack cost {losses, plural, one {# man} other {# men}}.",
  "dispatch.defenderExchange.4":
    "The defenders of {territory} gave nothing away cheaply. The attackers lost {losses, plural, one {# man} other {# men}}.",
  "dispatch.defenderExchange.taken":
    "The attackers took {territory}, but the defenders contested every yard. The cost was {losses, plural, one {# man} other {# men}}.",
  "dispatch.defenderExchange.taken2":
    "{territory} has changed hands at heavy cost to both factions. The attackers lost {losses, plural, one {# man} other {# men}}.",
  "dispatch.defenderExchange.takenCity":
    "{city} was taken after a hard fight. No defending unit remains in {territory}.",

  "dispatch.defenderEliminated.title": "Defender eliminated",
  "dispatch.defenderEliminated.1": "None of the defenders of {territory} got away.",
  "dispatch.defenderEliminated.2": "The garrison of {territory} fought on until no unit was left.",
  "dispatch.defenderEliminated.3": "The defence of {territory} collapsed. Not one of its units escaped.",
  "dispatch.defenderEliminated.4": "The defenders of {territory} were destroyed where they stood.",
  "dispatch.defenderEliminated.taken": "{territory} has fallen. None of its defenders got away.",
  "dispatch.defenderEliminated.taken2": "The defences at {territory} were overrun. The attackers now hold the ground.",
  "dispatch.defenderEliminated.takenCity": "By nightfall the attackers held every road into {city}.",

  "dispatch.leftEmpty.1":
    "{territory} was left empty. The defenders were driven out, but no attacker had a unit left to hold it.",
  "dispatch.leftEmpty.2": "Several columns broke into {territory}, but none had a unit left to hold it.",
  "dispatch.leftEmpty.3": "No one holds {territory} tonight. The fighting left no one standing there.",
  "dispatch.leftEmpty.4": "{territory} was cleared of its defenders, and no attacker was left to stay.",

  "dispatch.demoralized.title": "Demoralized",
  "dispatch.demoralized.1": "{unit} is badly shaken and needs rest.",
  "dispatch.demoralized.2":
    "Reports from {territory} describe {unit} as tired and short of officers. It is in no state to attack.",
  "dispatch.demoralized.3": "Morale in {unit} is low after the fighting around {territory}.",
  "dispatch.demoralized.4": "{unit} has lost heart at {territory} and will not attack until rested.",

  "dispatch.dugIn.title": "Dug in",
  "dispatch.dugIn.1": "The defenders have dug in around {territory}.",
  "dispatch.dugIn.2": "The garrison has used the quiet to strengthen its positions at {territory}.",
  "dispatch.dugIn.3": "Earthworks now cover the approaches to {territory}.",
  "dispatch.dugIn.4": "Each quiet day makes {territory} harder to take.",
  "dispatch.dugIn.city": "Barricades and earthworks now cover the approaches to {city}.",

  "dispatch.recovered.title": "Recovered",
  "dispatch.recovered.1": "Rested and resupplied, {unit} is ready to fight again.",
  "dispatch.recovered.2": "{unit} has recovered its order at {territory}.",
  "dispatch.recovered.3": "After a quiet spell at {territory}, {unit} is steady again.",
  "dispatch.recovered.4": "Officers at {territory} report {unit} fit for action once more.",

  "dispatch.reinforcementArrived.title": "Reinforcement arrived",
  "dispatch.reinforcementArrived.1": "{unit} reached {territory} in time to join its defence.",
  "dispatch.reinforcementArrived.2": "Fresh troops of {unit} have joined the defence of {territory}.",
  "dispatch.reinforcementArrived.3": "{unit} arrived at {territory} and took up positions.",
  "dispatch.reinforcementArrived.4": "The garrison of {territory} was strengthened by {unit}.",
  "dispatch.reinforcementArrived.origin": "{unit} arrived from {origin} and took up positions in {territory}.",

  "dispatch.surrendered.title": "Surrendered",
  "dispatch.surrendered.1": "Cut off at {territory} with nowhere to fall back, {unit} laid down its arms.",
  "dispatch.surrendered.2": "With every road out of {territory} closed, {unit} surrendered.",
  "dispatch.surrendered.3": "{unit} surrendered at {territory} after its line of retreat was cut.",
  "dispatch.surrendered.4": "Surrounded at {territory}, {unit} gave up the fight."
} as const);
