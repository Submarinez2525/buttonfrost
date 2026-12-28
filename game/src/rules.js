// Curling rules: end scoring, hammer, the five-rock free guard zone,
// shot order, and plain-English explanations for the tutorial.
import { SHEET, STONES_PER_END, FREE_GUARD_UNTIL } from './config.js';
import { distToTee, inHouse, inFreeGuardZone } from './physics.js';

// Score an end: only the team with the stone closest to the button
// scores, one point per stone closer than the opponent's best.
export function scoreEnd(stones) {
  const inPlay = stones.filter(s => s.inPlay && inHouse(s));
  if (!inPlay.length) return { team: -1, points: 0, counting: [] };
  const sorted = [...inPlay].sort((a, b) => distToTee(a) - distToTee(b));
  const winner = sorted[0].team;
  const counting = [];
  for (const s of sorted) {
    if (s.team !== winner) break;
    counting.push(s);
  }
  return { team: winner, points: counting.length, counting };
}

// Who throws stone number n (0-based) of the end: teams alternate, the
// hammer team throws last, so the non-hammer team leads off.
export function throwerFor(stoneIndex, hammerTeam) {
  const lead = 1 - hammerTeam;
  return stoneIndex % 2 === 0 ? lead : hammerTeam;
}
export function stonesLeft(stoneIndex, hammerTeam, team) {
  let left = 0;
  for (let i = stoneIndex; i < STONES_PER_END * 2; i++) {
    if (throwerFor(i, hammerTeam) === team) left++;
  }
  return left;
}

// Five-rock rule check. Before the sixth stone of the end, an opponent
// stone in the free guard zone may not be removed from play. If a shot
// breaks it, the delivered stone is removed and displaced stones are
// restored to where they were (the real rule, and it feels fair).
export function freeGuardViolation(before, after, delivered, stoneIndex) {
  if (stoneIndex >= FREE_GUARD_UNTIL) return null;
  const opp = 1 - delivered.team;
  for (let i = 0; i < before.length; i++) {
    const was = before[i], now = after[i];
    if (!was || was.team !== opp) continue;
    if (inFreeGuardZone(was) && was.inPlay && !now.inPlay) return was;
  }
  return null;
}
export function restoreAfterViolation(stones, before, delivered) {
  for (let i = 0; i < before.length; i++) {
    if (!stones[i] || stones[i] === delivered) continue;
    stones[i].x = before[i].x; stones[i].y = before[i].y;
    stones[i].vx = 0; stones[i].vy = 0; stones[i].moving = false;
    stones[i].inPlay = before[i].inPlay;
  }
  delivered.inPlay = false; delivered.moving = false;
}

// Next hammer: the team that did NOT score gets it; a blank end keeps it.
export function nextHammer(hammerTeam, endResult) {
  if (endResult.team === -1) return hammerTeam;
  return 1 - endResult.team;
}

export function describePosition(stones, team) {
  const res = scoreEnd(stones);
  if (res.team === -1) return 'House is empty';
  const who = res.team === team ? 'You lie' : 'They lie';
  return `${who} ${res.points}`;
}

export const RULES_TEXT = [
  ['The end', 'Each end, both teams slide 8 stones, taking turns. The team with the hammer throws the very last stone — a real advantage.'],
  ['Scoring', 'Only one team scores per end: whoever has the stone closest to the button (the centre). They get one point for every stone closer than the opponent\'s best.'],
  ['The hammer', 'Score, and the hammer passes to your opponent. Blank an end (nobody scores) and you keep the hammer — sometimes on purpose!'],
  ['Curl', 'A rotating stone bends sideways, mostly late in its run. Aim wide of your target and let the curl bring it home.'],
  ['Sweeping', 'Sweeping warms the ice: the stone runs farther and straighter. Sweep to save a light draw or hold a line; lay off to let it curl and die.'],
  ['Free guards', 'For the first five stones of an end, guards in front of the house cannot be knocked out. Break it and your stone is removed, theirs restored.'],
  ['Hog line', 'Your stone must fully cross the far hog line (or touch another stone), or it is removed. Too much weight sends it through the house and out.'],
  ['Steals', 'Scoring without the hammer is a steal — the sweetest points in curling.'],
];
