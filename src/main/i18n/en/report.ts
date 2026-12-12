import { addMessages } from "../index";

/**
 * The turn report's lines: moves, contested ground, building, recruiting, generals, morale and
 * weather. Each row sits under its faction's heading, so a row names no faction of its own unless the
 * faction is the news. Past tense, one fact per sentence, no colon-and-clause.
 */
export const report = addMessages({
  "report.noUnits": "{side} had no units to order.",
  "report.held": "{unit} held.",
  "report.notCarriedOut": "An order was not carried out. {reason}",
  "report.recovered": "{unit} recovered its morale in {territory}.",
  "report.battleFor": "Battle for {territory}: {result}.",
  "report.battleOnRoad": "Battle on the road between {places}: {result}.",

  "report.moved": "{units}, {from} to {to}.",
  "report.reinforced": "{units} reinforced {to} from {from}.",
  "report.turnedBackBy": "{units} {count, plural, one {was} other {were}} turned back at {to} by {sides}.",
  "report.turnedBackStandoff":
    "{units} {count, plural, one {was} other {were}} turned back at {to}. {sides} also tried to enter.",
  "report.turnedBackHeadOn": "{units} met {sides} head-on and {count, plural, one {was} other {were}} turned back.",
  "report.from": "{side} (from {places})",
  "report.fellBack": "{count, plural, one {It} other {They}} fell back to {territory}.",
  "report.lostBehind":
    "{captor} took {from} behind {count, plural, one {it, and it was lost} other {them, and they were lost}}.",
  "report.impossibleOrder":
    "{units} {count, plural, one {was} other {were}} disbanded after an impossible order. {reason}",

  "report.withdrew": "{unit} withdrew from {from} to {to}.",
  "report.pathSurrender": "{unit} was cut off in {from} and surrendered.",
  "report.railDamaged": "Fighting damaged the railway at {district}, from level {before} to {after}.",
  "report.pocketCut":
    "{count, plural, one {# unit is} other {# units are}} cut off in {territory}, in a pocket of {districts}.",
  "report.territoryFlipped": "{side} holds all of {territory}.",

  "report.buildStarts": "Paid {amount} for {project} at {district}. Work starts this turn.",
  "report.buildWaits":
    "Paid {amount} for {project} at {district}. It starts after {ahead, plural, one {# other build} other {# other builds}}.",
  "report.buildProgressed": "{project} at {district}, {done} of {turns} turns done.",
  "report.built": "{project} built at {district}.",
  "report.raisedTo": "{project} at {district} raised to level {level}.",
  "report.raisedOne": "{project} at {district} raised a level.",
  "report.forfeited": "Unfinished {project} at {district} passed from {previous} to {next}.",
  "report.forfeitedPaid": "The {amount} paid for it is lost.",
  "report.notBuilt": "{project} at {district} was not built. {reason}",
  "report.refunded": "{amount} refunded.",
  "report.income": "Income from territories held whole: {amount}.",
  "report.incomeRaids": "Raids cut {amount}.",
  "report.upkeep": "Upkeep cost {amount}.",
  "report.upkeepShort": "{amount} went unpaid.",
  "report.menLeft":
    "{men, plural, =0 {No more men could leave.} one {# man left his unit.} other {# men left their units.}}",

  "report.generalDied": "{general} was killed when his unit broke in {territory}.",
  "report.generalSacked": "{general} was relieved of command.",
  "report.generalDue": "{general} was called to command. He arrives on turn {turn}.",
  "report.generalArrived": "{general} took command in {territory}.",

  "report.rested": "{unit} rested and is no longer fatigued.",
  "report.exhausted": "{unit} attacked until exhausted (fatigue {fatigue}) and is demoralized.",
  "report.tiring": "{unit} is tiring from the attack (fatigue {fatigue}).",
  "report.rallied":
    "{general} rallied {count, plural, one {# demoralized unit} other {# demoralized units}} in {territory}.",

  "report.leg": "{place} ({mode})",
  "report.travelled": "{units} travelled {route}.",
  "report.stayed": "{units} stayed in {from}. {reason}",
  "report.shipsPutToSea":
    "{units} {count, plural, one {was} other {were}} no longer welcome in the port at {from} and put to sea in {to}.",
  "report.shipsLost": "{units} {count, plural, one {was} other {were}} lost when the port at {place} fell.",
  "report.tooFar": "{to} was too far to reach this turn.",
  "report.trainsFull": "The trains at {station} were full.",
  "report.trainsShort":
    "The trains at {station} had {left, plural, one {# place} other {# places}} for {places} units.",
  "report.portFull": "The port at {to} had no room left.",
  "report.laneUsed": "The sea lane to {to} already carried a landing.",
  "report.fleetInTheWay": "An enemy fleet barred the way to {to}.",
  "report.cannotFight": "With no fighting unit, it could not enter {to} alone.",
  "report.intercepted":
    "{units} stopped in {at} on the way to {to}. {sides} entered it, so {count, plural, one {it} other {they}} will defend it.",

  "report.trainingStarted": "{unit} began training at {place} for {price}. Ready in {turns}.",
  "report.trainingDone": "{unit} finished training at {place}. It can move next turn.",
  "report.trainingPaused": "{unit} stopped training at {place} while {territory} is contested.",
  "report.notRaised": "{type} at {place} was not raised. {reason}",
  "report.replenished": "{unit} took in {men} men for {price}.",
  "report.replenishedRecovered": "{unit} took in {men} men for {price} and recovered its morale.",
  "report.notReplenished": "{unit} was not replenished. {reason}",
  "report.disbanded": "{unit} was disbanded in {territory}.",

  "report.weather": "Weather on turn {turn}: {zones}.",
  "report.weatherZone": "{zone} {weather}",
  "report.weatherRolled": "The weather for turn {turn} is set.",
  "report.timeRanOut":
    "{side}'s time ran out: {count, plural, =0 {every unit had an order} one {# unit held} other {# units held}}.",
  "report.lateOther": "{side} did not send orders in time.",
  "report.lateNoneSaved": "You did not send orders in time, and no orders were saved.",
  "report.lateSaved": "You did not send orders in time. Your saved orders were used.",
  "report.lateHeld": "{count, plural, one {# unit} other {# units}} without orders held.",
  "report.frostbite": "{unit} lost {men} men to frostbite in {place}.",
  "report.frostbiteBroke": "{unit} lost {men} men to frostbite in {place} and broke up."
} as const);
