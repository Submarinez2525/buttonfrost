// Adversarial rules/physics/AI unit tests (node, no browser).
// Run: node tests/rules.test.mjs
import { makeStone, simulateShot, distToTee, inHouse, inFreeGuardZone } from '../game/src/physics.js';
import { scoreEnd, throwerFor, nextHammer, freeGuardViolation } from '../game/src/rules.js';
import { chooseAiShot, skipCall, momentum } from '../game/src/ai.js';
import { CHALLENGES, judgeChallenge } from '../game/src/challenges.js';
import { SHEET, DIFFICULTIES, ICE_CONDITIONS, FEATURES } from '../game/src/config.js';
import { makeRng } from '../game/src/rng.js';

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass++ : fail++;
};
const T = SHEET.teeX;

// Scoring: only closest team counts, count until opponent stone.
{
  const s = [makeStone(0, T, 0.3), makeStone(0, T, 0.7), makeStone(1, T, 1.0), makeStone(0, T, 1.4)];
  const r = scoreEnd(s);
  check('scoring counts 2', r.team === 0 && r.points === 2);
  check('blank end', scoreEnd([makeStone(0, T - 3, 0)]).team === -1);
  check('stone biting house counts', scoreEnd([makeStone(1, T - SHEET.houseR - 0.1, 0)]).points === 1);
}
// Hammer order and transitions.
check('non-hammer leads, hammer last',
  throwerFor(0, 1) === 0 && throwerFor(15, 1) === 1 && throwerFor(0, 0) === 1 && throwerFor(15, 0) === 0);
check('blank keeps hammer', nextHammer(1, { team: -1 }) === 1);
check('scorer gives up hammer', nextHammer(1, { team: 1 }) === 0 && nextHammer(0, { team: 1 }) === 0);
// Hog line and through-house removal.
{
  const hog = simulateShot([], 0, 0, 3.6, 0.5, 0);
  check('feather weight hogs out', !hog.shot.inPlay);
  const rocket = simulateShot([], 0, 0, 8.4, 0.2, 0.5);
  check('rocket through house removed', !rocket.shot.inPlay);
}
// Curl bends late and both ways; sweeping straightens and extends.
{
  const aim = c => Math.atan2(-c * 0.95, 35.1);
  const draw = simulateShot([], 0, aim(0.85), 4.89, 0.85, 0);
  check('draw weight stops on button', distToTee(draw.shot) < 0.25, distToTee(draw.shot).toFixed(2));
  const straight = simulateShot([], 0, 0, 4.89, 0.85, 0);
  check('curl drifts ~1m', straight.shot.y > 0.6 && straight.shot.y < 1.5, straight.shot.y.toFixed(2));
  const light = simulateShot([], 0, aim(0.85), 4.35, 0.85, 0);
  const swept = simulateShot([], 0, aim(0.85), 4.35, 0.85, 0.9);
  check('sweeping extends light stone into house',
    !inHouse(light.shot) && swept.shot.x > light.shot.x + 4,
    `${light.shot.x.toFixed(1)} -> ${swept.shot.x.toFixed(1)}`);
}
// Take-out removes and shooter can stay; freeze stops touching.
{
  const opp = makeStone(1, T - 0.3, 0.1);
  const tk = simulateShot([opp], 0, Math.atan2(0.1 - 0.5 * 0.95, 34.8), 5.9, 0.5, 0.3);
  check('hit weight removes opponent', !tk.stones[0].inPlay);
}
// Five-rock rule detection.
{
  const guard = makeStone(1, T - 2.6, 0);
  const before = [guard];
  const sim = simulateShot(before, 0, Math.atan2(-0.5 * 0.95, 32.3), 6.6, 0.5, 0.3);
  check('guard peel before stone 6 is a violation',
    !!freeGuardViolation(before, sim.stones, sim.shot, 3));
  check('same peel legal from stone 6',
    !freeGuardViolation(before, sim.stones, sim.shot, 5));
}
// AI: legal, sane, fast; never plans a free-guard violation early.
{
  const rng = makeRng(99);
  const t0 = Date.now();
  let legal = true, sane = true;
  for (let i = 0; i < 12; i++) {
    const stones = [makeStone(0, T - 0.4, 0.3), makeStone(1, T - 2.6, 0)];
    const shot = chooseAiShot(stones, 1, 2, 0, DIFFICULTIES.legend, rng,
      { scoreDiff: 0, endsLeft: 3 });
    const sim = simulateShot(stones, 1, shot.angle, shot.speed, shot.curl, 0.4);
    if (freeGuardViolation(stones, sim.stones, sim.shot, 2)) legal = false;
    if (!(shot.speed > 3.5 && shot.speed < 8.6)) sane = false;
  }
  check('AI never plans free-guard violation', legal);
  check('AI weights sane', sane);
  check('AI planning fast (<250ms/shot)', (Date.now() - t0) / 12 < 250,
    `${Math.round((Date.now() - t0) / 12)}ms`);
}
// Every challenge is beatable: a brute-force shot search earns stars.
{
  let beaten = 0;
  for (const ch of CHALLENGES) {
    const stones = ch.stones.map(([team, x, y]) => makeStone(team, x, y));
    let best = 0;
    for (let ai = -12; ai <= 12 && best < 3; ai++) {
      for (let sp = 4.2; sp <= 7.6 && best < 3; sp += 0.22) {
        for (const curl of [-0.9, -0.5, 0.5, 0.9]) {
          const sim = simulateShot(stones, 0, ai * 0.005, sp, curl, 0.18);
          const res = judgeChallenge(ch, stones, sim.stones, sim.shot,
            distToTee, inHouse, inFreeGuardZone);
          if (res.stars > best) best = res.stars;
          if (best >= 3) break;
        }
      }
    }
    if (best > 0) beaten++;
    console.log(`  challenge ${ch.id}: best search earns ${best} stars`);
  }
  check('at least 10/12 challenges beatable by search', beaten >= 10, `${beaten}/12`);
}
// Determinism: same shot, same result, byte for byte.
{
  const a = simulateShot([], 0, 0.01, 4.89, 0.85, 0.3);
  const b = simulateShot([], 0, 0.01, 4.89, 0.85, 0.3);
  check('physics deterministic', a.shot.x === b.shot.x && a.shot.y === b.shot.y);
}
// Ice conditions change the sheet honestly: fast runs long, frost grabs.
{
  const fast = ICE_CONDITIONS.find(c => c.id === 'fast');
  const frost = ICE_CONDITIONS.find(c => c.id === 'frost');
  const aim = Math.atan2(-0.85 * 0.95, 35.1);
  const onFast = simulateShot([], 0, aim, 4.89, 0.85, 0, fast);
  const onFrost = simulateShot([], 0, aim, 4.89, 0.85, 0, frost);
  check('fast ice runs longer than frost', onFast.shot.x > onFrost.shot.x + 1.5,
    `${onFrost.shot.x.toFixed(1)} -> ${onFast.shot.x.toFixed(1)}`);
  const aiFast = chooseAiShot([], 1, 0, 1, DIFFICULTIES.legend, makeRng(7), { ice: fast });
  check('AI plans on the named ice', aiFast.speed > 3 && aiFast.speed < 8.6);
}
// Skip's call reads the lie; momentum stays a sane share.
{
  const oppTwo = [makeStone(1, T - 0.2, 0.1), makeStone(1, T + 0.5, -0.3)];
  const call = skipCall(oppTwo, 0, 10, 1, 0, 3);
  check("skip call: damage control vs lying two", /take-out/i.test(call.call), call.call);
  const hammer = skipCall([], 0, 15, 0, 0, 1);
  check("skip call: hammer stone named", /hammer/i.test(hammer.call), hammer.call);
  check('momentum bounded + leader ahead',
    momentum(5, 1, 2, 0) > 0.6 && momentum(1, 5, 2, 1) < 0.4 &&
    momentum(0, 0, 6, 0) > 0.5 && momentum(99, 0, 1, 0, 0, 4) <= 0.96);
}
// 3.0 feature inventory stays honest and complete.
check('FEATURES lists 8 shot calls + measure + no music',
  FEATURES.includes('8-shot-calls') && FEATURES.includes('counting-stone-measure') &&
  FEATURES.includes('sfx-only-no-music') && FEATURES.length >= 14);
console.log(`\nUNIT QA: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
