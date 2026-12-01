// Phone and desktop mockups for the Milestone 4 UX plan (review tooling, not game code).
// Each mockup is HTML drawn over a real capture of the map, so sizes are true to a 412 px wide phone.

/** Opening forces by territory: [faction, units, attack-defence]. Positions are percentages of the phone map capture. */
const forces = {
  galicia: { at: [11, 25.5], sides: [["nic", 1, "4-6"]] },
  asturias: { at: [17, 17.6], to: [26.4, 21.8], sides: [["nic", 3, "10-18"], ["rep", 1, "2-5"]] },
  cantabria: { at: [42, 17.6], to: [39.2, 22.4], sides: [["rep", 1, "4-6"]] },
  "pais-vasco": { at: [66, 17.6], to: [49.6, 23], sides: [["rep", 1, "2-5"], ["nic", 1, "4-6"]] },
  navarra: { at: [73, 23.2], to: [57.4, 25.8], sides: [["nic", 3, "6-11"]] },
  "castilla-y-leon": { at: [30, 30.6], sides: [["nic", 2, "8-12"]] },
  aragon: { at: [62.4, 33.4], sides: [["nic", 2, "8-12"], ["rep", 1, "2-6"]] },
  catalunya: { at: [80.5, 31.4], sides: [["rep", 3, "6-16"]] },
  madrid: { at: [42.6, 38.6], sides: [["rep", 5, "12-23"]] },
  extremadura: { at: [21, 45], sides: [["rep", 1, "4-6"], ["nic", 1, "4-6"]] },
  valencia: { at: [65.5, 45], sides: [["rep", 2, "8-12"]] },
  "islas-baleares": { at: [89, 46.5], sides: [["rep", 1, "4-6"], ["sic", 1, "4-6"]] },
  andalucia: { at: [33, 56], sides: [["sic", 4, "18-24"], ["rep", 1, "4-6"]] },
  murcia: { at: [57.5, 52.6], sides: [["rep", 1, "4-6"]] },
  ceuta: { at: [26, 64.4], sides: [["sic", 3, "12-12"]] },
  melilla: { at: [47.5, 67.4], sides: [["sic", 2, "12-12"]] }
};

const centre = { "castilla-y-leon": [36.2, 31.3], "castilla-la-mancha": [45.1, 42.7], valencia: [64.3, 44.6], aragon: [62.4, 32.9], extremadura: [23.4, 45.1], catalunya: [79.8, 30.9], madrid: [40.2, 37.9] };

const badge = (id, { dim = [], only } = {}) => {
  const { at, sides, to } = forces[id];
  if (only && !only.includes(id)) return "";
  const rows = sides.map(([side, units, value]) => `<span class="f-${side}"><em>×${units}</em>${value}</span>`).join("");
  return `<div class="bdg${to && sides.length > 1 ? " flat" : ""}${dim.includes(id) ? " dim" : ""}" style="left:${at[0]}%;top:${at[1]}%">${rows}</div>`;
};

const leaders = () => `<svg class="p-lines" viewBox="0 0 100 100" preserveAspectRatio="none">${Object.values(forces).filter((force) => force.to).map(({ at, to }) => `<line x1="${at[0]}" y1="${at[1] + 1.6}" x2="${to[0]}" y2="${to[1]}"/>`).join("")}</svg>`;

const badges = (options) => (options?.only ? "" : leaders()) + Object.keys(forces).map((id) => badge(id, options)).join("");

const top = () => `<div class="p-top"><div class="p-chip"><i>Funds</i>40<small>+17</small></div><div class="p-chip"><i>Men</i>10k<small>+3k</small></div><div class="p-chip"><i>Goal</i>6 of 10</div></div>`;

const icon = {
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>',
  orders: '<path d="M4 6h2M10 6h10M4 12h2M10 12h10M4 18h2M10 18h10"/>',
  report: '<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'
};
const navItem = (on, key, label) => `<div class="p-nav${on === key ? " on" : ""}"><svg viewBox="0 0 24 24">${icon[key]}</svg>${label}</div>`;
const bar = (on = "map", orders = 0) =>
  `<div class="p-bar">${navItem(on, "map", "Map")}${navItem(on, "orders", `Orders${orders ? ` · ${orders}` : ""}`)}${navItem(on, "report", "Report")}${navItem(on, "more", "More")}<div class="p-end">End turn</div></div>`;

const map = ({ base = "phone-plain", shift = 94, inner = "", date = false, zoom = true }) =>
  `<div class="p-map"><div class="p-mapi" style="background-image:var(--img-${base});transform:translateY(calc(${-shift}*var(--u)))">${inner}</div>${date ? '<div class="p-date">Turn 1 · Late July 1936</div>' : ""}${zoom ? '<div class="p-zoom"><span>+</span><span>−</span></div>' : ""}</div>`;

const sheet = (height, body, cls = "") => `<div class="p-sheet ${cls}" style="height:calc(${height}*var(--u))">${body}</div>`;
const head = (title, sub, close = "Close") => `<div class="s-h"><h5>${title}${sub ? `<small>${sub}</small>` : ""}</h5><div class="s-x">${close}</div></div>`;
const row = ({ n, kind = "", title, sub, action, quiet, go }) =>
  `<div class="m-row">${n ? `<div class="n ${kind}">${n}</div>` : ""}<div class="t">${title}${sub ? `<small>${sub}</small>` : ""}</div>${action === "stepper" ? '<div class="stp"><span>−</span><b>1</b><span>+</span></div>' : action ? `<div class="a${quiet ? " q" : ""}">${action}</div>` : ""}${go ? '<div class="go">›</div>' : ""}</div>`;
const pin = (id, n, kind) => `<div class="pin ${kind}" style="left:${centre[id][0]}%;top:${centre[id][1]}%">${n}</div>`;
const arrow = (from, to) => `<svg class="p-arrows" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><marker id="ah" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#9e2b2b"/></marker></defs><line x1="${from[0]}" y1="${from[1]}" x2="${to[0]}" y2="${to[1]}" marker-end="url(#ah)"/></svg>`;

/** Desktop positions, as percentages of the desktop capture; the mockup crops it (see .desk .p-mapi). */
const deskAt = { galicia: [15.6, 14], asturias: [19.2, 3.6, "flat"], cantabria: [29.4, 3.6], "pais-vasco": [39, 5.4, "flat"], navarra: [42.8, 14.8], "castilla-y-leon": [26.3, 24], aragon: [41.1, 28.5], catalunya: [50, 24.3], madrid: [32.4, 35.4], extremadura: [21.6, 50], valencia: [42.6, 49.1], "islas-baleares": [54.1, 47.6], andalucia: [27.2, 69.5], murcia: [38.8, 62.2], ceuta: [24.2, 85], melilla: [33.3, 90.4] };
const deskBadges = () => Object.entries(deskAt).map(([id, [x, y, flat]]) => {
  const rows = forces[id].sides.map(([side, units, value]) => `<span class="f-${side}"><em>×${units}</em>${value}</span>`).join("");
  // The capture is 2.18 wide to 1 high and the map area 1.555 to 1; it is cropped from 38% across.
  const left = ((x / 100) * 2.18 * 508 - (2.18 * 508 - 790) * 0.38) / 790 * 100;
  return `<div class="bdg${flat ? " flat" : ""}${id === "madrid" ? "" : " dim2"}" style="left:${left.toFixed(1)}%;top:${y}%">${rows}</div>`;
}).join("");

const phone = (body, caption, label) => `<figure class="ph"><div class="ph-tag">${label}</div><div class="phone">${body}</div><figcaption>${caption}</figcaption></figure>`;

export const mockups = {
  map: phone(
    top() + map({ inner: badges() }) +
      sheet(300, head("Turn 1 · Late July 1936", "Hold the Republic together. You have 6 of the 10 territories you need.", "Briefing") +
        row({ title: "Madrid · 5 units", sub: "No order yet. They will dig in.", go: true }) +
        row({ title: "40 Funds to spend", sub: "Recruit or build in 6 places", go: true }) +
        row({ title: "3 aircraft on the ground", sub: "Madrid and Barcelona", go: true })) +
      bar("map"),
    "<b>The map and the turn.</b> Spain is wider than it is tall, so the map takes the top half and a card always has the bottom. One marker for each side in a territory; the territory is the tap target, not the marker. With nothing chosen, the card lists what still has no order.",
    "1 · Map"
  ),
  card: phone(
    top() + map({ base: "phone-selected", inner: badges({ dim: Object.keys(forces).filter((id) => id !== "madrid") }) }) +
      sheet(300, head("Madrid", "Yours · dug in, level 1 · pays 2 Funds and 1.2k men") +
        `<div class="s-note"><b>5 units</b> · attack 12 · defence 23 · <u>Choose units</u><br>Standing order: dig in</div>` +
        `<div class="s-grid"><div class="m-btn pri">Move or attack</div><div class="m-btn">Recruit</div><div class="m-btn">Build</div><div class="m-btn ghost">More…</div></div>`) +
      bar("map"),
    "<b>Pattern 1: tap a place, get its card.</b> The same card for every place and every force: a name, one line of facts, and what you can do there as big buttons. What the units will do if left alone is written down.",
    "2 · Place card"
  ),
  targets: phone(
    top() + map({ base: "phone-targets", zoom: false, inner: pin("castilla-y-leon", 1, "atk") + pin("castilla-la-mancha", 2, "join") + pin("valencia", 3, "join") + pin("aragon", 4, "join") + pin("extremadura", 5, "join") + pin("catalunya", 6, "join") }) +
      sheet(400, head("Move 5 units from Madrid", "Pick a place from the list or the map", "Back") +
        row({ n: 1, kind: "atk", title: "Castilla y León", sub: "Attack · about 1 chance in 7", go: true }) +
        row({ n: 2, kind: "join", title: "Castilla-La Mancha", sub: "Yours · no fighting", go: true }) +
        row({ n: 3, kind: "join", title: "Valencia", sub: "Yours · by rail", go: true }) +
        row({ n: 4, kind: "join", title: "Aragón", sub: "Join the fight there · by rail", go: true }) +
        row({ n: 5, kind: "join", title: "Extremadura", sub: "Join the fight there · by rail", go: true })) +
      bar("map"),
    "<b>Pattern 2: pick from a list.</b> Every choice in the game is a list of rows this size: where to go, what to recruit, what to build, where to fly. The numbers match pins on the map, so a row and a pin are the same target.",
    "3 · Choose a target"
  ),
  confirm: phone(
    top() + map({ base: "phone-selected", zoom: false, inner: arrow([40.2, 37.9], [35.6, 32.4]) + badges({ only: ["madrid", "castilla-y-leon"] }) }) +
      sheet(370, head("Attack Castilla y León", "5 units from Madrid, attack 12", "Back") +
        `<div class="s-fore"><b>About 1 chance in 7 to take it</b>Against 2 units, defence 12, dug in.<br>Add the Navarra column and it is 1 in 4.</div>` +
        `<div class="s-note">Madrid is left with no garrison.</div>` +
        `<div class="s-grid"><div class="m-btn acc wide">Give the order</div><div class="m-btn ghost wide">Choose somewhere else</div></div>`) +
      bar("map"),
    "<b>Then one card that says what will happen.</b> The forecast counts every order already aimed at the same place. Nothing is committed by the tap on the list; the order is given here, and it can be taken back until the turn ends.",
    "4 · Forecast and order"
  ),
  orders: phone(
    top() +
      sheet(690, head("Orders for turn 1", "3 given · Funds left 31 · Men left 9k") +
        `<div class="s-lab">Moves and attacks</div>` +
        row({ title: "Madrid → Castilla y León", sub: "Attack · 5 units · 1 chance in 7", action: "Remove", quiet: true }) +
        `<div class="s-lab">Recruiting and building</div>` +
        row({ title: "Infantry regiment at Madrid", sub: "6 Funds, 1k men · ready in 2 turns", action: "Remove", quiet: true }) +
        row({ title: "Mine at Madrid", sub: "3 Funds · pays 1.5 a turn from turn 3", action: "Remove", quiet: true }) +
        `<div class="s-lab">Everyone else</div>` +
        row({ title: "9 units dig in", sub: "Madrid, Cataluña, Valencia, Murcia, Cantabria", go: true }) +
        row({ title: "4 units keep attacking", sub: "Asturias, Aragón, Extremadura, Baleares", go: true }) +
        `<div class="s-grid" style="margin-top:auto"><div class="m-btn acc wide">Send orders and end the turn</div></div>`, "full") +
      bar("orders", 3),
    "<b>Pattern 3: one list of orders.</b> Moves, recruits, builds and air missions in one place, with one way to take any of them back. Units you gave no order are listed with what they will do, so nothing attacks without you seeing it.",
    "5 · Orders"
  ),
  recruit: phone(
    top() +
      sheet(690, head("Recruit at Madrid", "3 can start this turn · Funds 40 · Men 10k", "Done") +
        row({ title: "Infantry regiment · 4-6", sub: "6 Funds, 1k men · 2 turns", action: "stepper" }) +
        row({ title: "Militia column · 2-5", sub: "4 Funds, 3k men · next turn · costly to keep", action: "Add" }) +
        row({ title: "Security forces · 2-6", sub: "5 Funds, 1k men · next turn", action: "Add" }) +
        row({ title: "Cavalry regiment · 3-4", sub: "5 Funds, 1k men · 2 turns", action: "Add" }) +
        row({ title: "Artillery group", sub: "8 Funds, 1k men · 2 turns · helps an attack", action: "Add" }) +
        `<div class="s-lab">Not here yet</div>` +
        row({ title: "Tanks, trucks, anti-air", sub: "Madrid needs a Depot", go: true }) +
        row({ title: "Aircraft", sub: "Madrid has an Airfield · 3 types", go: true }), "full") +
      bar("map", 1),
    "<b>The same list for buying.</b> Recruit, Build and Air open this list in place of today's four tabs. One line of facts a row. What you can't have yet is folded into one row that says what it needs.",
    "6 · Recruit (same list)"
  ),
  report: phone(
    top() +
      sheet(690, head("Turn 1 · what happened", "Late July 1936", "Map") +
        `<div class="s-fore lost"><b>You lost Aragón and Andalucía</b>3,400 men lost on all sides. Madrid, Cataluña and Valencia held.</div>` +
        `<div class="s-lab">Who is winning · 10 territories to win</div>` +
        `<div class="s-score"><span class="f-nic" style="flex:5">North 5</span><span class="f-rep" style="flex:6">You 6</span><span class="f-sic" style="flex:3">South 3</span></div>` +
        `<div class="s-lab">Battles · 6</div>` +
        row({ title: "Andalucía · lost", sub: "The South attacked with 42 against 6", go: true }) +
        row({ title: "Aragón · lost", sub: "The North drove your garrison out", go: true }) +
        row({ title: "Asturias · no change", sub: "Stalemate · 1,000 men lost each", go: true }) +
        `<div class="s-grid" style="margin-top:auto"><div class="m-btn ghost">Next battle</div><div class="m-btn pri">Plan turn 2</div></div>`, "full") +
      bar("report"),
    "<b>The report reads top to bottom.</b> The headline first, then every side's score, then the battles worst first. Each battle opens the same card as a place, and Next battle walks through them in order.",
    "7 · Turn report"
  ),
  desktop: `<figure class="ph wide"><div class="ph-tag">8 · The same three patterns on a desktop</div><div class="desk">` +
    `<div class="p-top"><div class="p-date2">Turn 1 · Late July 1936</div><div class="p-chip"><i>Funds</i>40<small>+17</small></div><div class="p-chip"><i>Men</i>10k<small>+3k</small></div><div class="p-chip"><i>Goal</i>6 of 10 territories</div></div>` +
    `<div class="p-map"><div class="p-mapi" style="background-image:var(--img-desk-selected)">${deskBadges()}</div></div>` +
    `<div class="p-sheet">` + head("Madrid", "Yours · dug in, level 1 · pays 2 Funds and 1.2k men") +
    `<div class="s-note"><b>5 units</b> · attack 12 · defence 23 · <u>Choose units</u><br>Standing order: dig in</div>` +
    `<div class="s-grid"><div class="m-btn pri">Move or attack</div><div class="m-btn">Recruit</div><div class="m-btn">Build</div><div class="m-btn ghost">More…</div></div>` +
    `<div class="s-lab">Orders for turn 1 · 2</div>` +
    row({ title: "Infantry regiment at Madrid", sub: "6 Funds, 1k men · ready in 2 turns", action: "Remove", quiet: true }) +
    row({ title: "Mine at Madrid", sub: "3 Funds · pays 1.5 a turn from turn 3", action: "Remove", quiet: true }) + `</div>` +
    bar("map", 2) +
    `</div><figcaption><b>Desktop gets the same parts.</b> The card docks to the right, where there is room to keep the orders list under it. The buttons, lists and wording are the same components, so a player who learns one learns both, and hover adds nothing a tap doesn't give.</figcaption></figure>`
};
