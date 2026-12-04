# Milestone 4 playtest notes: the owner's answers (2026-12-04)

13 of 15 answered. 6.3 and 3.2 were left blank; 3.2 takes the page's default (the same pattern wherever a limit stops a unit).

## Map: the box on the order line and line colours (notes 1 and 6)
- **1.1** The box shows the chance only. The owner's note: "The box should look the same as the existing unit box, but there should also be a new row beneath it with percentage, only on max zoom." Read: at the district-name zoom, each attack line carries a box styled like the map's unit box, with the line's attack; at the map's maximum zoom a second row beneath it gives the chance to take the place.
- **1.2** Each line shows its own attack; all lines into one place show the same combined chance.
- **1.3** Attacks only: moves into an enemy or contested place.
- **1.4** Boxes appear where district names appear.
- **6.1** Bands by chance to take, with a fourth band: "4 bands, 0% should have its own color." So: impossible (0%), unlikely (below 30%), even (30 to 70%), likely (70% or more). Other moves stay in the side's colour.
- **6.2** Muted green, amber and red, and "This should be configured by scenario, so each scenario can choose the right hues for impossible, unlikely, even, and likely". Thresholds and hues are scenario data.

## Units that can't join a move (note 3)
- **3.1** A unit that can't join is greyed with the reason. The owner's note: "The reason should show up in the table in the unit's info pane (clicking on the i). but the unit should be greyed with a red train with a slash through it as the icon. tapping or hovering show the tool tip ({terr} is out of train capacity). Also please make sure all tooltip text is visible and aria approved. in one version the icon tool tips for the terr info table would be hidden within the table or below the table. Meaning a player couldn't actually read the tip."

## Ground Support (note 4)
- **4.1** Renamed **Air Support**.

## Battles with three or more sides (note 7)
- **7.1** What went wrong: "I had a game with 2 threeway attacks in the same turn; and in one of them I took the territory, and in the other one the other attacker took it. But I couldn't figure out what happened to my army, or why I had won one and lost the other."
- **7.2** Split the defence: the defender spreads its defence across the attackers in proportion to their attack, and each attacker fights its share. The owner's note: "This is also dependent on the attacker's diplomacy with eachother. unless both attackers are at war; this is a combined operation and the attacker is composed of multiple factions acting as 1. If the attackers don't have a military access treaty with eachother, and the attackers win, then the territory will be contested, and we have a diplomatic crisis on our hands (e.g. those nations will be at war unless they have a treaty or one of the m withdraws from the territory."
- **7.3** Standing battles in contested places follow the same rule.

## Shipping
- **8.1** Wait, and ship everything as one Milestone 5 commit.
- **8.2** Computer players learn the new battle rule in the same card; the battle goldens are regenerated. No sims unless the owner asks.
