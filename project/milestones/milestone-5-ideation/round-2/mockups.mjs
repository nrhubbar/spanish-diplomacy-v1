// Mockups for the Milestone 5 plan, round 2 (review tooling, not game code).
const node = (x, y, text, cls = "") => `<span class="mk-node ${cls}" style="left:${x}%;top:${y}%">${text}</span>`;
export const mockups = {
  barFixed: `<div class="mk short"><div class="mk-hd">World</div><div class="mk-tabs"><span class="on">Standing</span><span>Diplomacy</span><span>Manifest</span></div><p class="mk-p mk-soft">Tabs inside World. The bar below never changes.</p>
<div class="mk-nav"><span class="on">Map</span><span>Orders</span><span>Report</span><span class="go">End turn</span></div></div>`,
  barScroll: `<div class="mk short"><div class="mk-hd">Diplomacy</div><p class="mk-p mk-soft">Each area has its own button; the bar scrolls sideways and the last one is cut off as a hint.</p><p class="mk-p">&nbsp;</p>
<div class="mk-nav scroll"><span>Map</span><span>Orders</span><span class="on">Diplomacy</span><span>Manifest</span><span>Repo…</span></div></div>`,
  barFive: `<div class="mk short"><div class="mk-hd">Diplomacy</div><p class="mk-p mk-soft">Five fixed buttons; Manifest and Standing sit under World in the top bar; End turn moves into Orders.</p><p class="mk-p">&nbsp;</p>
<div class="mk-nav"><span>Map</span><span>Orders</span><span class="on">Diplomacy</span><span>Report</span><span class="go">End turn</span></div></div>`,
  tree: `<div class="mk short"><div class="mk-hd">Manifest</div><div class="mk-tree"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><g stroke="#241d18" stroke-width="0.6" fill="none"><path d="M22 20L50 20M50 20L80 12M50 20L80 30M22 55L50 55M50 55L80 55M22 85L50 85"/></g></svg>
${node(22, 20, "Militarise", "done")}${node(50, 20, "T-26 tanks · turn 9", "on")}${node(80, 12, "Intl Brigades")}${node(80, 30, "I-16 fighters")}
${node(22, 55, "Field radios")}${node(50, 55, "Infiltration", "lock")}${node(80, 55, "Anti-tank", "lock")}${node(22, 85, "Defence Junta", "lock")}${node(50, 85, "Fortress line", "lock")}</div>
<p class="mk-p mk-soft">Pinch or wheel to zoom, drag to pan, tap an item for its panel. A "List" switch gives the same items as a plain list for keyboards and screen readers.</p></div>`
};
