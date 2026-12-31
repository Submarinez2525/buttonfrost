// Stone physics: friction, late curl, granite collisions, sweeping.
// Pure functions over plain stone objects so the AI can clone and simulate
// thousands of candidate shots with exactly the rules the player feels.
import { SHEET, STONE_R, PHYS } from './config.js';

export function makeStone(team, x, y) {
  return {
    team, x, y, vx: 0, vy: 0, rot: 0, angle: 0,
    moving: false, inPlay: true, delivered: false, id: 0,
    trail: [], // recent positions, for the polished brush-trail look
  };
}
export function cloneStones(stones) {
  return stones.map(s => ({ ...s, trail: [] }));
}
export function stoneSpeed(s) { return Math.hypot(s.vx, s.vy); }
export function distToTee(s) { return Math.hypot(s.x - SHEET.teeX, s.y - SHEET.centreY); }
export function inHouse(s) { return distToTee(s) <= SHEET.houseR + STONE_R; }
export function inFreeGuardZone(s) {
  // Between the far hog line and the tee, outside the house.
  return s.x > SHEET.hogFarX && s.x < SHEET.teeX && !inHouse(s) &&
    Math.abs(s.y) < SHEET.width / 2;
}

// Advance every moving stone by dt. sweepHeat (0..1) applies to the stone
// currently being swept (the delivered stone while it still travels).
// Returns a list of collision events {a, b, impact} for sound and drama.
export function stepPhysics(stones, dt, sweepHeat = 0, sweptStone = null, ice = null) {
  const events = [];
  for (const s of stones) {
    if (!s.inPlay || !s.moving) continue;
    const speed = stoneSpeed(s);
    if (speed <= PHYS.stopSpeed) { s.vx = 0; s.vy = 0; s.moving = false; continue; }
    const swept = s === sweptStone;
    const heat = swept ? sweepHeat : 0;
    // Curl: lateral acceleration perpendicular to travel, growing as the
    // stone slows (the famous late bend). Sweeping straightens it.
    const curlAccel = s.rot * PHYS.curlK * (ice?.curl ?? 1) * (1.6 / (speed + 0.55)) *
      (1 - PHYS.sweepCurlCut * heat);
    const px = -s.vy / speed, py = s.vx / speed; // left-hand perpendicular
    s.vx += px * curlAccel * dt;
    s.vy += py * curlAccel * dt;
    // Friction: constant deceleration, cut by sweeping.
    const decel = PHYS.friction * (ice?.friction ?? 1) * (1 - PHYS.sweepFrictionCut * heat);
    const ns = Math.max(0, stoneSpeed(s) - decel * dt);
    const cur = stoneSpeed(s) || 1;
    s.vx *= ns / cur; s.vy *= ns / cur;
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.angle += s.rot * dt * 1.4;
    if (ns <= PHYS.stopSpeed) { s.vx = 0; s.vy = 0; s.moving = false; }
  }
  // Collisions: equal-mass discs, positional separation + impulse.
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.inPlay) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.inPlay) continue;
      let dx = b.x - a.x, dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      const min = STONE_R * 2;
      if (d >= min) continue;
      if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
      const nx = dx / d, ny = dy / d;
      const overlap = (min - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
      const along = rvx * nx + rvy * ny;
      if (along < 0) {
        const impulse = -(1 + PHYS.restitution) / 2 * along;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        // Spin transfer: the struck stone picks up rotation, the shooter
        // keeps some of its own — roll-outs look right.
        const spin = a.rot * PHYS.spinTransfer;
        b.rot += spin; a.rot -= spin * 0.6;
        a.moving = stoneSpeed(a) > PHYS.stopSpeed;
        b.moving = stoneSpeed(b) > PHYS.stopSpeed;
        events.push({ a, b, impact: Math.abs(along) });
      }
    }
  }
  return events;
}

export function anyMoving(stones) { return stones.some(s => s.inPlay && s.moving); }

// Remove stones that left the sheet: side boards, back line, or (for the
// delivered stone) failing to cross the far hog line without touching.
export function cullOutOfPlay(stones, deliveredStone, touched) {
  const removed = [];
  for (const s of stones) {
    if (!s.inPlay) continue;
    let out = false, why = '';
    if (Math.abs(s.y) > SHEET.width / 2 - STONE_R * 0.4) { out = true; why = 'side'; }
    if (s.x - STONE_R > SHEET.backX) { out = true; why = 'through'; }
    if (s.x < SHEET.hogNearX - 2) { out = true; why = 'back'; }
    if (s === deliveredStone && !touched && s.x + STONE_R < SHEET.hogFarX) {
      out = true; why = 'hog';
    }
    if (out) { s.inPlay = false; s.moving = false; removed.push({ stone: s, why }); }
  }
  return removed;
}

// Simulate a delivery to rest on a cloned sheet. Used by the AI planner,
// the aim preview, and the challenge checker — one physics, three jobs.
export function simulateShot(stones, team, angle, speed, curl, sweepHeat = 0, ice = null) {
  const sim = cloneStones(stones);
  const shot = makeStone(team, SHEET.releaseX, 0);
  shot.vx = Math.cos(angle) * speed;
  shot.vy = Math.sin(angle) * speed;
  shot.rot = curl;
  shot.moving = true; shot.delivered = true;
  sim.push(shot);
  let touched = false;
  const path = [{ x: shot.x, y: shot.y }];
  for (let step = 0; step < 1800; step++) {
    const ev = stepPhysics(sim, 1 / 60, sweepHeat, shot, ice);
    if (ev.length) touched = true;
    if (path.length < 400 && step % 5 === 0) path.push({ x: shot.x, y: shot.y });
    if (!anyMoving(sim)) break;
  }
  const removed = cullOutOfPlay(sim, shot, touched);
  return { stones: sim, shot, touched, removed, path };
}
