import { addMessages } from "../index";

/**
 * The game screen's frame: the top and bottom bars, the card host, the map's spoken words and
 * More with its cards (Rules, Legend, Map layers, Settings). The planning screen loads it.
 */
export const shell = addMessages({
  "shell.bar.map": "Map",
  "shell.bar.orders": "Orders",
  "shell.bar.report": "Report",
  "shell.bar.more": "More",
  "shell.bar.endTurn": "End turn",
  "shell.bar.planTurn": "Plan turn {turn}",
  "shell.bar.newCampaign": "New campaign",
  "shell.card.close": "Close",

  "shell.map.instructions": "Drag, or hold W, A, S and D or the arrow keys, to move the map. Pinch, scroll or press plus and minus to zoom. Zero resets the view. Tab to a place and press Enter to open its card.",
  "shell.map.label": "{scenario} map",
  "shell.map.row": "{side}: {units, plural, one {# unit} other {# units}}, attack {attack}, defence {defence}",
  "shell.map.rowAircraft": "{side}: {units, plural, one {# unit} other {# units}}, attack {attack}, defence {defence}, {aircraft} aircraft",
  "shell.map.rowOnlyAircraft": "{side}: {aircraft} aircraft",
  "shell.map.marker": "{place}. {rows}",
  "shell.map.fold": "{count, plural, one {# more place} other {# more places}} with forces nearby",
  "shell.map.nearby": "Forces nearby",

  "shell.top.goal": "Goal",
  "shell.top.goalValue": "{held} of {needed}",
  "shell.top.goalSpoken": "Goal: {held} of {needed} territories",
  "shell.top.label": "{side}, {turn}",
  "shell.top.turn": "Turn {turn}",

  "shell.more.title": "More",
  "shell.more.rules": "Rules",
  "shell.more.legend": "Legend",
  "shell.more.layers": "Map layers",
  "shell.more.settings": "Settings",
  "shell.more.briefing": "Briefing",
  "shell.more.exit": "Exit game",
  "shell.more.exitConfirm": "Leave this game?",
  "shell.more.leave": "Leave",
  "shell.more.stay": "Stay",

  "shell.settings.size": "Text and buttons",
  "shell.settings.standard": "Standard",
  "shell.settings.large": "Large",
  "shell.settings.sound": "Sound",
  "shell.settings.timer": "This game has a turn timer of {minutes, plural, one {# minute} other {# minutes}}. It was set when the game began.",
  "shell.settings.allSettings": "Sources and credits",

  "shell.map.territories": "Territories",
  "shell.map.legendUnits": "Units: how many, attack-defence",
  "shell.map.battle": "Battle for {place}: {result}",
  "shell.legend.bounced": "Bounced move",
  "shell.legend.contested": "Contested",
  "shell.legend.destination": "Possible destination: its number is its row in the card",
  "shell.legend.disbanded": "Units lost or surrendered",
  "shell.legend.moved": "Completed move",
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
