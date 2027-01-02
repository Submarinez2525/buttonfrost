// BUTTONFROST 3.0 — complete curling: 8 stones/end, hammer, blank/steal,
// five-rock free guard zone, hog line, sweeping bends the line, AI skip
// simulating candidate shots, Skip's Call, 4 ice sheets, 8 shot calls,
// 8-club tournament, 12 challenges, hotseat 2P, tutorial, save/continue.
export const FEATURES = ['hammer+blank+steal+extra-end', 'free-guard-zone',
  'hog-line', 'sweep-bends-line', 'ai-skip-simulates-shots', 'skips-call',
  '4-ice-conditions', '8-shot-calls', '8-club-tournament', '12-challenges',
  'hotseat-2p', 'counting-stone-measure', 'replay-ghost', 'sfx-only-no-music'];
// Sheet geometry and tuning constants (metres, seconds).
// The sheet uses real curling proportions, slightly shortened so a draw
// takes about twelve seconds of delicious dread instead of twenty-five.
export const SHEET = {
  length: 45.7,          // back board to back board
  width: 5.4,            // side board to side board (a touch generous)
  hackX: 3.2,            // delivery hack
  releaseX: 6.4,         // where the stone leaves the hand
  hogNearX: 10.6,        // near hog line
  hogFarX: 35.1,         // far hog line: a stone must fully cross it
  teeX: 41.5,            // centre of the house (the button)
  backX: 43.4,           // back line behind the house
  houseR: 1.83,          // 12-foot ring radius
  ring8: 1.22, ring4: 0.61, buttonR: 0.15,
  centreY: 0,
};
export const STONE_R = 0.29;         // exaggerated a little so clusters read
export const STONES_PER_END = 8;     // per team, classic game
export const FREE_GUARD_UNTIL = 5;   // five-rock rule: guards safe for 5 stones

// Physics tuning. Friction is a constant deceleration; curl is a lateral
// acceleration that grows as the stone slows, which is why real stones
// bend late. Sweeping lowers friction and straightens the curl.
export const PHYS = {
  friction: 0.34,        // m/s^2 on clean ice
  sweepFrictionCut: 0.26, // up to 42% less friction at full sweep heat
  sweepCurlCut: 0.45,     // up to 55% less curl while sweeping hard
  curlK: 0.038,           // lateral accel scale at full rotation
  restitution: 0.94,      // granite on granite is lively
  spinTransfer: 0.18,     // a hit stone picks up some rotation
  stopSpeed: 0.012,
  maxSpeed: 8.6,
};

// Weight presets: release speed in m/s. Draw weight stops near the tee.
export const WEIGHTS = [
  { id: 'guard', label: 'Guard weight', speed: 4.55 },
  { id: 'draw', label: 'Draw weight', speed: 4.89 },
  { id: 'raise', label: 'Raise / tap weight', speed: 5.50 },
  { id: 'hit', label: 'Take-out weight', speed: 6.60 },
  { id: 'peel', label: 'Peel weight', speed: 8.00 },
];
export function weightLabel(speed) {
  let best = WEIGHTS[0], bd = 1e9;
  for (const w of WEIGHTS) { const d = Math.abs(w.speed - speed); if (d < bd) { bd = d; best = w; } }
  if (speed < 3.9) return 'Feather weight — may hog!';
  if (speed > 8.3) return 'Rocket weight!';
  return best.label;
}

// Ice conditions: each match is played on a named sheet. Friction and
// curl scale together, so a fast sheet runs long and bends late while
// heavy frost grabs early — the skip must re-read weight every match.
export const ICE_CONDITIONS = [
  { id:'championship', label:'Championship ice', icon:'🏆', friction:1.0, curl:1.0,
    note:'True and honest. Draw weight is draw weight.' },
  { id:'fast', label:'Fast & swingy', icon:'🌪️', friction:0.92, curl:1.18,
    note:'Runs long, bends late. Feather your weight, trust the curl.' },
  { id:'frost', label:'Heavy frost', icon:'❄️', friction:1.10, curl:0.86,
    note:'Grabby and straight. Hit it firmer, sweep early.' },
  { id:'clubnight', label:'Club night', icon:'🍺', friction:0.96, curl:1.1,
    note:'A friendly sheet with a cheeky swing.' },
];
export const TEAMS = [
  { id: 'home', name: 'AMBER', stone: '#ffb703', dark: '#8a4b00', light: '#ffd35c', pattern: 'solid' },
  { id: 'away', name: 'TEAL', stone: '#00a99d', dark: '#064e4a', light: '#2fe0cf', pattern: 'stripe' },
];

export const DIFFICULTIES = {
  rookie: { label: 'Rookie', aimErr: 0.030, weightErr: 0.30, plan: 0.35, sweep: 0.35 },
  club:   { label: 'Club',   aimErr: 0.016, weightErr: 0.16, plan: 0.7, sweep: 0.65 },
  skip:   { label: 'Skip',   aimErr: 0.007, weightErr: 0.075, plan: 1.0, sweep: 0.9 },
  legend: { label: 'Legend', aimErr: 0.003, weightErr: 0.034, plan: 1.0, sweep: 1.0 },
};

// The Alpine Club ladder: eight original rival clubs for the tournament.
export const CLUBS = [
  { name: 'Puddleduck CC', badge: '🦆', diff: 'rookie', ends: 4, style: 'defensive', motto: 'We brought snacks.' },
  { name: 'Frostbite Falls', badge: '🥶', diff: 'rookie', ends: 4, motto: 'Cold hands, warm hearts.' },
  { name: 'The Broom Closet', badge: '🧹', diff: 'club', ends: 6, motto: 'Sweep first, ask later.' },
  { name: 'Granite Gnomes', badge: '🍄', diff: 'club', ends: 6, motto: 'Small stature, big take-outs.' },
  { name: 'Avalanche Alley', badge: '🏔️', diff: 'club', ends: 6, style: 'aggressive', motto: 'We only play downhill.' },
  { name: 'The Button Barons', badge: '👑', diff: 'skip', ends: 8, style: 'aggressive', motto: 'The button is ours by birthright.' },
  { name: 'Silent Sweepers', badge: '🤫', diff: 'skip', ends: 8, style: 'defensive', motto: 'You will hear nothing. Then lose.' },
  { name: 'Mount Buttonfrost', badge: '🏆', diff: 'legend', ends: 8, motto: 'Champions of the high ice.' },
];

export const COMMENTARY = {
  drawGood: ['Paints the button! What a draw.', 'Dead weight, dead centre. Lovely.', 'That one curled in like it had a map.'],
  guardGood: ['A guard posted right on the doorstep.', 'That stone is standing watch.', 'Centre guard — the house just got a bouncer.'],
  takeout: ['CRACK! Sent to the cheap seats!', 'A thunderous take-out!', 'Granite on granite — and only one survives.'],
  hog: ['Oh no — it never crossed the hog line.', 'Hogged! Too gentle by a whisker.'],
  through: ['Straight through the house and gone.', 'Too much weight — that one is touring the boards.'],
  blank: ['A blank end. The hammer stays put.', 'Nobody scores. The chess match continues.'],
  steal: ['A STEAL! Points without the hammer!', 'They stole the end right under the hammer.'],
  bigEnd: ['A crooked number! The crowd is on its feet!', 'That end just broke the game open.'],
  sweep: ['The sweepers are burning the ice!', 'Sweep! Sweep! It is bending back!'],
  freeze: ['Frozen right onto it. Textbook.', 'A freeze so tight you could not slide a scorecard between them.'],
  lying: ['Count them: lying two and loving it.', 'Two reds — sorry, two ambers — on the board!'],
  nearMiss: ['Ooh! A whisker from glory.', 'The crowd gasps — so close!'],
};
