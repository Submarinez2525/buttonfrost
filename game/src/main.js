// BUTTONFROST — game state machine: menu, aiming, delivery, sweeping,
// ends with hammer, tournament, challenges, tutorial, save/continue.
import { SHEET, STONES_PER_END, TEAMS, DIFFICULTIES, CLUBS, COMMENTARY, weightLabel, ICE_CONDITIONS } from './config.js';
import { makeStone, stepPhysics, anyMoving, cullOutOfPlay, simulateShot,
  distToTee, inHouse, inFreeGuardZone, stoneSpeed, cloneStones } from './physics.js';
import { scoreEnd, throwerFor, stonesLeft, freeGuardViolation,
  restoreAfterViolation, nextHammer } from './rules.js';
import { chooseAiShot, nameShot, skipCall, momentum } from './ai.js';
import { CHALLENGES, judgeChallenge } from './challenges.js';
import { createRenderer } from './render.js';
import { sfx, updateLoops, setSoundEnabled, unlockAudio } from './audio.js';
import { loadSave, writeSave, resetSave } from './save.js';
import { makeRng, pick } from './rng.js';
import * as Screens from './screens.js';

const $ = id => document.getElementById(id);
const save = loadSave();
const renderer = createRenderer($('rink'));
const params = new URLSearchParams(location.search);
const rng = makeRng(Number(params.get('seed')) || (Date.now() % 2147483647));

const state = {
  phase: 'menu', mode: 'match', time: 0, stones: [], delivered: null,
  delivering: false, deliverT: 0, currentTeam: 0, stoneIndex: 0,
  end: 1, endsTotal: 6, hammerTeam: 1, scores: [[], []], hammerHistory: [],
  aim: { angle: 0, speed: 4.89, curl: 0.85 }, aimPath: null,
  aimTarget: { x: SHEET.teeX, y: 0 },
  sweep: { active: false, heat: 0, held: false, scrub: 0 },
  camera: { cx: 35, viewLen: 27 }, brushTrail: [], particles: [], floaters: [],
  counting: null, banner: '', bannerT: 0, venue: '', controlsTall: true,
  settings: save.settings, slowmoT: 0, touched: false, beforeShot: null,
  matchCfg: null, challenge: null, tutorialStep: -1, aiTimer: 0, settleT: 0,
  shotClock: 0, ice: ICE_CONDITIONS[0], rings: [], shake: 0, sweepPulseT: 0,
};
let stoneId = 1;

// ------------------------------------------------------------------ HUD
function totals() { return state.scores.map(r => r.reduce((a, b) => a + (b || 0), 0)); }
function refreshHud() {
  const [a, b] = totals();
  $('score-home').textContent = a;
  $('score-away').textContent = b;
  $('name-home').textContent = TEAMS[0].name;
  $('name-away').textContent = state.matchCfg?.opponentShort || TEAMS[1].name;
  $('endlabel').textContent = state.mode === 'challenge'
    ? 'CHALLENGE' : state.mode === 'tutorial' ? 'TUTORIAL'
    : `END ${Math.min(state.end, state.endsTotal)}/${state.endsTotal}` +
      (state.end > state.endsTotal ? ' · EXTRA' : '');
  $('hammer-home').classList.toggle('on', state.hammerTeam === 0);
  $('hammer-away').classList.toggle('on', state.hammerTeam === 1);
  for (const t of [0, 1]) {
    const left = state.mode === 'match'
      ? stonesLeft(state.stoneIndex, state.hammerTeam, t) : 0;
    $(t ? 'pips-away' : 'pips-home').innerHTML =
      Array.from({ length: STONES_PER_END }, (_, i) =>
        `<span class="pip ${i < left ? (t ? 'full-away' : 'full-home') : ''}"></span>`).join('');
    $(t ? 'plate-away' : 'plate-home').classList.toggle('turn',
      state.phase !== 'menu' && state.currentTeam === t);
  }
  const who = state.currentTeam === 0 ? 'Your stone'
    : state.matchCfg?.hotseat ? 'Teal to throw' : 'Rival skip thinking…';
  const lie = scoreEnd(state.stones);
  const mom = momentum(a, b, Math.max(1, state.endsTotal - state.end + 1),
    state.hammerTeam, lie.team, lie.points);
  $('momentum-fill').style.width = `${Math.round(mom * 100)}%`;
  const chip = $('icechip');
  if (state.mode === 'match' && state.phase !== 'menu') {
    chip.hidden = false;
    chip.textContent = `${state.ice.icon} ${state.ice.label}`;
    chip.title = state.ice.note;
  } else chip.hidden = true;
  const sc = $('skipcall');
  if (state.phase === 'aim' && isHumanTurn() && state.mode === 'match') {
    const call = skipCall(state.stones, state.currentTeam, state.stoneIndex,
      state.hammerTeam, a - b, state.endsTotal - state.end + 1);
    sc.hidden = false;
    sc.innerHTML = `📣 Skip's call: <b>${call.call}</b> — ${call.why}`;
  } else sc.hidden = true;
  $('shotlabel').textContent = state.phase === 'aim' ? who
    : state.phase === 'sliding' ? 'Sweep! Sweep!'
    : state.phase === 'endsummary' ? 'End complete'
    : state.phase === 'menu' ? 'Sweep · Curl · Steal the End' : who;
}
let tickerTimer = 0;
function ticker(text, hold = 4.5) {
  $('ticker').textContent = text;
  tickerTimer = hold;
}
let toastTimer = 0;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  toastTimer = 2.4;
}
function banner(text) { state.banner = text; state.bannerT = 1.6; }

// ------------------------------------------------------------- match flow
function startMatch(cfg) {
  unlockAudio();
  state.mode = 'match';
  state.matchCfg = { ...cfg, opponentShort: (cfg.opponent || 'TEAL').slice(0, 14) };
  state.endsTotal = cfg.ends;
  state.end = 1;
  state.hammerTeam = cfg.hammerTeam;
  state.scores = [[], []];
  state.hammerHistory = [];
  state.venue = cfg.venue || '';
  state.ice = ICE_CONDITIONS.find(c => c.id === cfg.ice) ||
    ICE_CONDITIONS[(cfg.tournamentIdx ?? Math.floor(rng() * ICE_CONDITIONS.length)) % ICE_CONDITIONS.length];
  Screens.hideOverlay();
  startEnd();
  ticker(cfg.tournamentIdx !== undefined
    ? `${cfg.opponent} — win to climb the mountain! ${state.ice.icon} ${state.ice.label}: ${state.ice.note}`
    : `${state.ice.icon} ${state.ice.label}. ${state.ice.note} The hammer throws last — plan for it.`, 6);
}
function startEnd() {
  state.stones = [];
  state.stoneIndex = 0;
  state.counting = null;
  state.brushTrail = [];
  state.hammerHistory[state.end - 1] = state.hammerTeam;
  beginTurn();
}
function beginTurn() {
  state.currentTeam = throwerFor(state.stoneIndex, state.hammerTeam);
  state.delivered = null;
  state.phase = 'aim';
  state.shotClock = 0;
  resetAim();
  showAimControls(isHumanTurn());
  refreshHud();
  saveSnapshot();
  if (!isHumanTurn()) state.aiTimer = 1.1 + rng() * 0.7;
  else if (state.mode === 'match') {
    const left = stonesLeft(state.stoneIndex, state.hammerTeam, 0);
    ticker(left === 1 && state.hammerTeam === 0
      ? 'Last stone, with the hammer. Make it count.'
      : `Stone ${state.stoneIndex + 1} of 16 · ${describeLie()}`, 3.2);
  }
}
function describeLie() {
  const res = scoreEnd(state.stones);
  if (res.team === -1) return 'house is empty';
  return res.team === 0 ? `you lie ${res.points}` : `they lie ${res.points}`;
}
function isHumanTurn() {
  if (state.mode !== 'match') return true;
  return state.currentTeam === 0 || !!state.matchCfg?.hotseat;
}
function resetAim() {
  state.aim = { angle: 0.012, speed: 4.89, curl: state.aim.curl || 0.85 };
  state.aimTarget = { x: SHEET.teeX, y: 0 };
  syncAimUi();
  updateAimPath();
}
function syncAimUi() {
  $('weight').value = Math.round((state.aim.speed - 3.2) / 5.4 * 1000);
  $('weightlabel').textContent = `${weightLabel(state.aim.speed)} · ${state.aim.speed.toFixed(2)} m/s`;
  const fill = $('curlfill');
  const c = state.aim.curl;
  fill.style.left = c < 0 ? `${50 + c * 50}%` : '50%';
  fill.style.width = `${Math.abs(c) * 50}%`;
  document.querySelectorAll('.preset').forEach(b => b.classList.remove('on'));
}
function updateAimPath() {
  if (!state.settings.preview || state.phase !== 'aim') { state.aimPath = null; return; }
  const sim = simulateShot(state.stones, state.currentTeam,
    state.aim.angle, state.aim.speed, state.aim.curl, 0.12,
    state.mode === 'match' ? state.ice : null);
  state.aimPath = sim.path;
}
function showAimControls(show) {
  $('aimcontrols').style.display = show ? '' : 'none';
  $('sweepcontrols').hidden = true;
  state.controlsTall = show;
}
function showSweepControls(show, theirs = false) {
  $('aimcontrols').style.display = 'none';
  $('sweepcontrols').hidden = !show;
  $('sweepbtn').textContent = theirs ? '🧹 SWEEP THEIRS (past the tee!)' : '🧹 HOLD TO SWEEP';
  state.controlsTall = false;
}

// --------------------------------------------------------------- delivery
function deliver(angle, speed, curl) {
  state.beforeShot = cloneStones(state.stones);
  const s = makeStone(state.currentTeam, SHEET.hackX + 0.4, 0);
  s.id = stoneId++;
  s.delivered = true;
  state.stones.push(s);
  state.delivered = s;
  state.pendingShot = { angle, speed, curl };
  state.phase = 'delivering';
  state.delivering = true;
  state.deliverT = 0;
  state.touched = false;
  state.sweep.heat = 0;
  state.replayPath = [];
  showAimControls(false);
  refreshHud();
}
function releaseStone() {
  const s = state.delivered, p = state.pendingShot;
  s.x = SHEET.releaseX; s.y = Math.sin(p.angle) * 0.4;
  s.vx = Math.cos(p.angle) * p.speed;
  s.vy = Math.sin(p.angle) * p.speed;
  s.rot = p.curl;
  s.moving = true;
  state.delivering = false;
  state.phase = 'sliding';
  sfx.deliver();
  const humanStone = isHumanTurn();
  showSweepControls(true, !humanStone);
  refreshHud();
}
function finishShot() {
  const s = state.delivered;
  const removed = cullOutOfPlay(state.stones, s, state.touched);
  const hogged = removed.some(r => r.stone === s && r.why === 'hog');
  const through = removed.some(r => r.stone === s && r.why === 'through');
  // Five-rock rule.
  const violation = state.mode === 'match'
    ? freeGuardViolation(state.beforeShot, state.stones, s, state.stoneIndex) : null;
  if (violation) {
    restoreAfterViolation(state.stones, state.beforeShot, s);
    toast('🚫 Free guard! Stone removed, guard restored.');
    ticker('Five-rock rule: guards cannot be removed yet.');
    sfx.hog();
  } else if (hogged) {
    toast('🐷 Hogged!');
    ticker(pick(rng, COMMENTARY.hog));
    sfx.hog();
  } else if (through) {
    ticker(pick(rng, COMMENTARY.through));
  } else {
    commentOnShot(s);
  }
  updateStats(s, removed);
  if (state.replayPath && state.replayPath.length > 40) $('btn-replay').hidden = false;
  showSweepControls(false);
  state.sweep.active = false;
  state.phase = 'settle';
  state.settleT = 0.9;
  state.camera = { cx: 37.5, viewLen: 19 };
  refreshHud();
}
function commentOnShot(s) {
  const kind = nameShot(state.beforeShot, state.stones, s);
  if (kind === 'takeout' || kind === 'takeout-rollout') {
    ticker(pick(rng, COMMENTARY.takeout));
    if (s.team === 0) { toast('💥 TAKE-OUT!'); sfx.cheer(); }
  } else if (kind === 'button-draw') {
    ticker(pick(rng, COMMENTARY.drawGood));
    if (s.team === 0) { toast('🎯 ON THE BUTTON!'); sfx.cheer(); }
  } else if (kind === 'guard') ticker(pick(rng, COMMENTARY.guardGood));
  else if (kind === 'draw') {
    const res = scoreEnd(state.stones);
    if (s.team === 0 && res.team === 0 && res.points >= 2) {
      ticker(pick(rng, COMMENTARY.lying)); toast(`LYING ${res.points}!`); sfx.cheer();
    } else if (distToTee(s) < 0.85) { ticker(pick(rng, COMMENTARY.nearMiss)); sfx.gasp(); }
    else ticker(`Drawn in. ${describeLie()}.`);
  }
}
function updateStats(s, removed) {
  if (state.mode !== 'match' || s.team !== 0) return;
  const kind = nameShot(state.beforeShot, state.stones, s);
  if (kind === 'takeout' || kind === 'takeout-rollout') save.stats.takeouts++;
  if (kind === 'button-draw') save.stats.buttonDraws++;
  writeSave();
}
function advanceAfterShot() {
  if (state.mode === 'challenge') return finishChallenge();
  if (state.mode === 'tutorial') return finishTutorialStep();
  state.stoneIndex++;
  if (state.stoneIndex >= STONES_PER_END * 2) return finishEnd();
  beginTurn();
}
function finishEnd() {
  const res = scoreEnd(state.stones);
  state.counting = new Set(res.counting);
  for (let t = 0; t < 2; t++) {
    state.scores[t][state.end - 1] = res.team === t ? res.points : 0;
  }
  save.stats.ends++;
  const stole = res.team !== -1 && res.team !== state.hammerTeam;
  if (res.team === 0 && stole) save.stats.steals++;
  if (res.team === 0 && res.points >= 3) save.stats.bigEnds++;
  writeSave();
  const [a, b] = totals();
  const names = ['AMBER', state.matchCfg.opponentShort];
  let headline, detail;
  if (res.team === -1) {
    headline = 'BLANK END';
    detail = pick(rng, COMMENTARY.blank);
    banner('BLANK END');
  } else {
    headline = `${names[res.team]} +${res.points}${stole ? ' — A STEAL!' : ''}`;
    detail = res.points >= 3 ? pick(rng, COMMENTARY.bigEnd)
      : stole ? pick(rng, COMMENTARY.steal)
      : `${names[res.team]} take ${res.points} from end ${state.end}.`;
    banner(`${names[res.team]} +${res.points}`);
    if (res.team === 0) sfx.score(res.points);
    if (stole && res.team === 0) sfx.steal();
  }
  const matchDone = state.end >= state.endsTotal && a !== b;
  const extra = state.end >= state.endsTotal && a === b;
  state.phase = 'endsummary';
  state.camera = { cx: 44.5, viewLen: 17 };
  refreshHud();
  setTimeout(() => {
    Screens.showEndSummary(api, {
      headline, detail, scores: state.scores,
      hammerNext: matchDone ? '' : names[nextHammer(state.hammerTeam, res)],
      hammerHistory: state.hammerHistory, names,
      nextLine: matchDone ? `Final: AMBER ${a} — ${b} ${names[1]}`
        : extra ? 'Tied! One extra end decides it. Hammer stays with the team that did not score.'
        : `Score: AMBER ${a} — ${b} ${names[1]} · End ${state.end + 1} next, ` +
          `${names[nextHammer(state.hammerTeam, res)]} hold the hammer.`,
      button: matchDone ? '🏆 See the result' : extra ? '🥌 Play the extra end' : `🥌 End ${state.end + 1}`,
      onNext: () => {
        Screens.hideOverlay();
        if (matchDone) return finishMatch(a, b);
        state.hammerTeam = nextHammer(state.hammerTeam, res);
        state.end++;
        startEnd();
      },
    });
  }, 1400);
}
function finishMatch(a, b) {
  const won = a > b;
  save.stats.matches++;
  if (won) save.stats.wins++;
  const cfg = state.matchCfg;
  let nextClub = null, onNextClub = null;
  if (cfg.tournamentIdx !== undefined && won) {
    if (cfg.tournamentIdx >= save.tournament.beaten) {
      save.tournament.beaten = Math.min(CLUBS.length, cfg.tournamentIdx + 1);
    }
    if (save.tournament.beaten >= CLUBS.length && cfg.tournamentIdx === CLUBS.length - 1) {
      save.tournament.trophies++;
    }
    if (save.tournament.beaten < CLUBS.length) {
      nextClub = CLUBS[save.tournament.beaten].name;
      onNextClub = () => Screens.showTournament(api, save);
    }
  }
  save.match = null;
  writeSave();
  state.phase = 'matchover';
  if (won) {
    sfx.win(); banner('VICTORY!');
    for (let i = 0; i < 160; i++) {
      state.particles.push({ x: SHEET.teeX - 3 + rng() * 6, y: (rng() - 0.5) * 4.6,
        vx: (rng() - 0.5) * 1.6, vy: (rng() - 0.5) * 1.6, r: 2 + rng() * 3,
        life: 1.2 + rng(), col: ['#ffc93c', '#ff6b4a', '#2fe0cf', '#fff6e3'][i % 4] });
    }
  }
  else { sfx.lose(); banner('DEFEAT'); }
  Screens.showMatchResult(api, {
    icon: won ? '🏆' : '🥌',
    headline: won ? 'YOU WIN THE MATCH!' : `${cfg.opponentShort} TAKE IT`,
    detail: (won
      ? `AMBER ${a} — ${b} ${cfg.opponentShort}. The clubhouse cocoa is on them.`
      : `AMBER ${a} — ${b} ${cfg.opponentShort}. Shake hands, sweep up, run it back.`) +
      `<br>Career: ${save.stats.wins}/${save.stats.matches} matches · ${save.stats.steals} steals · ` +
      `${save.stats.bigEnds} big ends · ${save.stats.buttonDraws} button draws · ${save.stats.takeouts} take-outs`,
    scores: state.scores, hammerHistory: state.hammerHistory,
    names: ['AMBER', cfg.opponentShort],
    rematch: () => startMatch(cfg),
    nextClub, onNextClub,
  });
  refreshHud();
}

// ------------------------------------------------------------ challenges
function startChallenge(id) {
  const ch = CHALLENGES.find(c => c.id === id);
  state.mode = 'challenge';
  state.challenge = ch;
  state.matchCfg = { opponentShort: 'TEAL' };
  state.stones = ch.stones.map(([team, x, y]) => {
    const s = makeStone(team, x, y); s.id = stoneId++; s.delivered = true; return s;
  });
  state.currentTeam = 0;
  state.stoneIndex = 10; // no free-guard protection in challenges
  state.hammerTeam = 0;
  state.counting = null;
  state.brushTrail = [];
  state.venue = `${ch.icon} ${ch.name}`;
  Screens.hideOverlay();
  state.phase = 'aim';
  resetAim();
  showAimControls(true);
  refreshHud();
  ticker(`${ch.icon} ${ch.name}: ${ch.text}`, 7);
}
function finishChallenge() {
  const ch = state.challenge;
  const res = judgeChallenge(ch, state.beforeShot, state.stones, state.delivered,
    distToTee, inHouse, inFreeGuardZone);
  const prev = save.challenges[ch.id] || 0;
  if (res.stars > prev) { save.challenges[ch.id] = res.stars; writeSave(); }
  state.phase = 'challengedone';
  if (res.stars >= 2) sfx.score(res.stars);
  const idx = CHALLENGES.indexOf(ch);
  const next = CHALLENGES[idx + 1];
  setTimeout(() => Screens.showChallengeResult(api, {
    icon: ch.icon, name: ch.name, stars: res.stars, text: res.text,
    onRetry: () => startChallenge(ch.id),
    nextId: next?.id,
    onNext: () => next && startChallenge(next.id),
    onList: () => { toMenu(); Screens.showChallenges(api, save); },
  }), 900);
}

// -------------------------------------------------------------- tutorial
const TUTORIAL = [
  { text: 'Step 1/4 — Draw: drag to aim at the house, keep Draw weight, press DELIVER.',
    stones: [], check: s => s.inPlay && inHouse(s),
    ok: 'In the house! That is a draw.', retry: 'Not in the house — try Draw weight again.' },
  { text: 'Step 2/4 — Curl: a guard blocks the centre. Aim wide, set curl with Q/E, bend around it.',
    stones: [[1, SHEET.teeX - 2.6, 0]], check: s => s.inPlay && inHouse(s),
    ok: 'You curled around the guard!', retry: 'Aim wider of the guard and let the curl work.' },
  { text: 'Step 3/4 — Sweep: this stone is light. Deliver, then HOLD Space / press-and-hold to sweep it home.',
    stones: [], presetSpeed: 4.35, check: s => s.inPlay && inHouse(s),
    ok: 'Sweeping saved it — farther and straighter!', retry: 'Sweep earlier and harder: hold, do not tap.' },
  { text: 'Step 4/4 — Take-out: use Take-out weight and remove the teal stone.',
    stones: [[1, SHEET.teeX - 0.3, 0.1]], presetSpeed: 6.60,
    check: (s, before, after) => before.some((b, i) => b.team === 1 && b.inPlay && !after[i].inPlay),
    ok: 'CRACK! Tutorial complete — you are a curler now.', retry: 'Hit it squarer: aim at its centre.' },
];
function startTutorial() {
  state.mode = 'tutorial';
  state.tutorialStep = 0;
  state.matchCfg = { opponentShort: 'TEAL' };
  Screens.hideOverlay();
  setupTutorialStep();
}
function setupTutorialStep() {
  const step = TUTORIAL[state.tutorialStep];
  state.stones = step.stones.map(([team, x, y]) => {
    const s = makeStone(team, x, y); s.id = stoneId++; s.delivered = true; return s;
  });
  state.currentTeam = 0;
  state.stoneIndex = 10;
  state.hammerTeam = 0;
  state.counting = null;
  state.brushTrail = [];
  state.venue = '🥌 Tutorial';
  state.phase = 'aim';
  resetAim();
  if (step.presetSpeed) { state.aim.speed = step.presetSpeed; syncAimUi(); updateAimPath(); }
  showAimControls(true);
  refreshHud();
  ticker(step.text, 12);
}
function finishTutorialStep() {
  state.phase = 'tutorialwait';
  const step = TUTORIAL[state.tutorialStep];
  const ok = step.check(state.delivered, state.beforeShot, state.stones);
  if (ok) {
    toast('✓ ' + step.ok);
    sfx.score(2);
    state.tutorialStep++;
    if (state.tutorialStep >= TUTORIAL.length) {
      save.seenTutorial = true;
      writeSave();
      setTimeout(() => { toMenu(); }, 1600);
      return;
    }
    setTimeout(setupTutorialStep, 1500);
  } else {
    toast(step.retry);
    setTimeout(setupTutorialStep, 1500);
  }
}

// ---------------------------------------------------------- save / resume
function saveSnapshot() {
  if (state.mode !== 'match' || !state.matchCfg) return;
  save.match = {
    cfg: state.matchCfg, end: state.end, endsTotal: state.endsTotal,
    hammerTeam: state.hammerTeam, stoneIndex: state.stoneIndex,
    scores: state.scores, hammerHistory: state.hammerHistory,
    ice: state.ice.id,
    stones: state.stones.filter(s => s.inPlay).map(s =>
      ({ team: s.team, x: s.x, y: s.y, angle: s.angle })),
  };
  writeSave();
}
function continueMatch() {
  const m = save.match;
  if (!m) return;
  state.mode = 'match';
  state.matchCfg = m.cfg;
  state.end = m.end; state.endsTotal = m.endsTotal;
  state.hammerTeam = m.hammerTeam; state.stoneIndex = m.stoneIndex;
  state.scores = m.scores; state.hammerHistory = m.hammerHistory;
  state.stones = m.stones.map(o => {
    const s = makeStone(o.team, o.x, o.y);
    s.id = stoneId++; s.angle = o.angle || 0; s.delivered = true; return s;
  });
  state.venue = m.cfg.venue || '';
  state.ice = ICE_CONDITIONS.find(c => c.id === m.ice) || ICE_CONDITIONS[0];
  state.counting = null;
  Screens.hideOverlay();
  beginTurn();
  ticker('Welcome back to the sheet.');
}
function toMenu() {
  state.phase = 'menu';
  state.mode = 'match';
  showAimControls(false);
  showSweepControls(false);
  stageMenuScene();
  refreshHud();
  Screens.showMenu(api, save);
}
function stageMenuScene() {
  // A living house behind the menu glass.
  state.stones = [
    [0, SHEET.teeX - 0.25, 0.3], [1, SHEET.teeX + 0.55, -0.45],
    [0, SHEET.teeX - 2.6, 0.05], [1, SHEET.teeX - 0.95, 0.85],
    [0, SHEET.teeX + 0.9, 0.75], [1, SHEET.teeX - 1.5, -0.7],
  ].map(([team, x, y]) => {
    const s = makeStone(team, x, y); s.id = stoneId++; s.delivered = true;
    s.angle = rng() * 6.28; return s;
  });
  state.brushTrail = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    state.brushTrail.push({
      x: 24 + t * 16.6, y: Math.sin(t * 2.4) * 1.1 - t * 0.6, heat: 0.35 + t * 0.6,
    });
  }
  state.camera = { cx: 35.5, viewLen: 26 };
  state.venue = '';
}

const api = {
  startMatch, startChallenge, startTutorial, continueMatch, toMenu,
  quickPlay() {
    startMatch({ diff: 'club', ends: 6, hotseat: false, hammerTeam: 1, opponent: 'TEAL' });
  },
  dailyChallenge() {
    const day = Math.floor(Date.now() / 86400000);
    startChallenge(CHALLENGES[day % CHALLENGES.length].id);
    ticker(`📅 Shot of the Day: ${state.challenge.name} — ${state.challenge.text}`, 7);
  },
  click: () => { unlockAudio(); sfx.click(); },
  setSetting(key, val) {
    save.settings[key] = val;
    state.settings = save.settings;
    writeSave();
    applySettings();
  },
  resetSave() { resetSave(); Object.assign(save, loadSave()); state.settings = save.settings; applySettings(); },
  abandonMatch() { save.match = null; writeSave(); toMenu(); },
};
Screens.setClickSfx(api.click);
function applySettings() {
  setSoundEnabled(save.settings.sound);
  $('btn-sound').textContent = save.settings.sound ? '🔊' : '🔇';
  document.body.classList.toggle('hicontrast', save.settings.highContrast);
  document.body.classList.toggle('bigtext', save.settings.bigText);
  updateAimPath();
}

// ------------------------------------------------------------------ input
const canvas = $('rink');
let dragging = false, lastPointer = null, dragStart = null;
canvas.addEventListener('pointerdown', e => {
  unlockAudio();
  if (state.phase === 'sliding') { state.sweep.held = true; }
  if (state.phase !== 'aim' || !isHumanTurn()) return;
  dragging = true;
  dragStart = { x: e.clientX, y: e.clientY, speed: state.aim.speed };
  lastPointer = { x: e.clientX, y: e.clientY };
  aimAtPointer(e);
});
window.addEventListener('pointermove', e => {
  if (state.phase === 'sliding' && lastPointer) {
    const d = Math.hypot(e.clientX - lastPointer.x, e.clientY - lastPointer.y);
    state.sweep.scrub = Math.min(1, state.sweep.scrub + d / 260);
  }
  lastPointer = { x: e.clientX, y: e.clientY };
  if (dragging && state.phase === 'aim') aimAtPointer(e);
});
window.addEventListener('pointerup', () => { dragging = false; dragStart = null; state.sweep.held = false; });
canvas.addEventListener('wheel', e => {
  if (state.phase !== 'aim' || !isHumanTurn()) return;
  e.preventDefault();
  state.aim.speed = Math.max(3.2, Math.min(8.6, state.aim.speed - Math.sign(e.deltaY) * 0.09));
  syncAimUi(); updateAimPath();
}, { passive: false });
function aimAtPointer(e) {
  const p = renderer.fromScreen(e.clientX, e.clientY);
  if (dragStart && Math.abs(e.clientY - dragStart.y) > 26) {
    // Pull-back delivery: drag down for more weight, up for less.
    state.aim.speed = Math.max(3.2, Math.min(8.6,
      dragStart.speed + (e.clientY - dragStart.y) / 90));
    syncAimUi();
  }
  state.aimTarget = {
    x: Math.max(SHEET.hogFarX - 4, Math.min(SHEET.backX + 0.5, p.x)),
    y: Math.max(-2.4, Math.min(2.4, p.y)),
  };
  const dx = state.aimTarget.x - SHEET.releaseX;
  const drift = state.aim.curl * 0.95;
  state.aim.angle = Math.atan2(state.aimTarget.y - drift, dx);
  updateAimPath();
}
$('weight').addEventListener('input', e => {
  state.aim.speed = 3.2 + Number(e.target.value) / 1000 * 5.4;
  $('weightlabel').textContent = `${weightLabel(state.aim.speed)} · ${state.aim.speed.toFixed(2)} m/s`;
  updateAimPath();
});
function setCurl(c) {
  state.aim.curl = Math.max(-1, Math.min(1, c));
  syncAimUi();
  // Re-aim at the same target with the new curl.
  const dx = state.aimTarget.x - SHEET.releaseX;
  state.aim.angle = Math.atan2(state.aimTarget.y - state.aim.curl * 0.95, dx);
  updateAimPath();
}
$('curl-left').addEventListener('click', () => setCurl(state.aim.curl - 0.25));
$('curl-right').addEventListener('click', () => setCurl(state.aim.curl + 0.25));
function preset(id, speed, tx, ty) {
  const el = $(id);
  el.addEventListener('click', () => {
    unlockAudio(); sfx.click();
    state.aim.speed = speed;
    state.aimTarget = { x: tx, y: ty };
    const dx = tx - SHEET.releaseX;
    state.aim.angle = Math.atan2(ty - state.aim.curl * 0.95, dx);
    syncAimUi();
    el.classList.add('on');
    updateAimPath();
  });
}
preset('shot-draw', 4.89, SHEET.teeX, 0);
preset('shot-guard', 4.55, SHEET.teeX - 2.7, 0);
preset('shot-freeze', 4.78, SHEET.teeX - 0.62, 0);
preset('shot-raise', 5.50, SHEET.teeX - 2.7, 0);
preset('shot-peel', 8.00, SHEET.teeX - 2.7, 0);
preset('shot-hit', 6.60, SHEET.teeX - 0.3, 0);
preset('shot-around', 4.95, SHEET.teeX - 0.9, 0.85);
preset('shot-corner', 4.62, SHEET.teeX - 2.9, 1.15);
$('deliver').addEventListener('click', () => {
  unlockAudio();
  if (state.phase === 'aim' && isHumanTurn()) {
    deliver(state.aim.angle, state.aim.speed, state.aim.curl);
  }
});
const sweepBtn = $('sweepbtn');
sweepBtn.addEventListener('pointerdown', e => { e.preventDefault(); unlockAudio(); state.sweep.held = true; });
window.addEventListener('pointerup', () => { state.sweep.held = false; });
$('btn-replay').addEventListener('click', () => {
  unlockAudio(); sfx.click();
  if (state.replayPath && state.replayPath.length > 10) state.replay = { t: 0 };
});
$('btn-menu').addEventListener('click', () => {
  unlockAudio(); sfx.click();
  if (state.phase === 'menu') Screens.showMenu(api, save);
  else Screens.showPause(api, save);
});
$('btn-help').addEventListener('click', () => { unlockAudio(); Screens.showHow(api, save); });
$('btn-sound').addEventListener('click', () => {
  api.setSetting('sound', !save.settings.sound);
  if (save.settings.sound) sfx.click();
});
window.addEventListener('keydown', e => {
  if (e.repeat && e.code !== 'Space') return;
  unlockAudio();
  if (e.code === 'Space') {
    e.preventDefault();
    if (state.phase === 'sliding') state.sweep.held = true;
    else if (state.phase === 'aim' && isHumanTurn()) deliver(state.aim.angle, state.aim.speed, state.aim.curl);
  }
  if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('clean');
  if (state.phase !== 'aim' || !isHumanTurn()) return;
  const fine = e.shiftKey ? 0.0006 : 0.0022;
  if (e.key === 'ArrowLeft') { state.aim.angle -= fine; updateAimPath(); }
  if (e.key === 'ArrowRight') { state.aim.angle += fine; updateAimPath(); }
  if (e.key === 'ArrowUp') { state.aim.speed = Math.min(8.6, state.aim.speed + 0.09); syncAimUi(); updateAimPath(); }
  if (e.key === 'ArrowDown') { state.aim.speed = Math.max(3.2, state.aim.speed - 0.09); syncAimUi(); updateAimPath(); }
  if (e.key === 'q' || e.key === 'Q') setCurl(state.aim.curl - 0.15);
  if (e.key === 'e' || e.key === 'E') setCurl(state.aim.curl + 0.15);
  if (e.key === 'Enter') deliver(state.aim.angle, state.aim.speed, state.aim.curl);
});
window.addEventListener('keyup', e => {
  if (e.code === 'Space') state.sweep.held = false;
});

// --------------------------------------------------------------- main loop
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (state.slowmoT > 0) { state.slowmoT -= dt; dt *= 0.32; }
  else if (state.phase === 'sliding') dt *= 1.5; // broadcast pace
  state.time += dt;
  tick(dt);
  renderer.draw(state);
}
function tick(dt) {
  if (state.frozen) return; // staged screenshot state
  if (state.replay) {
    state.replay.t += dt;
    const path = state.replayPath || [];
    const idx = Math.min(path.length - 1, Math.floor(state.replay.t / 2.6 * path.length));
    state.replayGhost = path[idx] || null;
    if (state.replayGhost) {
      state.camera = { cx: Math.max(15, Math.min(38.5, state.replayGhost.x + 7.5)), viewLen: 21 };
    }
    if (state.replay.t > 2.8) { state.replay = null; state.replayGhost = null; }
  }
  if (tickerTimer > 0) { tickerTimer -= dt; if (tickerTimer <= 0) $('ticker').textContent = ''; }
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').classList.remove('show'); }
  if (state.bannerT > 0) { state.bannerT -= dt; if (state.bannerT <= 0) state.banner = ''; }
  // Particles and floaters.
  for (const p of state.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.life -= dt * 1.4;
  }
  state.particles = state.particles.filter(p => p.life > 0);
  for (const f of state.floaters) f.life -= dt;
  state.floaters = state.floaters.filter(f => f.life > 0);
  for (const r of state.rings) r.life -= dt * 1.6;
  state.rings = state.rings.filter(r => r.life > 0);
  state.shake = Math.max(0, state.shake - dt * 2.4);
  // Brush trail fades slowly.
  for (const t of state.brushTrail) t.heat *= Math.pow(0.55, dt);
  state.brushTrail = state.brushTrail.filter(t => t.heat > 0.03).slice(-260);

  if (state.phase === 'aim') {
    state.camera = { cx: 34.5, viewLen: 26 };
    if (!isHumanTurn() && state.mode === 'match') {
      state.aiTimer -= dt;
      if (state.aiTimer <= 0) {
        const diff = DIFFICULTIES[state.matchCfg.diff] || DIFFICULTIES.club;
        const [ta, tb] = totals();
        const shot = chooseAiShot(state.stones, 1, state.stoneIndex, state.hammerTeam, diff, rng,
          { scoreDiff: tb - ta, endsLeft: state.endsTotal - state.end + 1,
            style: state.matchCfg.style, ice: state.ice });
        state.aiSweep = diff.sweep;
        deliver(shot.angle, shot.speed, shot.curl);
      }
    }
    updateLoops({ crowdLevel: 0.035 });
  } else if (state.phase === 'delivering') {
    state.deliverT += dt;
    const s = state.delivered;
    const t = Math.min(1, state.deliverT / 0.75);
    s.x = SHEET.hackX + 0.4 + (SHEET.releaseX - SHEET.hackX - 0.4) * (t * t * (3 - 2 * t));
    s.y = Math.sin(state.pendingShot.angle) * 0.4 * t;
    state.camera = { cx: Math.max(16, s.x + 9), viewLen: 25 };
    if (t >= 1) releaseStone();
  } else if (state.phase === 'sliding') {
    stepSliding(dt);
  } else if (state.phase === 'settle') {
    state.settleT -= dt;
    updateLoops({ crowdLevel: 0.05 });
    if (state.settleT <= 0) advanceAfterShot();
  } else {
    updateLoops({ crowdLevel: state.phase === 'menu' ? 0.025 : 0.045 });
  }
}
function stepSliding(dt) {
  const s = state.delivered;
  // Sweep heat: holding builds it, scrubbing boosts it, it decays fast.
  const humanStone = s.team === 0 || !!state.matchCfg?.hotseat || state.mode !== 'match';
  const canSweep = humanStone || s.x > SHEET.teeX; // opponent sweep only past tee
  let target = 0;
  if (!humanStone && state.mode === 'match') {
    target = (state.aiSweep || 0.5) * 0.42; // rival sweepers do their job
  } else if (state.sweep.held && canSweep) {
    target = 0.72 + state.sweep.scrub * 0.28;
  }
  state.sweep.heat += (target - state.sweep.heat) * Math.min(1, dt * (target > state.sweep.heat ? 5 : 2.2));
  state.sweep.scrub *= Math.pow(0.25, dt);
  state.sweep.active = state.sweep.heat > 0.12 && s.moving;
  $('sweepfill').style.width = `${Math.round(state.sweep.heat * 100)}%`;
  sweepBtn.classList.toggle('sweeping', state.sweep.active && humanStone);
  if (state.sweep.heat > 0.85 && rng() < dt * 0.5) ticker(pick(rng, COMMENTARY.sweep), 2.2);
  state.sweepPulseT -= dt;
  if (state.sweep.active && humanStone && state.sweepPulseT <= 0) {
    sfx.sweepPulse(state.sweep.heat);
    state.sweepPulseT = 0.22;
    if (state.sweep.heat > 0.85 && navigator.vibrate) navigator.vibrate(8);
  }
  if (state.sweep.heat > 0.85 && !state.sweep.hardCalled) {
    state.sweep.hardCalled = true;
    state.floaters.push({ x: s.x, y: s.y - 1.1, text: 'HARD!', col: '#ff6b4a', life: 1.1 });
  }
  if (state.sweep.heat < 0.3) state.sweep.hardCalled = false;

  const sub = 3;
  for (let i = 0; i < sub; i++) {
    const events = stepPhysics(state.stones, dt / sub, state.sweep.heat, s,
      state.mode === 'match' ? state.ice : null);
    for (const ev of events) {
      state.touched = true;
      sfx.clack(ev.impact);
      spawnSpray(ev.b.x, ev.b.y, Math.min(16, 4 + ev.impact * 6));
      state.rings.push({ x: ev.b.x, y: ev.b.y, life: 1,
        col: ev.impact > 1.5 ? '#ffc93c' : 'rgba(255,255,255,.8)' });
      if (ev.impact > 1.5 && !state.settings.reducedMotion) state.shake = 0.55;
      if (ev.impact > 1.5) {
        if (state.settings.slowmo && !state.settings.reducedMotion) state.slowmoT = 0.55;
        state.floaters.push({ x: ev.b.x, y: ev.b.y - 0.8, text: 'CRACK!',
          col: '#ffc93c', life: 1.3 });
      }
    }
  }
  // Trails.
  if (s.moving) {
    s.trail.push({ x: s.x, y: s.y });
    if (state.replayPath && state.replayPath.length < 900) {
      state.replayPath.push({ x: s.x, y: s.y, team: s.team });
    }
    if (s.trail.length > 220) s.trail.shift();
    if (state.sweep.active) {
      state.brushTrail.push({ x: s.x + 0.3, y: s.y, heat: state.sweep.heat });
    }
    if (stoneSpeed(s) > 1.6 && rng() < 0.5) spawnSpray(s.x, s.y, 1);
  }
  state.camera = {
    cx: Math.max(15, Math.min(38.5, s.x + 7.5)),
    viewLen: s.x > 30 ? 20 : 25,
  };
  const excitement = s.x > SHEET.hogFarX
    ? Math.min(1, Math.max(0, 1.4 - distToTee(s) / 9)) : 0;
  updateLoops({
    stoneSpeed: stoneSpeed(s),
    sweeping: state.sweep.active ? state.sweep.heat : 0,
    scrub: state.sweep.scrub, excitement,
    crowdLevel: 0.04 + (s.x > SHEET.hogFarX ? 0.03 : 0),
  });
  if (!anyMoving(state.stones)) finishShot();
}
function spawnSpray(x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = rng() * 6.283, v = 0.4 + rng() * 1.3;
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      r: 1 + rng() * 2.4, life: 0.5 + rng() * 0.6,
      col: rng() < 0.75 ? '#ffffff' : '#bfe6f2',
    });
  }
  if (state.particles.length > 420) state.particles.splice(0, state.particles.length - 420);
}

// ------------------------------------------------------- screenshot staging
function stageShot(name) {
  document.body.classList.add('clean');
  // Deterministic staged states for the dossier screenshots (?shot=...).
  state.mode = 'match';
  state.matchCfg = { diff: 'club', ends: 8, hotseat: false, opponent: 'TEAL', opponentShort: 'TEAL' };
  state.endsTotal = 8;
  state.end = 3;
  state.scores = [[2, 0], [0, 1]];
  state.hammerTeam = 0;
  state.hammerHistory = [1, 0, 0];
  state.venue = '🏔️ BUTTONFROST — Alpine Club Championship';
  state.ice = ICE_CONDITIONS[1];
  const put = (team, x, y, angle = 0) => {
    const s = makeStone(team, x, y); s.id = stoneId++; s.delivered = true; s.angle = angle;
    state.stones.push(s); return s;
  };
  if (name === 'cover') {
    state.stoneIndex = 11; state.currentTeam = 1; state.phase = 'sliding';
    put(0, SHEET.teeX - 0.28, 0.32, 0.7); put(1, SHEET.teeX + 1.25, -0.9, 2.1);
    put(0, SHEET.teeX - 2.6, 0.02, 1.2); put(1, SHEET.teeX - 1.05, 0.95, 0.4);
    put(0, SHEET.teeX + 0.95, 0.8, 2.8); put(1, SHEET.teeX - 1.7, -0.75, 1.9);
    const hero = put(1, SHEET.teeX - 4.1, -0.55, 0.3);
    hero.moving = true; hero.vx = 2.6; hero.vy = 0.35; hero.rot = 0.85;
    state.delivered = hero;
    state.sweep = { active: true, heat: 0.92, held: true, scrub: 0.8 };
    state.brushTrail = [];
    for (let i = 0; i <= 46; i++) {
      const t = i / 46;
      state.brushTrail.push({ x: 27.5 + t * 9.9, y: -1.35 + Math.sin(t * 2.2) * 0.65 + t * 0.8,
        heat: 0.4 + t * 0.6 });
    }
    hero.trail = state.brushTrail.map(p => ({ x: p.x, y: p.y }));
    state.rings = [{ x: hero.x + 0.4, y: hero.y, life: 0.75, col: '#ffc93c' }];
    state.floaters = [{ x: hero.x + 0.3, y: hero.y - 1.15, text: 'HARD!',
      col: '#ff6b4a', life: 1.2 }];
    state.camera = { cx: 38.6, viewLen: 16.5 };
    renderer.view.cx = 38.6; renderer.view.viewLen = 16.5;
    showSweepControls(true);
    $('sweepfill').style.width = '92%';
    ticker('END 3 · AMBER LIE 2 — TEAL SWEEPING TO STEAL!');
  } else if (name === 'aim') {
    state.ice = ICE_CONDITIONS[0];
    state.stoneIndex = 14; state.currentTeam = 0; state.phase = 'aim';
    put(1, SHEET.teeX - 0.35, 0.25, 1.1); put(0, SHEET.teeX + 0.7, -0.6, 0.2);
    put(1, SHEET.teeX - 2.6, 0.6, 2.4); put(0, SHEET.teeX - 1.2, 0.95, 0.9);
    put(1, SHEET.teeX + 1.0, 0.7, 1.7);
    state.aim = { angle: Math.atan2(-0.85 * 0.95, 35.1), speed: 4.82, curl: 0.85 };
    state.aimTarget = { x: SHEET.teeX, y: 0 };
    syncAimUi(); updateAimPath();
    state.camera = { cx: 36.8, viewLen: 19 };
    renderer.view.cx = 36.8; renderer.view.viewLen = 19;
    showAimControls(true);
    ticker('🔨 HAMMER · LAST STONE — COME AROUND THE GUARD!');
  } else if (name === 'tournament') {
    state.phase = 'menu';
    stageMenuScene();
    save.tournament.beaten = Math.max(save.tournament.beaten, 3);
    Screens.showTournament(api, save);
  } else if (name === 'score') {
    state.stoneIndex = 16; state.currentTeam = 0; state.phase = 'endsummary';
    const a = put(0, SHEET.teeX - 0.22, 0.18, 0.5);
    const b = put(0, SHEET.teeX + 0.55, -0.42, 1.4);
    put(1, SHEET.teeX - 1.05, 0.8, 2.2); put(1, SHEET.teeX + 1.0, 0.72, 0.1);
    put(0, SHEET.teeX - 2.6, 0.0, 1.0); put(1, SHEET.teeX - 1.65, -0.7, 2.9);
    state.counting = new Set([a, b]);
    state.scores = [[2, 0, 2], [0, 1, 0]];
    state.camera = { cx: 44.5, viewLen: 17 };
    renderer.view.cx = 44.5; renderer.view.viewLen = 17;
    showAimControls(false);
    ticker('');
    Screens.showEndSummary(api, {
      headline: 'AMBER +2 — END COMPLETE',
      detail: 'Two counting stones, hammer changes hands.',
      scores: state.scores, hammerHistory: state.hammerHistory,
      names: ['AMBER', 'TEAL'],
      hammerNext: 'TEAL',
      nextLine: 'Score: AMBER 4 — 1 TEAL · End 4 next.',
      button: '🥌 End 4', onNext: () => {},
    });
  }
  refreshHud();
}

// -------------------------------------------------------------------- boot
applySettings();
const shot = params.get('shot');
if (shot) {
  state.frozen = true;
  stageShot(shot);
} else {
  state.phase = 'menu';
  stageMenuScene();
  refreshHud();
  Screens.showMenu(api, save);
}
requestAnimationFrame(frame);

// Test hooks: the playthrough suite drives the real game through these.
window.__game = {
  state, api, startMatch, startChallenge, startTutorial, deliver,
  setAim(angle, speed, curl) {
    state.aim = { angle, speed, curl };
    syncAimUi(); updateAimPath();
  },
  holdSweep(on) { state.sweep.held = on; },
  scoreEnd: () => scoreEnd(state.stones),
  version: 'buttonfrost-3.0',
};
