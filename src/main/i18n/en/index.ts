import type { aiDiplomacy } from "./aiDiplomacy";
import type { air } from "./air";
import type { app } from "./app";
import type { battle } from "./battle";
import type { battleStory } from "./battleStory";
import type { buy } from "./buy";
import type { calendar } from "./calendar";
import type { card } from "./card";
import type { chat } from "./chat";
import type { chatScreen } from "./chatScreen";
import type { common } from "./common";
import type { crisis } from "./crisis";
import type { diplomacy } from "./diplomacy";
import type { diplomacyScreen } from "./diplomacyScreen";
import type { dispatch } from "./dispatch";
import type { drag } from "./drag";
import type { feedback } from "./feedback";
import type { goals } from "./goals";
import type { guide } from "./guide";
import type { info } from "./info";
import type { home } from "./home";
import type { hostRefusals } from "./hostRefusals";
import type { manifest } from "./manifest";
import type { manifestScreen } from "./manifestScreen";
import type { online } from "./online";
import type { onlineMore } from "./onlineMore";
import type { orders } from "./orders";
import type { pwa } from "./pwa";
import type { refusals } from "./refusals";
import type { remote } from "./remote";
import type { report } from "./report";
import type { rules } from "./rules";
import type { shell } from "./shell";
import type { summary } from "./summary";
import type { tutorial } from "./tutorial";
import type { unitBlock } from "./unitBlock";

/**
 * Every English message, by key: the type `MessageKey` comes from. Type-only on purpose: a
 * catalog loads with the code that imports it, never all at once. Add a new area here.
 */
export type English = typeof aiDiplomacy &
  typeof air &
  typeof app &
  typeof battle &
  typeof battleStory &
  typeof buy &
  typeof calendar &
  typeof card &
  typeof chat &
  typeof chatScreen &
  typeof common &
  typeof crisis &
  typeof diplomacy &
  typeof diplomacyScreen &
  typeof dispatch &
  typeof drag &
  typeof feedback &
  typeof goals &
  typeof guide &
  typeof home &
  typeof info &
  typeof hostRefusals &
  typeof manifest &
  typeof manifestScreen &
  typeof online &
  typeof onlineMore &
  typeof orders &
  typeof pwa &
  typeof refusals &
  typeof remote &
  typeof report &
  typeof rules &
  typeof shell &
  typeof summary &
  typeof tutorial &
  typeof unitBlock;
