import type { JSX } from "react";
import { requireFaction } from "../../engine/lookup";
import type { FactionId, GameState, Scenario, TerritoryId } from "../../engine/types";
import { cssVariables } from "../../components/style";
import { Flag } from "../../components/Flag";
import { ResourceChips } from "../../components/header/ResourceChips";
import { ShellIcon } from "../../components/header/ShellIcon";
import { TimerChip } from "../../components/header/TimerChip";
import { turnLabel } from "../../presentation/turn/calendar";
import { OnlineChip } from "../online/GameChip";
import { useOnlineGame } from "../online/OnlineContext";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import { turnChipLabel } from "../../presentation/screens/shell/turnChip";

/** The cards the top bar opens in the card host: the turn chip's (casualties and goal) and World. Menu has its own dialog. */
export type TopBarCard = "turn" | "world";

interface TopBarProps {
  /** Menu's dialog is open: its button reads expanded. */
  readonly menuOpen: boolean;
  /** Opens Menu's dialog. */
  readonly onMenu: () => void;
  /** Opens one of the bar's cards, or closes it when it is the one shown. */
  readonly onOpen: (card: TopBarCard) => void;
  /** A territory row of a resource's detail opens that place; without it the rows are text. */
  readonly onOpenPlace?: ((territoryId: TerritoryId) => void) | undefined;
  readonly scenario: Scenario;
  /** The bar's card in the card host, if one is: its button reads pressed. */
  readonly shown?: TopBarCard | undefined;
  /** The visible state of the player at the screen. */
  readonly state: GameState;
  /** The side whose bar this is; without one (a shared report) the chip shows only the turn. */
  readonly viewer?: FactionId;
}

/**
 * The top bar: the turn chip (the side's flag, "1 · Late July 1936", whose card holds the
 * casualties and the goal), the turn timer when the game has one, a chip for each resource
 * (named by the scenario: Funds, Manpower), World (every side's standing toward the win), then
 * Menu. On a phone the turn chip and Menu share the first row and the
 * resources and World the second; on a wide screen it is one row, Menu at the far right.
 */
export function TopBar({
  menuOpen,
  onMenu,
  onOpen,
  onOpenPlace,
  scenario,
  shown,
  state,
  viewer
}: TopBarProps): JSX.Element {
  const t = useT();
  const online = useOnlineGame();
  const faction = viewer === undefined ? undefined : requireFaction(scenario, viewer);
  const turn = turnLabel(scenario, state.turnNumber);
  return (
    <header
      aria-label={faction === undefined ? turn : t("shell.top.label", { side: faction.name, turn })}
      className="top-bar"
    >
      {/* Named by what it shows (WCAG 2.5.3, label in name): the side's abbreviation, then the turn and date. */}
      <button
        aria-pressed={shown === "turn"}
        className="top-side top-turn"
        onClick={() => {
          onOpen("turn");
        }}
        type="button"
        {...(faction === undefined ? {} : { style: cssVariables({ "--faction-color": faction.color }) })}
      >
        {faction === undefined ? null : (
          <>
            <strong className="top-side-name">
              <Flag faction={faction} />
              {faction.abbreviation}
            </strong>{" "}
          </>
        )}
        <span className="top-side-turn">{turnChipLabel(scenario, state.turnNumber)}</span>
      </button>
      {/* An online game's deadline is the server's: its chip takes the turn timer's place. */}
      {online === undefined ? <TimerChip scenario={scenario} state={state} /> : <OnlineChip />}
      <div className="top-stats">
        <ResourceChips
          onOpenPlace={onOpenPlace}
          scenario={scenario}
          state={state}
          {...(viewer === undefined ? {} : { viewer })}
        />
        <button
          aria-pressed={shown === "world"}
          className="top-chip top-button top-world"
          onClick={() => {
            onOpen("world");
          }}
          type="button"
        >
          <ShellIcon name="sides" />
          <span className="top-button-word">{t("shell.top.world")}</span>
        </button>
      </div>
      <button
        aria-expanded={menuOpen}
        aria-haspopup="dialog"
        className="top-chip top-button top-menu"
        onClick={onMenu}
        type="button"
      >
        <ShellIcon name="menu" />
        <span className="top-button-word">{t("shell.top.menu")}</span>
      </button>
    </header>
  );
}
