import type { Scenario } from "../engine/types";
import type { GameView } from "../game/types";

/** The scenario the guide is written for. */
export const tutorialScenarioId = "spanish-civil-war-1936-tutorial";

/**
 * Whether a game can have the guide: one the local host made (its ids begin `local-`; an online
 * game's come from the server, so it never matches), of the scenario the guide is written for,
 * with exactly one person at this device. The guide's entrances only ask; this decides.
 */
export function canGuide(scenario: Pick<Scenario, "id">, game: Pick<GameView, "assignments" | "gameId">): boolean {
  return (
    game.gameId.startsWith("local-") &&
    scenario.id === tutorialScenarioId &&
    Object.values(game.assignments).filter((kind) => kind === "local-human").length === 1
  );
}
