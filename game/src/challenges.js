// Twelve shot challenges: preset positions, one stone, star targets.
// Positions are [team, x, y] in sheet metres; team 0 is the player.
import { SHEET } from './config.js';
const T = SHEET.teeX;
export const CHALLENGES = [
  { id: 'first-draw', name: 'First Draw', icon: '🎯',
    text: 'Draw your stone into the house. Closer to the button, more stars.',
    stones: [], goal: 'closest', par: [1.6, 0.9, 0.4] },
  { id: 'button', name: 'Paint the Button', icon: '🔴',
    text: 'Stop your stone covering the button itself.',
    stones: [[1, T - 1.1, 0.9]], goal: 'closest', par: [0.8, 0.45, 0.22] },
  { id: 'guard-up', name: 'Post a Guard', icon: '🛡️',
    text: 'You lie shot. Hide it behind a centre guard in the free guard zone.',
    stones: [[0, T + 0.25, 0.1], [1, T - 0.9, -0.7]], goal: 'guard', par: [1, 1, 1] },
  { id: 'takeout', name: 'The Take-Out', icon: '💥',
    text: 'Remove the teal shot stone from the house. Roll out is fine.',
    stones: [[1, T - 0.35, 0.15], [0, T + 0.9, -0.8]], goal: 'remove', par: [1, 1, 1] },
  { id: 'hit-stay', name: 'Hit and Stay', icon: '⚓',
    text: 'Take out the teal stone AND stay in the house yourself.',
    stones: [[1, T - 0.2, -0.1], [1, T + 1.0, 0.7]], goal: 'hitstay', par: [1, 1, 1] },
  { id: 'freeze', name: 'The Freeze', icon: '🥶',
    text: 'Freeze onto the teal shot stone: stop touching it, in front.',
    stones: [[1, T + 0.15, 0.05], [0, T - 1.2, 0.8]], goal: 'freeze', par: [0.85, 0.68, 0.6] },
  { id: 'come-around', name: 'Come Around', icon: '🌀',
    text: 'Curl around the centre guard and bite the button.',
    stones: [[1, T - 2.6, 0], [1, T + 0.55, -0.55]], goal: 'closest', par: [1.3, 0.8, 0.45] },
  { id: 'double', name: 'Double Trouble', icon: '✌️',
    text: 'One stone, two teal stones gone. Angle is everything.',
    stones: [[1, T - 0.55, 0.32], [1, T + 0.35, -0.28], [0, T + 1.15, 0.75]],
    goal: 'remove2', par: [1, 1, 1] },
  { id: 'raise', name: 'The Raise', icon: '⬆️',
    text: 'Tap your own guard back into the house to take shot rock.',
    stones: [[0, T - 2.35, 0.05], [1, T + 0.45, 0.4]], goal: 'raise', par: [1, 1, 1] },
  { id: 'peel', name: 'Peel the Guard', icon: '🍌',
    text: 'Peel the centre guard clean out — and roll out with it.',
    stones: [[1, T - 2.6, 0], [1, T + 0.3, 0.25], [0, T - 0.8, -0.85]],
    goal: 'peel', par: [1, 1, 1] },
  { id: 'steal-setup', name: 'Steal Setup', icon: '🦊',
    text: 'Last stone, no hammer. Draw shot rock behind cover to steal.',
    stones: [[1, T - 2.5, -0.15], [1, T + 0.5, 0.35], [0, T - 0.75, 0.75], [1, T - 1.15, -0.8]],
    goal: 'closest', par: [1.1, 0.7, 0.4] },
  { id: 'championship', name: 'Championship Stone', icon: '🏆',
    text: 'Everything on one stone: finish closest to the button.',
    stones: [[1, T - 0.3, 0.3], [0, T + 0.7, -0.5], [1, T - 2.55, 0.1],
             [0, T - 1.05, 0.9], [1, T + 1.05, 0.65]],
    goal: 'closest', par: [0.9, 0.55, 0.3] },
];

// Judge a finished challenge shot. Returns stars 0..3 and a verdict line.
export function judgeChallenge(ch, before, after, delivered, distToTee, inHouse, inFGZ) {
  const oppBefore = before.filter(s => s.team === 1 && s.inPlay).length;
  const oppAfter = after.filter(s => s.team === 1 && s.inPlay).length;
  const removed = oppBefore - oppAfter;
  switch (ch.goal) {
    case 'closest': {
      if (!delivered.inPlay) return { stars: 0, text: 'The stone never made it home.' };
      const d = distToTee(delivered);
      const oppBest = Math.min(...after.filter(s => s.team === 1 && s.inPlay).map(distToTee), 99);
      if (d > oppBest) return { stars: 0, text: 'Teal still lies shot.' };
      const stars = d <= ch.par[2] ? 3 : d <= ch.par[1] ? 2 : d <= ch.par[0] ? 1 : 0;
      return { stars, text: stars ? `Shot rock, ${d.toFixed(2)} m from the button!` : 'In the house, but not close enough.' };
    }
    case 'guard': {
      const ok = delivered.inPlay && inFGZ(delivered) && Math.abs(delivered.y) < 0.6;
      return { stars: ok ? (Math.abs(delivered.y) < 0.25 ? 3 : 2) : 0,
        text: ok ? 'Guard posted. Your shot rock is hidden.' : 'That is not a centre guard.' };
    }
    case 'remove':
      return { stars: removed >= 1 ? (delivered.inPlay && inHouse(delivered) ? 3 : 2) : 0,
        text: removed >= 1 ? 'Removed! The house breathes again.' : 'The teal stone survives.' };
    case 'hitstay': {
      const ok = removed >= 1 && delivered.inPlay && inHouse(delivered);
      return { stars: ok ? 3 : removed >= 1 ? 1 : 0,
        text: ok ? 'Hit and stay — skip\'s orders, perfectly played.' : 'You needed to stay in the house.' };
    }
    case 'freeze': {
      if (!delivered.inPlay) return { stars: 0, text: 'No freeze there.' };
      const target = after.find(s => s.team === 1 && s.inPlay);
      if (!target) return { stars: 0, text: 'You knocked it away instead.' };
      const gap = Math.hypot(delivered.x - target.x, delivered.y - target.y);
      const stars = gap <= ch.par[2] ? 3 : gap <= ch.par[1] ? 2 : gap <= ch.par[0] ? 1 : 0;
      return { stars, text: stars ? 'Frozen on. They cannot move it now.' : 'Too far off the stone.' };
    }
    case 'remove2':
      return { stars: removed >= 2 ? 3 : removed === 1 ? 1 : 0,
        text: removed >= 2 ? 'DOUBLE! Both teal stones gone!' : 'Only one went. Angle, angle.' };
    case 'raise': {
      const mine = after.filter(s => s.team === 0 && s.inPlay && inHouse(s));
      const oppBest = Math.min(...after.filter(s => s.team === 1 && s.inPlay).map(distToTee), 99);
      const myBest = Math.min(...mine.map(distToTee), 99);
      return { stars: myBest < oppBest ? 3 : mine.length ? 1 : 0,
        text: myBest < oppBest ? 'Raised to shot rock!' : 'The raise fell short.' };
    }
    case 'peel': {
      const guardGone = removed >= 1;
      const rolledOut = !delivered.inPlay;
      return { stars: guardGone && rolledOut ? 3 : guardGone ? 2 : 0,
        text: guardGone ? 'Peeled clean!' : 'The guard still stands.' };
    }
    default: return { stars: 0, text: '' };
  }
}
