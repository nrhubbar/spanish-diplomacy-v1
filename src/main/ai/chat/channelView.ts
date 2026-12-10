import { diplomacyView } from "../../engine/diplomacy/view";
import type { ChatChannelKind, DiplomacyState, FactionId } from "../../engine/types";
import type { TreatyView } from "../diplomacy/facts";

/**
 * THE secrecy mechanism of talk. A computer plans every answer from a CHANNEL VIEW: its own view
 * of the board with the diplomacy cut down to what every member of the channel could know:
 * the public pacts, the public clauses of every treaty (a treaty with no public clause is not there),
 * the public drafts, the public trust ledger and the wars; and, in a pair channel only, the
 * agreements and drafts both members are party to. A secret pact, a secret clause (in an
 * otherwise public treaty too), a private draft, a queued ending and the game's salt are simply
 * not in it, so nothing the planner or the scorer it calls reads can differ with them: there is
 * no list of what to hide, only a view that does not hold it.
 *
 * The computer's own orders are the one private thing a plan may read, and only to say whether it
 * means to attack, to break a promise or to join an attack (`plan.ts`).
 */
export function channelViewOf(view: TreatyView, audience: readonly FactionId[], kind: ChatChannelKind): TreatyView {
  const full = view.state.diplomacy;
  if (full === undefined) return view;
  const shared = (members: readonly FactionId[]): boolean =>
    kind === "pair" && audience.every((side) => members.includes(side));
  const drafts = full.drafts.filter((draft) => shared(draft.parties));
  const treaties = full.treaties.filter((treaty) => shared(treaty.parties));
  const pacts = (full.pacts ?? []).filter((pact) => shared(pact.members));
  const rest: DiplomacyState = {
    ...full,
    drafts: full.drafts.filter((draft) => !drafts.includes(draft)),
    intents: [],
    pacts: (full.pacts ?? []).filter((pact) => !pacts.includes(pact)),
    treaties: full.treaties.filter((treaty) => !treaties.includes(treaty))
  };
  const open = diplomacyView(rest, undefined);
  const cut: DiplomacyState = {
    drafts: [...(open?.drafts ?? []), ...drafts],
    next: {},
    pacts: [...(open?.pacts ?? []), ...pacts],
    treaties: [...(open?.treaties ?? []), ...treaties],
    ...(open?.trust === undefined ? {} : { trust: open.trust }),
    ...(open?.wars === undefined ? {} : { wars: open.wars })
  };
  return { scenario: view.scenario, self: view.self, state: { ...view.state, diplomacy: cut } };
}
