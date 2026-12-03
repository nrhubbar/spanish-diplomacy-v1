import type { air } from "./air";
import type { app } from "./app";
import type { battle } from "./battle";
import type { buy } from "./buy";
import type { calendar } from "./calendar";
import type { card } from "./card";
import type { common } from "./common";
import type { dispatch } from "./dispatch";
import type { drag } from "./drag";
import type { feedback } from "./feedback";
import type { orders } from "./orders";
import type { refusals } from "./refusals";
import type { report } from "./report";
import type { rules } from "./rules";
import type { shell } from "./shell";
import type { summary } from "./summary";

/**
 * Every English message, by key: the type `MessageKey` comes from. Type-only on purpose: a
 * catalog loads with the code that imports it, never all at once. Add a new area here.
 */
export type English = typeof air & typeof app & typeof battle & typeof buy & typeof calendar & typeof card & typeof common & typeof dispatch & typeof drag & typeof feedback & typeof orders & typeof refusals & typeof report & typeof rules & typeof shell & typeof summary;
