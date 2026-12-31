// The rival skip: plans by simulating candidate shots with the real
// physics and scoring the position that results. Difficulty is honest —
// weaker skips plan less deeply and throw with a shakier hand.
import { SHEET, STONES_PER_END, PHYS } from './config.js';
import { simulateShot, distToTee, inHouse, inFreeGuardZone } from './physics.js';
import { scoreEnd, throwerFor } from './rules.js';
import { rngError } from './rng.js';

// How good is this sheet for `team`? Points now, guards, shot stone
// distance, and stones buried where they are hard to remove.
export function evaluatePosition(stones, team, stonesLeftForTeam, stonesLeftForOpp) {
  const res = scoreEnd(stones);
  let v = 0;
  if (res.team === team) v += res.points * 10;
  else if (res.team === 1 - team) v -= res.points * 10;
  for (const s of stones) {
    if (!s.inPlay) continue;
    const d = distToTee(s);
    const mine = s.team === team;
    if (inHouse(s)) {
      // Closer is better, and a stone behind the tee is safer.
      const worth = 3.2 * Math.max(0, 1 - d / (SHEET.houseR + 0.3)) + (s.x > SHEET.teeX ? 0.5 : 0);
      v += mine ? worth : -worth;
    } else if (inFreeGuardZone(s)) {
      const worth = Math.abs(s.y) < 0.55 ? 1.15 : 0.55; // centre guard gold
      v += mine ? worth : -worth;
    }
  }
  // Last-stone leverage: stones in hand are worth more late.
  v += (stonesLeftForTeam - stonesLeftForOpp) * 0.15;
  return v;
}

function candidateShots(stones, team, ice = null) {
  const cands = [];
  const opp = stones.filter(s => s.inPlay && s.team !== team);
  const mine = stones.filter(s => s.inPlay && s.team === team);
  // Draws to spots in and around the house, with both curls.
  const drawTargets = [
    [SHEET.teeX, 0], [SHEET.teeX - 0.7, 0.45], [SHEET.teeX - 0.7, -0.45],
    [SHEET.teeX + 0.65, 0.3], [SHEET.teeX + 0.65, -0.3],
    [SHEET.teeX - 1.25, 0], [SHEET.teeX - 0.2, 0.95], [SHEET.teeX - 0.2, -0.95],
  ];
  for (const [tx, ty] of drawTargets) {
    for (const curl of [-0.85, 0.85]) {
      cands.push(aimAt(tx, ty, curl, drawSpeed(tx, ice)));
    }
  }
  // Guards on the centre line and corners.
  for (const gy of [0, 0.75, -0.75]) {
    for (const curl of [-0.7, 0.7]) {
      cands.push(aimAt(SHEET.teeX - 2.7, gy, curl, drawSpeed(SHEET.teeX - 2.7, ice)));
    }
  }
  // Take-outs and taps on every stone that matters.
  for (const t of [...opp, ...mine]) {
    if (t.x < SHEET.hogFarX - 1) continue;
    for (const curl of [-0.55, 0.55]) {
      cands.push(aimAt(t.x, t.y, curl, 6.6));
      cands.push(aimAt(t.x, t.y, curl, 5.6)); // tap / raise weight
    }
    // Freeze: draw weight onto the stone's nose.
    cands.push(aimAt(t.x - 0.62, t.y, t.y >= 0 ? -0.85 : 0.85, drawSpeed(t.x - 0.62, ice)));
  }
  return cands;
}

// Angle that sends a curling stone to (tx, ty): aim wide against the curl.
function aimAt(tx, ty, curl, speed) {
  const dx = tx - 6.4;
  const curlDrift = curl * 0.95; // expected sideways travel, metres
  const aimY = ty - curlDrift;
  return { angle: Math.atan2(aimY, dx), speed, curl };
}
function drawSpeed(tx, ice = null) {
  // v = sqrt(2 a d) with a touch extra for the curl path length.
  return Math.sqrt(2 * PHYS.friction * (ice?.friction ?? 1) * Math.max(4, tx - 6.4)) * 0.995;
}

// Choose a shot. planDepth (0..1) trims the candidate list for weak skips;
// the returned shot already carries the difficulty's throwing error.
export function chooseAiShot(stones, team, stoneIndex, hammerTeam, diff, rng, context = {}) {
  const leftMine = countLeft(stoneIndex, hammerTeam, team) - 1;
  const leftOpp = countLeft(stoneIndex, hammerTeam, 1 - team);
  let cands = candidateShots(stones, team, context.ice || null);
  if (diff.plan < 1) {
    // A rookie mostly thinks "draw to the house" and forgets the guards.
    cands = cands.filter((_, i) => rng() < 0.25 + diff.plan * 0.75 || i < 8);
  }
  let best = null, bestVal = -Infinity;
  const baseVal = evaluatePosition(stones, team, leftMine + 1, leftOpp);
  for (const c of cands) {
    const sim = simulateShot(stones, team, c.angle, c.speed, c.curl, diff.sweep * 0.18, context.ice || null);
    let v = evaluatePosition(sim.stones, team, leftMine, leftOpp);
    // End-game tactics: the scoreboard changes the right shot.
    const res = scoreEnd(sim.stones);
    const lateGame = (context.endsLeft ?? 99) <= 2;
    if (lateGame && (context.scoreDiff ?? 0) > 0) {
      // Protecting a lead: clearing the house and blanking is golden.
      if (res.team === 1 - team) v -= 6;
      if (res.team === -1) v += 3.5;
    } else if (lateGame && (context.scoreDiff ?? 0) < 0) {
      // Chasing: only counting stones matter, guards are worthless.
      if (res.team === team) v += res.points * 4;
      if (res.team === -1) v -= 4;
    }
    if (context.style === 'aggressive' && res.team === team) v += 1.6;
    if (context.style === 'defensive') {
      if (res.team === -1) v += 1.4;
      if (res.team === 1 - team) v -= 2.2;
    }
    if (hammerTeam === team && stoneIndex >= 14 && (context.scoreDiff ?? 0) === 0) {
      // Hammer, tied, last stones: a blank keeps the hammer — value it.
      if (res.team === -1) v += 2.5;
      if (res.team === team && res.points === 1) v -= 1.5;
    }
    // Respect the five-rock rule in planning: never choose a violation.
    if (stoneIndex < 5) {
      const oppGuardGone = stones.some((s, i) =>
        s.team !== team && s.inPlay && inFreeGuardZone(s) && !sim.stones[i].inPlay);
      if (oppGuardGone) v -= 100;
    }
    // A hogged or through stone is a wasted turn.
    if (!sim.shot.inPlay) v -= 2.2;
    if (v > bestVal) { bestVal = v; best = c; }
  }
  if (!best) best = aimAt(SHEET.teeX, 0, 0.85, drawSpeed(SHEET.teeX, context.ice || null));
  return {
    angle: best.angle + rngError(rng, diff.aimErr),
    speed: Math.max(3.0, best.speed + rngError(rng, diff.weightErr)),
    curl: best.curl + rngError(rng, 0.12),
    plannedGain: bestVal - baseVal,
  };
}
function countLeft(stoneIndex, hammerTeam, team) {
  let n = 0;
  for (let i = stoneIndex; i < STONES_PER_END * 2; i++) {
    if (throwerFor(i, hammerTeam) === team) n++;
  }
  return n;
}

// Name the shot the AI (or the player) just played, for commentary.
export function nameShot(before, after, delivered) {
  const opp = 1 - delivered.team;
  const removedOpp = before.filter((s, i) => s.team === opp && s.inPlay && !after[i].inPlay).length;
  if (!delivered.inPlay && removedOpp > 0) return 'takeout-rollout';
  if (removedOpp > 0) return 'takeout';
  if (!delivered.inPlay) return 'lost';
  if (inHouse(delivered) && distToTee(delivered) < 0.45) return 'button-draw';
  if (inHouse(delivered)) return 'draw';
  if (inFreeGuardZone(delivered)) return 'guard';
  return 'short';
}

// The skip's call: one honest tactical sentence for the human's stone,
// read from the actual lie — hammer, guards, counting stones, stones left.
export function skipCall(stones, team, stoneIndex, hammerTeam, scoreDiff = 0, endsLeft = 6) {
  const res = scoreEnd(stones);
  const opp = 1 - team;
  const myLeft = countLeft(stoneIndex, hammerTeam, team);
  const oppInHouse = stones.filter(s => s.inPlay && s.team === opp && inHouse(s));
  const myGuard = stones.some(s => s.inPlay && s.team === team && inFreeGuardZone(s) && Math.abs(s.y) < 0.6);
  const oppGuard = stones.some(s => s.inPlay && s.team === opp && inFreeGuardZone(s) && Math.abs(s.y) < 0.6);
  if (myLeft === 1 && hammerTeam === team) {
    if (res.team === opp) return { call: 'Hammer stone: hit or draw to score', why: `they lie ${res.points} — blanking wastes the hammer` };
    if (res.team === team && res.points >= 2) return { call: 'Hammer stone: guard the two', why: 'draw behind cover or freeze — do not open the door' };
    return { call: 'Hammer stone: draw for two', why: 'come around the guard and sit on the button' };
  }
  if (stoneIndex < 5 && oppGuard) return { call: 'Five-rock rule: guards are safe', why: 'draw around it or post your own centre guard' };
  if (res.team === opp && res.points >= 2 && oppInHouse.length) return { call: 'Damage control: take-out weight', why: `they lie ${res.points} — clear the shot stone before it grows` };
  if (res.team === team && res.points >= 2 && !myGuard) return { call: 'Protect the house: centre guard', why: `you lie ${res.points} — make them curl around a bouncer` };
  if (res.team === -1 && stoneIndex < 4) return { call: 'Set the table: centre guard', why: 'early guard, then draw behind it all end' };
  if (endsLeft <= 1 && scoreDiff < 0) return { call: 'Chasing: stones in the house only', why: 'guards score nothing — draw, draw, draw' };
  if (endsLeft <= 1 && scoreDiff > 0) return { call: 'Protect the lead: clear and blank', why: 'peel guards, keep the house empty' };
  if (oppGuard) return { call: 'Come around the guard', why: 'aim wide, trust the late curl, sweep to straighten' };
  return { call: 'Draw to the button', why: 'dead weight, let it curl in late' };
}

// Broadcast momentum: 0..1 share for team 0 from score, ends left,
// hammer and the current lie. A guide for the crowd, not a promise.
export function momentum(scoreA, scoreB, endsLeft, hammerTeam, lieTeam = -1, liePoints = 0) {
  let v = 0.5 + (scoreA - scoreB) * 0.055 / Math.max(1, Math.sqrt(Math.max(1, endsLeft)));
  v += hammerTeam === 0 ? 0.035 : -0.035;
  if (lieTeam === 0) v += liePoints * 0.03;
  else if (lieTeam === 1) v -= liePoints * 0.03;
  return Math.max(0.04, Math.min(0.96, v));
}
