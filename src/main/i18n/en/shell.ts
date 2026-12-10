import { addMessages } from "../index";

/**
 * The game screen's frame: the top and bottom bars, the card host, the map's spoken words, the
 * turn chip's card, and Menu with its cards (Rules, Legend, Map layers, Settings). The planning
 * screen loads it.
 */
export const shell = addMessages({
  "shell.bar.map": "Map",
  "shell.bar.orders": "Orders",
  "shell.bar.report": "Report",
  "shell.bar.endTurn": "End turn",
  "shell.bar.planTurn": "Start planning",
  "shell.bar.newCampaign": "New campaign",
  "shell.card.close": "Close",
  "shell.card.width": "Pane width",
  "shell.card.widthValue": "{width} pixels",

  "shell.map.instructions":
    "Drag, or hold W, A, S and D or the arrow keys, to move the map. Pinch, scroll or press plus and minus to zoom. Zero resets the view. Tab to a place and press Enter to open its card.",
  "shell.map.label": "{scenario} map",
  "shell.map.row": "{side}: {units, plural, one {# unit} other {# units}}, attack {attack}, defence {defence}",
  "shell.map.rowAircraft":
    "{side}: {units, plural, one {# unit} other {# units}}, attack {attack}, defence {defence}, {aircraft} aircraft",
  "shell.map.rowOnlyAircraft": "{side}: {aircraft} aircraft",
  "shell.map.marker": "{place}. {rows}",
  "shell.map.attacker": "Attacker, {row}",
  "shell.map.defender": "Defender, {row}",
  "shell.map.stack": "Units in {place}",

  "shell.top.label": "{side}, {turn}",
  "shell.top.world": "World",
  "shell.top.menu": "Menu",

  "shell.world.tabs": "World views",
  "shell.world.manifest": "Manifest",
  "shell.world.diplomacy": "Diplomacy",
  "shell.world.standing": "Standing",
  "shell.world.loading": "Loading.",
  "shell.world.manifestSoon": "Your side's projects will appear here.",
  "shell.world.diplomacySoon": "Treaties and talks will appear here.",

  "shell.turn.casualties": "Casualties since turn 1",
  "shell.turn.noCasualties": "None yet.",
  "shell.turn.men": "{men} men lost, all sides together.",
  "shell.turn.allSides": "All sides",
  "shell.turn.goal": "Your goal",

  "shell.more.title": "Menu",
  "shell.more.rules": "Rules",
  "shell.more.legend": "Legend",
  "shell.more.layers": "Map layers",
  "shell.more.settings": "Settings",
  "shell.more.briefing": "Briefing",
  "shell.more.exit": "Exit game",
  "shell.more.exitConfirm": "Leave this game?",
  "shell.more.leave": "Leave",
  "shell.more.stay": "Stay",

  "shell.settings.size": "Size",
  "shell.settings.standard": "Standard",
  "shell.settings.large": "Large",
  "shell.settings.sound": "Sound",
  "shell.settings.timer":
    "This game has a turn timer of {minutes, plural, one {# minute} other {# minutes}}. It was set when the game began.",
  "shell.settings.allSettings": "Credits",
  "shell.settings.turn": "Ending the turn",
  "shell.settings.reviewOrders": "Review orders before sending",
  "shell.settings.reviewOn": "End turn opens your orders first. Send orders ends the turn.",
  "shell.settings.reviewOff": "End turn sends your orders at once.",

  "shell.map.territories": "Territories",
  "shell.map.legendUnits": "Units: attack-defence",
  "shell.map.routeUnits": "{units, plural, one {# unit} other {# units}} moving",
  "shell.map.battle": "Battle for {place}: {result}",
  "shell.map.battlePlace": "Battle for {place}",
  "shell.map.attackLine":
    "{units, plural, one {# unit} other {# units}} attacking {place}, attack {attack}. {band}: {chance} chance to take it",
  "shell.map.attackLinePlain":
    "{units, plural, one {# unit} other {# units}} attacking {place}, attack {attack}. {chance} chance to take it",
  "shell.map.plannedAttacks": "Planned attacks",
  "shell.map.joinLine": "{units, plural, one {# unit} other {# units}} joining the fight for {place}, attack {attack}",
  "shell.forecast.impossible": "No chance",
  "shell.forecast.unlikely": "Unlikely",
  "shell.forecast.even": "Even chance",
  "shell.forecast.likely": "Likely",
  "shell.legend.forecastImpossible": "Attack with no chance to take the place (0%)",
  "shell.legend.forecastUnlikely": "Attack unlikely to take the place (below {even})",
  "shell.legend.forecastEven": "Attack with an even chance to take the place ({even} to {likely})",
  "shell.legend.forecastLikely": "Attack likely to take the place ({likely} or more)",
  "shell.legend.bounced": "Bounced move",
  "shell.legend.contested": "Contested",
  "shell.legend.destination": "Possible destination: its number is its row in the card",
  "shell.legend.disbanded": "Units lost or surrendered",
  "shell.legend.moved": "Completed move",
  "shell.legend.retreat": "Sent home or pushed back after a battle",
  "shell.legend.planned": "Planned move",
  "shell.legend.sea": "Sea crossing",
  "shell.legend.demoralized": "Demoralized: half values, cannot attack",
  "shell.legend.dugIn": "Dug in: one pip per level",
  "shell.legend.rail": "Stations and the rail network, lit where the selected units can ride",
  "shell.legend.mainRoad": "Main road",
  "shell.legend.track": "Track (minor road)",
  "shell.legend.pass": "Mountain pass",
  "shell.legend.aircraft": "Aircraft at their airfield (BOMB, FTR, RCN)",
  "shell.legend.general": "General with his units",
  "shell.legend.battle": "Battle: {result}",
  "shell.layer.battles": "Battles",
  "shell.layer.orderLines": "Order lines",
  "shell.layer.rail": "Rail",
  "shell.layer.roads": "Roads",
  "shell.layer.districts": "Districts"
} as const);
