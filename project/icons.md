# Icons and button words

A written guideline, not a check.

## Rules

- Every button label is one word. Where one word loses meaning, the heading or the plain-words line beside it carries the meaning; the button never does. A longer `aria-label` (a catalog key) may name the button for a screen reader.
- Main actions and menu rows are an icon plus the word (`MenuButton`, `ShellIcon`, `LucideIcon`; a plain button takes the `with-icon` class).
- No icon without a word, except Close: the x alone, with an `aria-label`.
- One icon per verb. Reuse before adding: look in `components/icons/lucide.tsx` (Lucide, ISC licence), `components/header/ShellIcon.tsx` and `components/icons/orderIcons.tsx` first. A new Lucide icon is appended at the end of `lucide.tsx`.
- Plain buttons that are not main actions (Take, Leave, Allow, Decline, Ask, Dismiss) may go without an icon.

## Verbs

| Verb | Icon | Where it is used |
| --- | --- | --- |
| Back | `ShellIcon back` (chevron) | card and screen back links |
| Close | `ShellIcon close` (x alone) | cards, sheets, panels |
| Send | `send` | chat, orders |
| Order | `OrderIcon give` | give the open order |
| Add | `plus` | add a force, start a game (New) |
| Remove, Delete | `trash-2` | one verb family: remove a queued item or a clause, delete a game |
| Change | `pencil` | change sent orders, change a treaty's terms |
| Undo, Take back, Withdraw, Keep | `undo-2` | undo a drop, take back an order or a treaty, keep a game |
| Retry | `rotate-ccw` | try a failed load again, reset sound |
| Reload | `rotate-cw` | reload the page |
| Install | `download` | install the app |
| Notify, Notice | `bell` | turn notifications on or off, give notice of a treaty's end |
| Copy | `copy` | copy the invite code |
| Link | `link` | copy the invite link |
| Share | `share-2` | share the invite |
| Code | `hash` | join with an invite code |
| Find | `search` | look a game up |
| Join, Open | `log-in` | open a game, sign in (Login) |
| Exit, Leave, Logout | `log-out` | leave the game, sign out, leave a treaty now |
| Play, Start, Continue, Resume, Plan | `play` | begin or carry on |
| End | `ShellIcon hourglass` (check once sent) | end the turn |
| Ready, Sent, Sign | `check` | ready, orders sent |
| Settings | `settings` | menu row |
| Credits | `scroll-text` | menu row |
| Guide | `ShellIcon book` | the Show me how menu row |
| Tutorial | `graduation-cap` | menu row |
| Local | `smartphone` or `monitor` | start screen |
| Online | `globe` | start screen |
| Mute, Unmute | `volume-x`, `volume-2` | sound |
| Home | `house` | the error screen |

Diplomacy verbs: Propose `scroll-text`, Demand `megaphone`, Sign and Confirm `check`, Refuse `ban`, Read `eye` (all in `lucide.tsx`, shown there with `IconWord`).
