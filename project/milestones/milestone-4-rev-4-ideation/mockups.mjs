// Phone mockups for the Milestone 4 Revision 4 questions (review tooling, not game code).
const icon = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  x: icon("M6 6l12 12M18 6L6 18"),
  down: icon("M6 9l6 6 6-6"),
  chev: icon("M9 6l6 6-6 6"),
  tick: icon("M5 12l5 5 9-10"),
  move: icon("M4 12h14M13 6l6 6-6 6"),
  spade: icon("M12 3v10M8 13h8l-1 6H9zM10 3h4"),
  plus: icon("M12 5v14M5 12h14"),
  grip: icon("M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"),
  swap: icon("M7 7h11l-3-3M17 17H6l3 3")
};
const signs = {
  inf: '<path d="M0 0L26 17M26 0L0 17" stroke="#241d18" stroke-width="1.4"/>',
  art: '<circle cx="13" cy="8.5" r="3.5" fill="#241d18"/>',
  cav: '<path d="M0 17L26 0" stroke="#241d18" stroke-width="1.4"/>',
  gen: '<path d="M7 6h12M7 11h12" stroke="#241d18" stroke-width="1.4"/>'
};
const nato = (kind) => `<span class="mk-nato" aria-hidden="true"><svg viewBox="0 0 26 17" width="23" height="15">${signs[kind]}</svg></span>`;
const box = (on) => (on ? `<span class="mk-box on">${I.tick}</span>` : '<span class="mk-box"></span>');
const unit = (name, values, kind, tick, move = true) =>
  `<div class="mk-u">${tick === undefined ? "" : box(tick)}${nato(kind)}<b>${name}</b><span class="ad">${values}</span>${move ? `<button class="mv" type="button" aria-label="Change ${name}'s order">${I.swap}</button>` : ""}</div>`;
const flagNorth = '<span class="mk-flag" aria-hidden="true"><i style="flex:1;background:hsla(355,72%,42%,1)"></i><i style="flex:2;background:hsla(48,92%,52%,1)"></i><i style="flex:1;background:hsla(355,72%,42%,1)"></i></span>';
const flagRepublic = '<span class="mk-flag" aria-hidden="true"><i style="flex:1;background:hsla(355,72%,42%,1)"></i><i style="flex:1;background:hsla(48,92%,52%,1)"></i><i style="flex:1;background:hsla(280,45%,36%,1)"></i></span>';
const top = (place, flag, side) =>
  `<div class="mk-hd">${place}${I.x}</div><div class="mk-held">${flag}${side}</div><p class="mk-facts">Facts grid as in Revision 3</p>`;
const ordered = `
<div class="mk-grp"><div class="mk-gh">${I.move}Attack Aragón <small>2 · ≈ 1:1 · 42%</small><button class="mk-tb" type="button">Remove</button></div>${unit("1st Artillery", "6-4", "art")}${unit("Cavalry Brigade", "5-4", "cav")}</div>
<div class="mk-grp"><div class="mk-gh">${I.spade}Dig in <small>1</small><button class="mk-tb" type="button">Remove</button></div>${unit("Falange militia", "3-6", "inf")}</div>`;
const tail = `<div class="mk-fs">${I.chev}Recruit<small>1 in training</small></div><div class="mk-fs">${I.chev}Build<small>3 districts</small></div>`;

export const mockups = {
  ordersC1: `<div class="mk">${top("Castilla y León", flagNorth, "Northern Insurgent Command")}
<div class="mk-fs">${I.down}{{HEADING}}<small>6 units · 2 orders</small></div>
<div class="mk-grp open"><div class="mk-gh">No order yet <small>3 · 2 ticked</small><button class="mk-tb" type="button">Tick all</button></div>
${unit("7th Division", "8-11", "inf", true)}${unit("Requetés", "6-8", "inf", true)}${unit("General Mola", "0-1", "gen", false)}
<div class="mk-pad"><button class="mk-ob main" type="button">${I.move}<span>Move or attack</span><small>2 ticked</small></button><button class="mk-ob" type="button">${I.spade}<span>Dig in</span></button><button class="mk-ob" type="button">${I.plus}<span>Replenish</span></button></div></div>
${ordered}${tail}</div>`,
  ordersC2: `<div class="mk">${top("Castilla y León", flagNorth, "Northern Insurgent Command")}
<div class="mk-fs">${I.down}{{HEADING}}<small>6 units · 2 orders</small></div>
<div class="mk-step"><p>New order: Move or attack</p><ol><li>Tick who goes (those without orders are ticked)</li><li>Tap a place on the map or a row</li></ol></div>
<div class="mk-grp open"><div class="mk-gh">No order yet <small>3 · 2 ticked</small><button class="mk-tb" type="button">Tick all</button></div>
${unit("7th Division", "8-11", "inf", true)}${unit("Requetés", "6-8", "inf", true)}${unit("General Mola", "0-1", "gen", false)}</div>
${ordered}
<div style="margin:0 12px 6px"><button class="mk-ob main" type="button">${I.plus}<span>New order</span><small>Move, Dig in, Replenish…</small></button></div>${tail}</div>`,
  invade: `<div class="mk">${top("Madrid", flagRepublic, "Republican Government")}
<div class="mk-fs">${I.chev}Enemy forces<small>5 units · 42-81 · up to 112</small></div>
<div class="mk-fs">${I.down}Invade<small>7 of 14 ticked</small></div>
<div class="mk-odds">≈ 1:2 · 18%<small>with the 7 units ticked</small></div>
<div class="mk-sub"><div class="mk-fs">${I.chev}From Castilla y León<small>5 of 5 · rail</small></div><div class="mk-fs">${I.down}From Aragón<small>2 of 6</small></div>
${unit("5th Division", "9-12", "inf", true, false)}${unit("Tercio column", "8-7", "inf", true, false)}${unit("2nd Artillery", "6-4", "art", false, false)}
<div class="mk-fs">${I.chev}From Extremadura<small>none ticked</small></div></div>
<div class="mk-fs">${I.chev}On the die<small>total −3</small></div>
<button class="mk-give" type="button">${I.move}Give the order</button></div>`,
  unit: `<div class="mk"><div class="mk-hd">1st Artillery${I.x}</div><div class="mk-held">${nato("art")}Artillery group · Burgos</div>
<table><thead><tr><th scope="col">Now</th><th scope="col" style="text-align:right">Value</th></tr></thead><tbody>
<tr><th scope="row">Attack</th><td>6 of 7</td></tr><tr><th scope="row">Defence</th><td>4</td></tr><tr><th scope="row">Men</th><td>2,100 of 2,500</td></tr><tr><th scope="row">Fatigue</th><td>1 of 3</td></tr><tr><th scope="row">Morale</th><td>Steady</td></tr><tr><th scope="row">Moves</th><td>1 · rail 3</td></tr><tr><th scope="row">Upkeep, Funds</th><td>0.6</td></tr><tr><th scope="row">Upkeep, Manpower</th><td>0.1k</td></tr>
</tbody></table>
<table><thead><tr><th scope="col">On the die</th><th scope="col" style="text-align:right">Attacking</th><th scope="col" style="text-align:right">Defending</th></tr></thead><tbody>
<tr><th scope="row">Bombardment</th><td><span class="mk-die">+3</span></td><td><span class="mk-die">+0</span></td></tr><tr><th scope="row">Tired</th><td><span class="mk-die">−2</span></td><td><span class="mk-die">+2</span></td></tr><tr><th scope="row">Attacks alone</th><td>Cannot</td><td>—</td></tr>
</tbody></table></div>`
};
