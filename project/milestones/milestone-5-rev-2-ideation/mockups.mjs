// Phone mockups for the Milestone 5 Revision 2 questions (review tooling, not game code).
const icon = (d) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  desktop: icon("M3 4h18v12H3zM8 20h8M12 16v4"),
  phone: icon("M7 2h10v20H7zM11 18h2"),
  globe: icon("M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c3.5 3 3.5 15 0 18M12 3c-3.5 3-3.5 15 0 18"),
  teacher: icon("M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5M22 9v6"),
  gear: icon("M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"),
  scroll: icon("M6 3h11a3 3 0 0 1 3 3v1h-4M6 3a3 3 0 0 0-3 3v1h4M7 6v12a3 3 0 0 0 3 3h9a2 2 0 0 0 2-2v-2H11v2a2 2 0 0 1-4 0"),
  install: icon("M12 3v12M7 10l5 5 5-5M4 20h16"),
  back: icon("M15 6l-6 6 6 6"),
  tick: icon("M5 12l5 5 9-10"),
  send: icon("M4 12l16-8-6 16-3-7z"),
  speaker: icon("M4 9h4l5-4v14l-5-4H4zM16 9c1.5 1.5 1.5 4.5 0 6M19 6c3 3 3 9 0 12"),
  copy: icon("M8 8h12v12H8zM4 16V4h12"),
  share: icon("M12 3v12M7 8l5-5 5 5M5 13v7h14v-7"),
  chat: icon("M4 5h16v11H9l-5 4z")
};
const flag = (a, b) => `<span class="mk-flag"><i style="background:${a};height:6px"></i><i style="background:${b};height:5px"></i></span>`;
const btn = (ic, label, main = false) => `<button class="mm-b${main ? " main" : ""}">${ic}<span>${label}</span></button>`;
const menuButtons = (device) => [
  btn(device, "Local", true),
  btn(I.globe, "Online"),
  btn(I.teacher, "Tutorial"),
  btn(I.gear, "Settings"),
  btn(I.scroll, "Credits")
].join("");
const sound = `<span class="mm-snd">${I.speaker}</span>`;

const seat = (f1, f2, side, who, ready, mine = false) => `<div class="lb-seat">${flag(f1, f2)}<span class="lb-side"><b>${side}</b><small>${who}</small></span>${
  mine ? `<button class="lb-ready${ready ? " on" : ""}">${ready ? `${I.tick}Ready` : "Ready?"}</button>` : ready ? `<span class="lb-tick">${I.tick}Ready</span>` : who === "Open" ? '<button class="lb-take">Take</button>' : '<span class="lb-wait">Not ready</span>'
}</div>`;
const code = `<div class="lb-code"><small>Invite code</small><b>K7Q-2MF</b><span>${I.copy}${I.share}</span></div>`;
const seats = [
  seat("#b3261e", "#6a2c8a", "Republic", "You (host)", true, true),
  seat("#d8b13a", "#b3261e", "Nationalist North", "Ana", false),
  seat("#d8b13a", "#3a5a2a", "Nationalist South", "Open", false)
].join("");
const chatLines = `<div class="lb-msg"><b>Ana</b> I'll take the north. Ten minute turns ok?</div><div class="lb-msg me"><b>You</b> Fine by me. Waiting for Bo.</div>`;
const chatBox = `<div class="lb-say"><span>Message the table</span>${I.send}</div>`;

export const mockups = {
  menuPortrait: `<div class="mk mm">${sound}<p class="mm-kick">Everyone moves at once</p><div class="mm-title">Spanish Diplomacy</div><div class="mm-col">${menuButtons(I.phone)}</div></div>`,
  menuLandCentre: `<div class="mk mm land">${sound}<div class="mm-col narrow"><p class="mm-kick">Everyone moves at once</p><div class="mm-title">Spanish Diplomacy</div>${menuButtons(I.desktop)}</div></div>`,
  menuLandSplit: `<div class="mk mm land split">${sound}<div class="mm-left"><p class="mm-kick">Everyone moves at once</p><div class="mm-title big">Spanish Diplomacy</div><p class="mm-copy">Secret orders. Every side moves at once.</p></div><div class="mm-col">${menuButtons(I.desktop)}</div></div>`,
  lobbyStacked: `<div class="mk lb"><div class="mk-hd">Spain, July 1936</div>${code}<div class="lb-h">Sides</div>${seats}<div class="lb-h">${I.chat} Table chat</div>${chatLines}${chatBox}<button class="mk-give">Start when all are ready (1 of 2)</button></div>`,
  lobbyTabs: `<div class="mk lb"><div class="mk-hd">Spain, July 1936</div>${code}<div class="lb-tabs"><span class="on">Sides</span><span>Chat <i>2</i></span></div>${seats}<div class="lb-bar"><button class="lb-ready big on">${I.tick}I'm ready</button><button class="mk-give slim">Start</button></div></div>`,
  settingsTop: `<div class="mk st"><div class="st-top"><button class="st-back">${I.back}Back</button></div><div class="mk-hd">${I.gear}&nbsp;Settings</div><div class="lb-h">Display</div><div class="st-row">Text size <small>Standard</small></div><div class="lb-h">Sound</div><div class="st-row">Music <small>60%</small></div><div class="st-row">Effects <small>80%</small></div><div class="st-row">Button clicks <small>On</small></div><div class="lb-h">Map controls</div><div class="st-row">Pinch to zoom, drag to pan</div></div>`,
  creditsOne: `<div class="mk st"><div class="st-top"><button class="st-back">${I.back}Back</button></div><div class="mk-hd">${I.scroll}&nbsp;Credits</div><div class="cr-sec open"><b>Music</b><small>Scott Buckley, CC BY 4.0 (4 tracks)</small></div><div class="cr-sec"><b>Sound effects</b><small>13 sources, CC0 and CC BY</small></div><div class="cr-sec"><b>Maps</b><small>Spain 1936; Europe 1805: sources and licences</small></div><div class="cr-sec"><b>Icons and fonts</b><small>icon set and typefaces, licences</small></div><div class="cr-sec"><b>Software</b><small>React, Redux Toolkit, Three.js, Zod, ... with licences</small></div></div>`
};
