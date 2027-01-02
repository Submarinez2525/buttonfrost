// Overlay screens: menu, match setup, tournament ladder, challenges,
// how-to-play, settings, end summary and results. DOM panels over the
// living sheet, so the ice is always visible behind the clubhouse glass.
import { CLUBS, DIFFICULTIES, ICE_CONDITIONS } from './config.js';
import { RULES_TEXT } from './rules.js';
import { CHALLENGES } from './challenges.js';

const overlay = () => document.getElementById('overlay');
export function hideOverlay() {
  overlay().classList.remove('show');
  overlay().innerHTML = '';
}
function show(html, wide = false, cls = '') {
  const o = overlay();
  o.innerHTML = `<div class="panel${wide ? ' wide' : ''} ${cls}">${html}</div>`;
  o.classList.add('show');
  const first = o.querySelector('button');
  if (first) first.focus({ preventScroll: true });
}
let clickSfx = () => {};
export function setClickSfx(fn) { clickSfx = fn; }
function bind(id, fn) {
  const el = document.getElementById(id);
  if (el) el.addEventListener('click', () => { clickSfx(); fn(); });
}

export function showMenu(api, save) {
  const t = save.tournament;
  const nextClub = CLUBS[Math.min(t.beaten, CLUBS.length - 1)];
  show(`
    <h1 class="title">BUTTON<span class="frost">FROST</span></h1>
    <div class="tagline">SWEEP · CURL · STEAL THE END</div>
    <div class="chips"><span class="chip">🧠 AI skip + Skip's Call</span><span class="chip">🏔️ 8-club tournament</span>
    <span class="chip">🎯 12 challenges · 8 shot calls</span><span class="chip">🔨 Hammer · FGZ · Hog</span>
    <span class="chip">👥 Hotseat 2P</span><span class="chip">📴 Offline · SFX only</span></div>
    <button class="menubtn" id="m-quickplay">▶ Play a match now<small>Club rival · 6 ends · on the ice in ten seconds</small></button>
    ${save.match ? '<button class="menubtn" id="m-continue">▶ Continue match<small>Pick up exactly where the ice left you</small></button>' : ''}
    <button class="menubtn" id="m-tourney">🏔️ Alpine Club Tournament
      <small>${t.beaten >= CLUBS.length ? 'Champions! Defend the trophy' : `Next: ${nextClub.badge} ${nextClub.name} · ${t.beaten}/${CLUBS.length} clubs beaten`}</small></button>
    <button class="menubtn" id="m-quick">🥌 Quick Match<small>Pick your rival skip, ends and hammer</small></button>
    <button class="menubtn alt" id="m-chal">🎯 Shot Challenges<small>12 famous shots · ${Object.values(save.challenges).reduce((a, b) => a + b, 0)}/36 stars</small></button>
    <button class="menubtn alt" id="m-daily">📅 Shot of the Day<small>One famous shot, new every day — how many stars?</small></button>
    <div class="rowbtns">
      <button class="menubtn alt" id="m-how">How to play</button>
      <button class="menubtn alt" id="m-settings">Settings</button>
    </div>
    <p class="sub" style="margin-top:14px">Real curling: sliding, curling stones · sweeping that bends the line ·
    hammer, guards, steals and blank ends. Sound effects only, plays offline.</p>`);
  bind('m-continue', api.continueMatch);
  bind('m-quickplay', api.quickPlay);
  bind('m-daily', api.dailyChallenge);
  bind('m-tourney', () => showTournament(api, save));
  bind('m-quick', () => showSetup(api, save));
  bind('m-chal', () => showChallenges(api, save));
  bind('m-how', () => showHow(api, save));
  bind('m-settings', () => showSettings(api, save));
}

export function showSetup(api, save) {
  let diff = 'club', ends = 6, hotseat = false, hammerFirst = false, ice = 'championship';
  show(`
    <h2 class="screen">QUICK <span class="gold">MATCH</span></h2>
    <p class="sub">You are <b style="color:#ffb703">AMBER</b>. Your rival skip is <b style="color:#2fe0cf">TEAL</b>.</p>
    <div class="seg" id="seg-diff">${Object.entries(DIFFICULTIES).map(([k, d]) =>
      `<button data-v="${k}" class="${k === diff ? 'on' : ''}">${d.label}</button>`).join('')}</div>
    <div class="seg" id="seg-ends">${[4, 6, 8, 10].map(n =>
      `<button data-v="${n}" class="${n === ends ? 'on' : ''}">${n} ends</button>`).join('')}</div>
    <div class="seg" id="seg-mode">
      <button data-v="ai" class="on">Vs AI skip</button>
      <button data-v="hot">2 players, one screen</button>
    </div>
    <div class="seg" id="seg-hammer">
      <button data-v="them" class="on">They start with hammer</button>
      <button data-v="me">I start with hammer</button>
    </div>
    <p class="sub" style="margin:8px 0 2px">Ice conditions — every sheet plays different:</p>
    <div class="seg" id="seg-ice">${ICE_CONDITIONS.map(c =>
      `<button data-v="${c.id}" class="${c.id === ice ? 'on' : ''}" title="${c.note}">${c.icon} ${c.label}</button>`).join('')}</div>
    <button class="menubtn" id="s-start">🥌 Take the ice</button>
    <button class="menubtn alt" id="s-back">Back</button>`);
  const seg = (id, fn) => document.querySelectorAll(`#${id} button`).forEach(b =>
    b.addEventListener('click', () => {
      document.querySelectorAll(`#${id} button`).forEach(x => x.classList.remove('on'));
      b.classList.add('on'); fn(b.dataset.v); api.click();
    }));
  seg('seg-diff', v => diff = v);
  seg('seg-ends', v => ends = Number(v));
  seg('seg-mode', v => hotseat = v === 'hot');
  seg('seg-hammer', v => hammerFirst = v === 'me');
  seg('seg-ice', v => ice = v);
  bind('s-start', () => api.startMatch({ diff, ends, hotseat, hammerTeam: hammerFirst ? 0 : 1, opponent: 'TEAL', ice }));
  bind('s-back', () => showMenu(api, save));
}

export function showTournament(api, save) {
  const beaten = save.tournament.beaten;
  show(`
    <h2 class="screen">ALPINE CLUB <span class="gold">TOURNAMENT</span></h2>
    <p class="sub">Climb the mountain (${beaten}/${CLUBS.length} clubs beaten): beat each club to reach the lodge at the summit.
    ${save.tournament.trophies ? `🏆 Trophies won: ${save.tournament.trophies}` : ''}</p>
    <div class="clubpath">${CLUBS.map((c, i) => `
      <div class="club ${i < beaten ? 'done' : i === beaten ? 'next' : 'locked'}">
        <span class="badge">${c.badge}</span>
        <span>${c.name}${i === beaten ? ' <b style="color:#ff6b4a">· NEXT</b>' : ''}<br>
        <small style="opacity:.8">“${c.motto}” · ${ICE_CONDITIONS[i % ICE_CONDITIONS.length].icon} ${ICE_CONDITIONS[i % ICE_CONDITIONS.length].label}${c.style ? ` · ${c.style}` : ''}</small></span>
        <span class="diff">${i < beaten ? '✓ BEATEN' : `${DIFFICULTIES[c.diff].label.toUpperCase()} · ${c.ends} ENDS`}</span>
      </div>`).join('')}
    </div>
    <button class="menubtn" id="t-play">${beaten >= CLUBS.length
      ? '🏆 Defend the trophy vs Mount Buttonfrost'
      : `🥌 Play ${CLUBS[beaten].name}`}</button>
    <button class="menubtn alt" id="t-back">Back</button>`, true);
  bind('t-play', () => {
    const i = Math.min(beaten, CLUBS.length - 1);
    const c = CLUBS[i];
    api.startMatch({ diff: c.diff, ends: c.ends, hotseat: false, hammerTeam: 1,
      opponent: c.name.toUpperCase(), tournamentIdx: i, style: c.style, venue: `${c.badge} ${c.name} — “${c.motto}”` });
  });
  bind('t-back', () => showMenu(api, save));
}

export function showChallenges(api, save) {
  show(`
    <h2 class="screen">SHOT <span class="gold">CHALLENGES</span></h2>
    <p class="sub">One stone, one famous shot. Earn up to three stars on each.</p>
    <div class="chalgrid">${CHALLENGES.map(c => `
      <button class="chal" data-id="${c.id}">
        <h3>${c.icon} ${c.name}</h3><p>${c.text}</p>
        <div class="stars">${'★'.repeat(save.challenges[c.id] || 0)}${'☆'.repeat(3 - (save.challenges[c.id] || 0))}</div>
      </button>`).join('')}
    </div>
    <button class="menubtn alt" id="c-back">Back</button>`, true);
  document.querySelectorAll('.chal').forEach(b =>
    b.addEventListener('click', () => api.startChallenge(b.dataset.id)));
  bind('c-back', () => showMenu(api, save));
}

export function showHow(api, save) {
  show(`
    <h2 class="screen">HOW TO <span class="gold">PLAY</span></h2>
    <div class="cards">
      <div class="card"><div class="big">🎯</div><h3>1 · Aim</h3>
        <p>Drag on the ice or use <span class="kbd">←</span><span class="kbd">→</span>. The dotted line shows where the stone will curl.</p></div>
      <div class="card"><div class="big">🌀</div><h3>2 · Curl &amp; weight</h3>
        <p><span class="kbd">Q</span>/<span class="kbd">E</span> set rotation, the slider sets weight. Draw, guard and take-out presets help.</p></div>
      <div class="card"><div class="big">🧹</div><h3>3 · Sweep!</h3>
        <p>Hold <span class="kbd">Space</span> or press-and-hold while it slides. Sweeping = farther and straighter. Scrub for heat!</p></div>
    </div>
    <div style="text-align:left;max-width:620px;margin:0 auto">
      ${RULES_TEXT.map(([h, t]) => `<p style="margin:8px 0"><b style="color:#ffc93c">${h}.</b> ${t}</p>`).join('')}
    </div>
    <button class="menubtn" id="h-tut">🥌 Play the 2-minute tutorial</button>
    <button class="menubtn alt" id="h-back">Back</button>`, true);
  bind('h-tut', api.startTutorial);
  bind('h-back', () => showMenu(api, save));
}

export function showSettings(api, save) {
  const s = save.settings;
  const row = (key, label) => `
    <label class="opt"><span>${label}</span>
      <input type="checkbox" id="set-${key}" ${s[key] ? 'checked' : ''}></label>`;
  show(`
    <h2 class="screen">SETTINGS</h2>
    ${row('sound', '🔊 Sound effects (never music)')}
    ${row('preview', '🎯 Show predicted curl path')}
    ${row('slowmo', '🐌 Slow-motion on big take-outs')}
    ${row('patterns', '🦓 Striped teal stones (colour-blind friendly)')}
    ${row('reducedMotion', '🧘 Reduced motion (no slow-mo, calm camera)')}
    ${row('highContrast', '◐ High contrast UI')}
    ${row('bigText', '🔠 Bigger text')}
    <button class="menubtn" id="set-done">Done</button>
    <button class="menubtn alt" id="set-reset">Reset save data</button>`);
  for (const key of Object.keys(s)) {
    const el = document.getElementById(`set-${key}`);
    if (el) el.addEventListener('change', () => api.setSetting(key, el.checked));
  }
  bind('set-done', () => showMenu(api, save));
  bind('set-reset', () => { api.resetSave(); showMenu(api, save); });
}

export function endsTable(scores, hammerHistory, names) {
  const ends = Math.max(scores[0].length, scores[1].length);
  let head = '<tr><th></th>', rows = ['', ''];
  for (let i = 0; i < ends; i++) head += `<th>${i + 1}</th>`;
  head += '<th>TOTAL</th></tr>';
  for (let t = 0; t < 2; t++) {
    rows[t] = `<tr><td style="color:${t ? '#2fe0cf' : '#ffb703'}">${names[t]}</td>`;
    for (let i = 0; i < ends; i++) {
      const v = scores[t][i];
      const hammer = hammerHistory[i] === t;
      rows[t] += `<td class="${hammer ? 'hammercell' : ''}">${v === undefined ? '·' : v}${hammer ? ' 🔨' : ''}</td>`;
    }
    rows[t] += `<td>${scores[t].reduce((a, b) => a + (b || 0), 0)}</td></tr>`;
  }
  return `<table class="ends">${head}${rows[0]}${rows[1]}</table>`;
}

export function showEndSummary(api, info) {
  show(`
    <h2 class="screen">${info.headline}</h2>
    <p class="sub">${info.detail}</p>
    ${endsTable(info.scores, info.hammerHistory, info.names)}
    ${info.hammerNext ? `<div class="hammerpill">🔨 HAMMER → ${info.hammerNext}</div>` : ''}
    <p class="sub">${info.nextLine}</p>
    <button class="menubtn" id="e-next">${info.button}</button>
    <button class="menubtn alt" id="e-menu">Save &amp; menu</button>`, true, 'endsum');
  bind('e-next', info.onNext);
  bind('e-menu', api.toMenu);
}

export function showMatchResult(api, info) {
  show(`
    <div style="font-size:64px">${info.icon}</div>
    <h2 class="screen">${info.headline}</h2>
    <p class="sub">${info.detail}</p>
    ${endsTable(info.scores, info.hammerHistory, info.names)}
    <div class="rowbtns">
      ${info.rematch ? '<button class="menubtn" id="r-rematch">🥌 Rematch</button>' : ''}
      ${info.nextClub ? `<button class="menubtn" id="r-next">🏔️ Next: ${info.nextClub}</button>` : ''}
      <button class="menubtn alt" id="r-menu">Menu</button>
    </div>`, true);
  if (info.rematch) bind('r-rematch', info.rematch);
  if (info.nextClub) bind('r-next', info.onNextClub);
  bind('r-menu', api.toMenu);
}

export function showChallengeResult(api, info) {
  show(`
    <div style="font-size:54px">${info.icon}</div>
    <h2 class="screen">${info.name}</h2>
    <div class="stars" style="font-size:40px">${'★'.repeat(info.stars)}${'☆'.repeat(3 - info.stars)}</div>
    <p class="sub">${info.text}</p>
    <div class="rowbtns">
      <button class="menubtn" id="ch-retry">↻ Try again</button>
      ${info.nextId ? '<button class="menubtn" id="ch-next">Next challenge ▶</button>' : ''}
      <button class="menubtn alt" id="ch-list">All challenges</button>
    </div>`);
  bind('ch-retry', info.onRetry);
  if (info.nextId) bind('ch-next', info.onNext);
  bind('ch-list', info.onList);
}

export function showPause(api, save) {
  show(`
    <h2 class="screen">PAUSED</h2>
    <p class="sub">The ice will keep. Your match is saved after every stone.</p>
    <button class="menubtn" id="p-resume">▶ Back to the sheet</button>
    <button class="menubtn alt" id="p-how">How to play</button>
    <button class="menubtn alt" id="p-menu">Save &amp; menu</button>
    <button class="menubtn alt" id="p-quit">Abandon match</button>`);
  bind('p-resume', hideOverlay);
  bind('p-how', () => showHow(api, save));
  bind('p-menu', api.toMenu);
  bind('p-quit', api.abandonMatch);
}
