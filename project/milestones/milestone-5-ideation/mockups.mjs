// Phone mockups and diagrams for the Milestone 5 plan page (review tooling, not game code).
const icon = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  x: icon("M6 6l12 12M18 6L6 18"),
  down: icon("M6 9l6 6 6-6"),
  chev: icon("M9 6l6 6-6 6"),
  tick: icon("M5 12l5 5 9-10"),
  move: icon("M4 12h14M13 6l6 6-6 6"),
  menu: icon("M4 6h16M4 12h16M4 18h16"),
  get: icon("M12 4v11M7 11l5 5 5-5M5 20h14"),
  chat: icon("M4 5h16v11H9l-5 4z"),
  pen: icon("M4 20l4-1 11-11-3-3L5 16z"),
  flask: icon("M9 3h6M10 3v6l-5 10h14L14 9V3"),
  users: icon("M9 8a3 3 0 110-.01M3 20c0-4 3-6 6-6s6 2 6 6M17 9a2.5 2.5 0 110-.01M16 14c3 0 5 2 5 5")
};
const flag = (a, b, c) => `<span class="mk-flag" aria-hidden="true"><i style="flex:1;background:${a}"></i><i style="flex:1;background:${b}"></i><i style="flex:1;background:${c}"></i></span>`;
const rep = flag("hsla(355,72%,42%,1)", "hsla(48,92%,52%,1)", "hsla(280,45%,36%,1)");
const nor = `<span class="mk-flag" aria-hidden="true"><i style="flex:1;background:hsla(355,72%,42%,1)"></i><i style="flex:2;background:hsla(48,92%,52%,1)"></i><i style="flex:1;background:hsla(355,72%,42%,1)"></i></span>`;
const R = "hsla(4,45%,66%,1)", N = "hsla(45,55%,70%,1)", S = "hsla(265,25%,70%,1)", C = "hsla(20,40%,68%,1)";

/** A tiny Spain: eight territories as polygons, coloured by holder. */
const spain = (h = 300) => `<svg viewBox="0 0 300 ${h}" aria-hidden="true">
<g stroke="rgb(36 29 24 / 55%)" stroke-width="1.2">
<path d="M20 60L90 50 96 100 30 110Z" fill="${N}"/><path d="M90 50L190 45 196 78 96 100Z" fill="${C}"/><path d="M96 100L196 78 210 150 105 160Z" fill="${N}"/>
<path d="M196 78L262 70 270 150 210 150Z" fill="${R}"/><path d="M105 160L210 150 232 215 118 222Z" fill="${R}"/><path d="M210 150L270 150 262 228 232 215Z" fill="${R}"/>
<path d="M30 110L96 100 105 160 118 222 44 228Z" fill="${C}"/><path d="M44 228L118 222 232 215 262 228 226 286 74 290Z" fill="${S}"/>
</g></svg>`;
const mark = (x, y, text, colour) => `<span class="mk-mark side" style="left:${x}%;top:${y}%;border-left-color:${colour}">${text}</span>`;
const pip = (x, y, colour, big = false) => `<span class="mk-pip${big ? " big" : ""}" style="left:${x}%;top:${y}%;background:${colour}"></span>`;
const places = [[19, 27, N], [48, 22, R], [51, 41, N], [78, 37, R], [56, 62, R], [82, 62, R], [24, 55, N], [52, 85, S]];
const level = (name, body, note) => `<figure class="mk-fig small"><div class="mk-tag">${name}</div><div class="mk short"><div class="mk-map">${spain()}${body}</div></div><figcaption>${note}</figcaption></figure>`;
const topbar = `<div class="mk-bar">${rep} REP 1 · Late July 1936<span class="sp"></span><span class="mk-chip">${I.menu}Menu</span></div>`;
const unitRow = (name, values) => `<div class="mk-u"><span class="mk-box"></span><span class="mk-nato"></span><b>${name}</b><span class="ad">${values}</span></div>`;
const cells = (hit) => Array.from({ length: 21 }, (_, n) => `<span class="${n <= 5 ? "lose" : n <= 12 ? "mid" : "win"}${n === hit ? " hit" : ""}">${n}</span>`).join("");

export const mockups = {
  mapLevels: `<div class="mock-row four">
${level("Level 4 · farthest", "", "<b>Nothing on the map</b> but who holds what. Contested ground is hatched.")}
${level("Level 3", places.map(([x, y, c], i) => pip(x, y, c, i === 4 || i === 7)).join(""), "<b>One pip per side</b>, larger for a stronger force. No numbers.")}
${level("Level 2 · today, minus ×N", places.slice(0, 6).map(([x, y, c], i) => mark(x, y, ["4-6", "2-5", "10-18", "6-16", "12-23", "8-12"][i], c)).join(""), "<b>Attack-defence only.</b> Boxes are dropped where they would crowd, largest territories first.")}
${level("Level 1 · closest", mark(40, 40, "Madrid · 5 units 12-23 ✈2", R) + mark(62, 70, "Valencia · 2 units 8-12", R), "<b>Full detail:</b> units, aircraft, district and (closest of all) city names.")}
</div>`,
  unitsFold: `<div class="mk"><div class="mk-hd">Madrid${I.x}</div><div class="mk-held">${rep}Republican Government</div><p class="mk-facts">Facts grid</p>
<div class="mk-fs">${I.chev}Units<small>7 · 2 orders · 4 waiting</small></div>
<div class="mk-fs">${I.chev}Recruit<small>1 in training</small></div><div class="mk-fs">${I.chev}Build<small>3 districts</small></div>
<p class="mk-p mk-soft">Closed when the card opens. One tap opens everything Revision 4 built: No order yet, the order rows, the order groups.</p></div>`,
  reportA: `<div class="mk">${topbar}<div class="mk-hd">Battle of Extremadura${I.x}</div>
<p class="mk-p"><b>Taken · Defender driven out</b></p>
<p class="mk-p" style="display:flex;align-items:center;gap:10px"><span class="mk-d20">14</span><span>Die 14 · Barricades −2 · General +1<br><b>Score 13 at 3:1</b></span></p>
<div class="mk-odds">${cells(13)}</div>
<p class="mk-p mk-soft">0–5 thrown back · 6–12 checked · 13–20 taken</p>
<div class="mk-row">Attacker<span class="r">Southern Command · lost 157</span></div><div class="mk-row">Defender<span class="r">Republic · lost 2,300</span></div>
<p class="mk-p mk-soft">The report takes the whole screen on a phone; the map returns on Close.</p></div>`,
  reportB: `<div class="mk">${topbar}<div class="mk-map" style="height:70px">${spain(120)}</div><div class="mk-sheet"><div class="mk-hd">Turn report${I.x}</div>
<div class="mk-fs">${I.down}Extremadura<small>Taken</small></div>
<p class="mk-p" style="display:flex;align-items:center;gap:10px"><span class="mk-d20">14</span><span><b>Score 13 at 3:1</b></span></p>
<table><thead><tr><th>Score</th><th style="text-align:right">Outcome</th></tr></thead><tbody><tr><th>0–5</th><td>Thrown back</td></tr><tr><th>6–12</th><td>Attack checked</td></tr><tr><th style="background:#f2c84b">13–20</th><td style="background:#f2c84b">Taken</td></tr></tbody></table>
<p class="mk-p mk-soft">A sheet at 92% height: a strip of map stays; the table is grouped into bands so it always fits.</p></div></div>`,
  firstA: `<div class="mk short">${topbar}<div class="mk-map">${spain()}${pip(56, 62, R, true)}${pip(48, 22, R)}${pip(78, 37, R)}${pip(82, 62, R)}
<span class="mk-ring" style="left:56%;top:62%"></span><span class="mk-coach" style="left:8%;top:6%">Your move<small>Madrid has 5 units waiting. Tap it.</small></span></div>
<div class="mk-bar"><span class="mk-chip">3 places waiting</span><span class="sp"></span><span class="mk-chip go">End turn</span></div></div>`,
  firstB: `<div class="mk short">${topbar}<div class="mk-map">${spain()}${places.slice(0, 6).map(([x, y, c], i) => mark(x, y, ["4-6", "2-5", "10-18", "6-16", "12-23", "8-12"][i], c)).join("")}</div>
<div class="mk-sheet"><div class="mk-hd">Your turn</div><div class="mk-row">${I.move}Madrid: 5 units, no orders${I.chev}</div><div class="mk-row">${I.move}Cataluña: 3 units, no orders${I.chev}</div><div class="mk-row">${I.flask}40 Funds unspent${I.chev}</div></div></div>`,
  tutorial: `<div class="mk short">${topbar}<div class="mk-map">${spain()}${pip(56, 62, R, true)}${pip(51, 41, N, true)}
<span class="mk-ring" style="left:51%;top:41%"></span><span class="mk-coach" style="left:30%;top:52%">Now tap Castilla y León<small>Step 3 of 6 · attack</small></span></div>
<div class="mk-bar"><span class="mk-chip">Skip the guide</span><span class="sp"></span><span class="mk-chip dark">3 / 6</span></div></div>`,
  pwa: `<div class="mk"><div class="mk-hd" style="justify-content:center;padding-top:22px">Spanish Diplomacy</div>
<div class="mk-btn main">New campaign</div><div class="mk-btn">Play online</div><div class="mk-btn">How to play</div><div class="mk-btn">${I.get}Install the app</div><div class="mk-btn">Settings</div>
<div class="mk-sheet" style="margin-top:12px;border:1px solid #241d18"><div class="mk-hd">Install on iPhone${I.x}</div><p class="mk-p">1. Tap <b>Share</b> in Safari.</p><p class="mk-p">2. Choose <b>Add to Home Screen</b>.</p><p class="mk-p mk-soft">Android and desktop install in one tap. Installed, the game runs full screen with no browser bars.</p></div></div>`,
  lobby: `<div class="mk"><div class="mk-hd">Online game${I.x}</div><p class="mk-p mk-soft">Spain, July 1936 · 24 hours a turn</p>
<p class="mk-p">Invite code <b style="font:700 1.2rem var(--serif);letter-spacing:0.08em">MOLA-7Q4K</b> <span class="mk-chip">Copy link</span></p>
<div class="mk-row"><span class="mk-dot" style="background:${R}"></span>Republican Government<span class="r">You (host)</span></div>
<div class="mk-row"><span class="mk-dot" style="background:${N}"></span>Northern Command<span class="r">Sam · joined</span></div>
<div class="mk-row"><span class="mk-dot" style="background:${S}"></span>Southern Command<span class="r">Open · or computer</span></div>
<div class="mk-btn main">Start the campaign</div><p class="mk-p mk-soft">Open seats become computer players when the host starts.</p></div>`,
  waiting: `<div class="mk short">${topbar}<div class="mk-map" style="height:150px">${spain(190)}</div>
<div class="mk-sheet"><div class="mk-hd">Orders sent</div><div class="mk-row">${rep}You<span class="r">Sent ${"✓"}</span></div><div class="mk-row">${nor}Sam<span class="r">Planning · 6 h left</span></div><div class="mk-row">${nor}Computer<span class="r">Ready</span></div>
<p class="mk-p mk-soft">The turn resolves when everyone has sent, or at the deadline. You can change your orders until then. A notification arrives when the report is ready.</p></div></div>`,
  manifest: `<div class="mk"><div class="mk-hd">Manifest${I.x}</div><p class="mk-p mk-soft">1 slot · a Foreign Office adds a second</p>
<div class="mk-fs">${I.down}People's Army<small>1 of 5 done</small></div>
<div class="mk-item done"><b>Militarise the militias</b><span>Done</span><small>Militia upkeep 1.5 → 1.0 Manpower</small></div>
<div class="mk-item on"><b>T-26 tanks</b><span>Turn 9</span><small>6 Funds · unlocks tank companies</small><span class="mk-prog"><i style="width:50%"></i></span></div>
<div class="mk-item"><b>International Brigades</b><span>6 Funds · 2 turns</span><small>Needs T-26 tanks, and a port you hold</small></div>
<div class="mk-item lock"><b>Revolutionary columns</b><span>Closed</span><small>Closed by Militarise the militias</small></div>
<div class="mk-fs">${I.chev}Common technology<small>0 of 6 · tradeable</small></div><div class="mk-fs">${I.chev}Foreign aid<small>0 of 4</small></div></div>`,
  treaty: `<div class="mk"><div class="mk-hd">Treaty with Northern Command${I.x}</div>
<div class="mk-fs">You ask<small>1 clause</small></div><div class="mk-item"><b>Passage through Aragón</b><span>4 turns</span><small>Your units pass without a battle</small></div>
<div class="mk-fs">You offer<small>1 clause</small></div><div class="mk-item"><b>Field radios</b><span>technology</span><small>They receive it finished, at once</small></div>
<div class="mk-chip" style="margin:2px 12px">${I.pen}Add a clause</div>
<div class="mk-score"><b>They would refuse: 2 short</b><br>Passage −9 · Field radios +5 · Trust 35 +2<br><span class="mk-chip" style="margin-top:4px">What would it take?</span></div>
<div class="mk-row">Your mark<span class="r"><span class="mk-chip dark">Signed</span> <span class="mk-chip">Refused</span> <span class="mk-chip">Abandon</span></span></div>
<p class="mk-p mk-soft">Marks are revealed in the turn's results.</p></div>`,
  chat: `<div class="mk"><div class="mk-hd">${nor}&nbsp;Northern Command${I.x}</div><p class="mk-p mk-soft">Guarded · trust 35 · computer</p>
<div class="mk-msg me">Will you attack Aragón next turn?</div><div class="mk-msg">Our eyes are on Madrid, not Aragón.</div>
<div class="mk-msg me">Why did you break the passage deal?</div><div class="mk-msg">Breaking it gave me 15% better odds at Madrid. Your trust was worth less than that.</div>
<div class="mk-row" style="border:1px solid #c9bba0;border-radius:18px;padding:0 12px;margin-top:8px"><span class="mk-soft">Message…</span><span class="r">${I.move}</span></div>
<div class="mk-bar" style="border-top:1px solid #c9bba0;border-bottom:0;margin-top:8px"><span class="mk-chip dark">${I.chat}Talk</span><span class="mk-chip">${I.pen}Treaties 1</span><span class="mk-chip">${I.users}Table</span></div></div>`,
  arch: `<div class="arch">
<p class="arch-lab">Solid green is live today. Dashed red is proposed for Milestone 5.</p>
<div class="arch-row"><div class="arch-box built"><b>Browser / installed app</b>Screens, map, the draft of your orders. PWA shell caches the app for instant start.</div><div class="arch-box new"><b>Remote client</b>Sign-in, calls, reconnects. Same GameClient port the local game uses today.</div></div>
<div class="arch-arrow">HTTPS actions ↓ &nbsp;·&nbsp; ↑ WebSocket: "game changed"</div>
<div class="arch-row"><div class="arch-box built"><b>CloudFront + S3</b>The website and scenario data, per stage.</div><div class="arch-box new"><b>Cognito</b>Sign-in; tokens checked by API Gateway before our code runs.</div><div class="arch-box new"><b>API Gateway HTTP</b>One POST route per action, rate limited.</div><div class="arch-box new"><b>API Gateway WebSocket</b>Push only.</div></div>
<div class="arch-row"><div class="arch-box new"><b>Game Lambda</b>Lobby, seats, orders, treaties, chat. Runs the same game service as local play.</div><div class="arch-box new"><b>Turn Lambda</b>Resolves a turn when all have sent or the deadline passes. Fetches fresh dice entropy.</div><div class="arch-box new"><b>Notify Lambda</b>Web push and email when a report is ready.</div></div>
<div class="arch-row"><div class="arch-box new"><b>DynamoDB</b>The only record of a game: seats, orders, turns, treaties, chat, the turn's entropy.</div><div class="arch-box new"><b>KMS GenerateRandom</b>Hardware random bytes, one call per turn.</div><div class="arch-box new"><b>EventBridge Scheduler</b>Turn deadlines.</div><div class="arch-box new"><b>CloudWatch</b>Logs, alarms, dashboard, budget alarm.</div></div>
</div>`,
  stages: `<div class="arch">
<div class="arch-row"><div class="arch-box built"><b>Your machine</b><code>npm run dev</code> the app with an in-process server (today).<br><code>npm run dev:server</code> the app against a local copy of the API.<br><code>npm run dev:remote</code> the local app against the dev stage.</div><div class="arch-box new"><b>dev stage</b>dev.spanish-diplomacy… Every push to <code>main</code> deploys here; e2e and a two-browser game run against it.</div><div class="arch-box built"><b>prod stage</b>spanish-diplomacy… Promoted from dev, after its checks pass.</div></div>
</div>`
};
