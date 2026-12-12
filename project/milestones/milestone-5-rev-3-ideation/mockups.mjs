// Phone mockups for the Milestone 5 Revision 3 questions (review tooling, not game code).
const icon = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  x: icon("M6 6l12 12M18 6L6 18"),
  back: icon("M15 6l-6 6 6 6"),
  down: icon("M6 9l6 6 6-6"),
  right: icon("M9 6l6 6-6 6"),
  cog: icon(
    "M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7M10.3 2.5h3.4l.5 2.6 2.2 1.3 2.5-.9 1.7 2.9-2 1.8v2.6l2 1.8-1.7 2.9-2.5-.9-2.2 1.3-.5 2.6h-3.4l-.5-2.6-2.2-1.3-2.5.9-1.7-2.9 2-1.8v-2.6l-2-1.8 1.7-2.9 2.5.9 2.2-1.3z"
  ),
  sun: icon("M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"),
  pause: icon("M8 5v14M16 5v14"),
  hammer: icon("M14 4l6 6-3 3-6-6zM11 7l-8 8 3 3 8-8"),
  flagI: icon("M5 21V4h11l-2 4 2 4H5"),
  install: icon("M12 3v12M7 10l5 5 5-5M4 20h16"),
  exit: icon("M10 4H4v16h6M14 8l4 4-4 4M18 12H9"),
  link: icon("M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"),
  send: icon("M4 12l16-8-6 16-3-7z"),
  pen: icon("M4 20h4L19 9l-4-4L4 16zM13 7l4 4"),
  plus: icon("M12 5v14M5 12h14")
};
const flag = (colours, across = false) =>
  `<span class="mk-flag" style="flex-direction:${across ? "row" : "column"}">${colours.map((c) => `<i style="background:${c}"></i>`).join("")}</span>`;
const F = {
  france: flag(["hsla(225,70%,35%,1)", "hsla(40,30%,96%,1)", "hsla(355,72%,45%,1)"], true),
  uk: flag(["hsla(225,60%,30%,1)", "hsla(355,72%,45%,1)", "hsla(225,60%,30%,1)"]),
  austria: flag(["hsla(48,92%,52%,1)", "hsla(0,0%,12%,1)"]),
  russia: flag(["hsla(40,30%,96%,1)", "hsla(225,60%,40%,1)", "hsla(355,72%,45%,1)"]),
  spain: flag(["hsla(355,72%,42%,1)", "hsla(48,92%,52%,1)", "hsla(355,72%,42%,1)"])
};
const head = (title, left = I.back) => `<div class="mk-hd">${left}<span>${title}</span><span class="sp"></span>${I.x}</div>`;

// 1. Credits
const creditsRows = `${head("Credits")}
<div class="mk-h3">${I.down}Music<small>4 works</small></div>
<table><thead><tr><th>Work</th><th>By</th><th>Licence</th></tr></thead><tbody>
<tr><td><a>Shadows and Dust</a></td><td>Scott Buckley</td><td>CC BY 4.0</td></tr>
<tr><td><a>Memories Of Stone</a></td><td>Scott Buckley</td><td>CC BY 4.0</td></tr>
</tbody></table>
<div class="mk-h3">${I.down}Fonts<small>1 work</small></div>
<table><tbody><tr><td><a>Source Serif 4</a></td><td>Adobe</td><td>OFL 1.1</td></tr></tbody></table>
<div class="mk-h3">${I.right}Sound effects<small>12 works</small></div>
<div class="mk-h3">${I.right}Icons<small>1 work</small></div>
<div class="mk-h3">${I.right}Maps<small>3 works</small></div>
<div class="mk-h3">${I.right}Software<small>41 works</small></div>`;

const creditsCards = `${head("Credits")}
<div class="mk-h3">${I.down}Music<small>4 works</small></div>
<div class="mk-card"><b>Shadows and Dust</b><small>Scott Buckley · CC BY 4.0</small><a>${I.link} Source</a></div>
<div class="mk-card"><b>Memories Of Stone</b><small>Scott Buckley · CC BY 4.0</small><a>${I.link} Source</a></div>
<div class="mk-h3">${I.down}Fonts<small>1 work</small></div>
<div class="mk-card"><b>Source Serif 4</b><small>Adobe · OFL 1.1</small><a>${I.link} Source</a></div>
<div class="mk-h3">${I.right}Sound effects<small>12 works</small></div>
<div class="mk-h3">${I.right}Software<small>41 works</small></div>`;

// 2. Earnings with Trade
const ledger = (expanded) => `${head("Earnings", "")}
<table><thead><tr><th colspan="2">Territories</th><th style="text-align:right">Funds</th></tr></thead><tbody>
<tr><td colspan="2">Île-de-France <small>4/4 held</small></td><td class="n">+14</td></tr>
<tr><td colspan="2">Normandie <small>3/3 held</small></td><td class="n">+9</td></tr>
<tr><td colspan="2">Lombardia <small>2/3 held</small></td><td class="n">+6</td></tr>
</tbody></table>
<table><thead><tr><th colspan="2">Trade</th><th style="text-align:right">Funds</th></tr></thead><tbody>
<tr><td colspan="2">${F.spain} Spain ${expanded ? I.down : I.right}</td><td class="n">+3</td></tr>
${
  expanded
    ? `<tr class="sub"><td colspan="2">Trade treaty, turn 4 on. 10% of the smaller income: Spain 34, you 52</td><td class="n">+3</td></tr>
<tr class="sub"><td colspan="2">Linked by the border at Pyrénées</td><td></td></tr>`
    : ""
}
<tr><td colspan="2">${F.austria} Austria ${I.right}</td><td class="n">+2</td></tr>
</tbody></table>
<table><thead><tr><th colspan="2">Spending</th><th></th></tr></thead><tbody>
<tr><td colspan="2">Upkeep</td><td class="n">−11</td></tr>
<tr class="tot"><td colspan="2">Next turn</td><td class="n">+23</td></tr>
</tbody></table>`;

// 3, 4. Menu and Settings
const menuAfter = `${head("Menu", "")}
<div class="mk-row">${I.cog}<span>Settings</span></div>
<div class="mk-row">${I.flagI}<span>Recruitment</span></div>
<div class="mk-row">${I.hammer}<span>Building</span></div>
<div class="mk-row">${I.pause}<span>Pause</span></div>
<div class="mk-row">${I.install}<span>Install</span></div>
<div class="mk-row" style="color:#7d2f2a">${I.exit}<span>Exit</span></div>
<p class="mk-note" style="margin-top:8px">Gone: Rules, Legend, Briefing, Map layers. The gear replaces the sun-like icon (${I.sun}).</p>`;

const settingsMap = `${head("Settings")}
<div class="mk-h3">${I.right}Sound</div>
<div class="mk-h3">${I.right}Text</div>
<div class="mk-h3">${I.down}Map</div>
<div class="mk-row"><span class="sp">Units</span><span class="mk-sw"></span></div>
<div class="mk-row"><span class="sp">Districts</span><span class="mk-sw off"></span></div>
<div class="mk-row"><span class="sp">Roads</span><span class="mk-sw off"></span></div>
<div class="mk-row"><span class="sp">Orders</span><span class="mk-sw"></span></div>
<div class="mk-row"><span class="sp">Battles</span><span class="mk-sw"></span></div>
<div class="mk-h3">${I.right}Legend</div>`;

// 5. Diplomacy
const dipMenu = `<div class="mk-hd">${I.back}<span style="font:600 .85rem var(--sans)">Back</span><span class="sp"></span>${I.x}</div>
<div class="mk-h3">${F.uk} Treaty with United Kingdom</div>
<div class="mk-h3">You ask</div>
<div class="mk-chips">${["Payment", "Subsidy", "Territories", "Item", "Access", "Trade", "Peace", "Defence", "Coalition", "Join", "Attack", "Service", "Withdraw", "Books"]
  .map((w, i) => `<span class="mk-chip${i === 2 ? " on" : ""}">${w}</span>`)
  .join("")}</div>
<p class="mk-note">Fourteen kinds, one word each. The sentence under the builder still says it in full.</p>`;

const dipTerritory = `<div class="mk-hd">${I.back}<span style="font:600 .85rem var(--sans)">Back</span><span class="sp"></span>${I.x}</div>
<div class="mk-h3">You ask: Territories</div>
<div class="mk-sel"><span class="sp">Hannover</span>${I.down}</div>
<p class="mk-note">United Kingdom holds 3 of Hannover's 5 districts: all 3 change hands.</p>
<div class="mk-h3">You offer: Access</div>
<p class="mk-note">United Kingdom's armies may cross all your territories while the treaty lasts. No places to pick.</p>
<div class="mk-bar"><button class="mk-btn main">${I.send}Send</button></div>`;

// 9. Terms
const termsTable = `${head("Treaty")}
<div class="mk-h3">Terms<small>8 turns</small></div>
<table><thead><tr><th>From</th><th>Gives</th><th>To</th></tr></thead><tbody>
<tr><td>${F.uk} UK</td><td>Hannover</td><td>${F.france} France</td></tr>
<tr><td>${F.france} France</td><td>40 Funds</td><td>${F.uk} UK</td></tr>
<tr><td>${F.france} France</td><td>Access</td><td>${F.uk} UK</td></tr>
<tr><td>Both</td><td>Peace</td><td>Both</td></tr>
</tbody></table>`;

const termsColumns = `${head("Treaty")}
<div class="mk-h3">Terms<small>8 turns</small></div>
<table><thead><tr><th>${F.uk} UK gives</th><th>${F.france} France gives</th></tr></thead><tbody>
<tr><td>Hannover</td><td>40 Funds</td></tr>
<tr><td></td><td>Access</td></tr>
<tr><td colspan="2" style="text-align:center">Peace, both ways</td></tr>
</tbody></table>`;

// 11. Names
const chatName = `${head("Chat")}
<div class="mk-chat">
<div class="mk-msg"><div class="mk-from">Kevin (${F.uk})</div>Hannover for peace?</div>
<div class="mk-msg"><div class="mk-from">Vasily (${F.russia})</div>Not while I march on Ulm.</div>
<div class="mk-msg me"><div class="mk-from">You (${F.france})</div>Deal, Kevin.</div>
<div class="mk-msg"><div class="mk-from">Austria (${F.austria}) · computer</div>We stand with Russia.</div>
</div>
<div class="mk-in">Write a message</div>`;

const nameSetup = `${head("Your name", "")}
<p class="mk-note">Other players see this name in chat and in the lobby. Nobody else can take it.</p>
<div class="mk-in" style="color:#241d18">Colton${"&nbsp;".repeat(2)}<span style="margin-left:auto;color:#3c6b3c;font-weight:700">Free</span></div>
<p class="mk-note">3 to 20 letters, numbers, spaces or hyphens.</p>
<div class="mk-bar"><button class="mk-btn main">${I.pen}Save</button></div>`;

// 6. Sea zones (schematic)
const land = `
<path class="land" d="M70 10 L88 12 L92 30 L86 48 L74 52 L66 40 L70 26Z"/>
<path class="land" d="M100 58 L150 50 L190 60 L200 90 L170 110 L120 108 L104 90Z"/>
<path class="land" d="M40 112 L100 108 L118 120 L112 160 L80 172 L44 166 L36 140Z"/>
<path class="land" d="M190 100 L206 98 L222 140 L214 150 L200 120Z"/>
<path class="land" d="M40 184 L180 182 L230 190 L230 200 L40 200Z"/>`;
const sea = (zones, path, stops) => `<svg class="mk-sea" viewBox="0 0 240 200" aria-hidden="true">${land}${zones}
<path class="path" d="${path}"/>${stops}</svg>`;
const z = (d, x, y, label) => `<path class="zone" d="${d}"/><text class="zl" x="${x}" y="${y}">${label}</text>`;
const stop = (x, y, n) => `<circle class="stop" cx="${x}" cy="${y}" r="3"/><text class="sl" x="${x + 4}" y="${y - 3}">${n}</text>`;
const seaCoarse = `${head("Sea zones", "")}
${sea(
  z("M60 50 L120 46 L104 70 L60 70Z", 66, 62, "Channel") +
    z("M10 70 L104 70 L96 104 L30 108 L10 100Z", 30, 90, "Biscay") +
    z("M2 108 L38 110 L36 176 L2 176Z", 4, 140, "Atlantic") +
    z("M80 172 L200 164 L210 182 L90 182Z", 130, 176, "West Med"),
  "M80 50 L70 62 L50 90 L20 140 L62 172",
  stop(80, 50, "London") + stop(50, 90, "1") + stop(20, 140, "2") + stop(62, 172, "Gibraltar")
)}
<p class="mk-note">About 12 zones in all. London to Gibraltar: 2 turns at 2 zones a turn.</p>`;
const seaFine = `${head("Sea zones", "")}
${sea(
  z("M60 50 L90 46 L90 70 L60 70Z", 62, 62, "Dover") +
    z("M90 46 L120 46 L104 70 L90 70Z", 92, 62, "Wight") +
    z("M10 70 L60 70 L50 104 L10 100Z", 14, 90, "Biscay N") +
    z("M60 70 L104 70 L96 104 L50 104Z", 64, 90, "Biscay S") +
    z("M2 108 L38 110 L36 140 L2 140Z", 4, 126, "Finisterre") +
    z("M2 140 L36 140 L36 176 L2 176Z", 4, 160, "Lisbon"),
  "M80 50 L72 62 L40 88 L20 124 L18 156 L62 172",
  stop(80, 50, "London") + stop(40, 88, "1") + stop(18, 156, "2") + stop(62, 172, "Gibraltar")
)}
<p class="mk-note">About 25 zones. London to Gibraltar: 3 turns at 2 zones a turn.</p>`;

const frame = (html) => `<div class="mk">${html}</div>`;
const raw = {
  creditsRows,
  creditsCards,
  ledgerClosed: ledger(false),
  ledgerOpen: ledger(true),
  menuAfter,
  settingsMap,
  dipMenu,
  dipTerritory,
  termsTable,
  termsColumns,
  chatName,
  nameSetup,
  seaCoarse,
  seaFine
};
export const mockups = Object.fromEntries(Object.entries(raw).map(([name, html]) => [name, frame(html)]));
