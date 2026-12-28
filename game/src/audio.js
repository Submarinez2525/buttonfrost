// Synthesized sound effects only — no music, no audio files.
// Granite clacks, ice rumble, brush scrub, crowd murmur: all WebAudio.
let ctx = null, master = null, enabled = true;
let rumble = null, brush = null, crowd = null;

export function setSoundEnabled(on) {
  enabled = on;
  if (master) master.gain.value = on ? 0.9 : 0;
}
export function soundEnabled() { return enabled; }

function ensureCtx() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = enabled ? 0.9 : 0;
  master.connect(ctx.destination);
  return ctx;
}
function noiseBuffer(seconds = 2) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28; // pinkish
    d[i] = last * 2.2;
  }
  return buf;
}
let sharedNoise = null;
function noise() { if (!sharedNoise) sharedNoise = noiseBuffer(); return sharedNoise; }

function burst({ freq = 800, q = 1, dur = 0.15, gain = 0.4, type = 'bandpass', slideTo = null }) {
  if (!ensureCtx() || !enabled) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = noise();
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t, Math.random()); src.stop(t + dur + 0.05);
}
function tone({ freq = 440, dur = 0.2, gain = 0.2, type = 'sine', slideTo = null, delay = 0 }) {
  if (!ensureCtx() || !enabled) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  click() { tone({ freq: 660, dur: 0.07, gain: 0.12, type: 'triangle' }); },
  deliver() { burst({ freq: 300, dur: 0.35, gain: 0.25, type: 'lowpass', slideTo: 140 }); },
  // Granite on granite: a hard clack whose pitch and body follow impact.
  clack(impact) {
    const k = Math.min(1, impact / 2.6);
    burst({ freq: 2400 - k * 900, q: 6, dur: 0.09 + k * 0.08, gain: 0.25 + k * 0.55 });
    tone({ freq: 190 - k * 60, dur: 0.16, gain: 0.1 + k * 0.3, type: 'sine' });
    // Sub-bass granite thud + mid scrape: 40 lb of rock, not a ping.
    tone({ freq: 72 - k * 18, dur: 0.34, gain: 0.12 + k * 0.42, type: 'sine', slideTo: 46 });
    burst({ freq: 1500, q: 1.2, dur: 0.22, gain: 0.08 + k * 0.2, slideTo: 620 });
    if (k > 0.55) burst({ freq: 900, q: 2, dur: 0.3, gain: 0.3, slideTo: 300 });
  },
  hog() { tone({ freq: 220, dur: 0.35, gain: 0.18, type: 'sawtooth', slideTo: 150 }); },
  score(points) {
    for (let i = 0; i < Math.min(4, points); i++) {
      tone({ freq: 523 * Math.pow(1.335, i), dur: 0.32, gain: 0.16, type: 'triangle', delay: i * 0.11 });
    }
  },
  steal() { [392, 523, 659, 784].forEach((f, i) =>
    tone({ freq: f, dur: 0.3, gain: 0.16, type: 'triangle', delay: i * 0.1 })); },
  win() { [523, 659, 784, 1047].forEach((f, i) =>
    tone({ freq: f, dur: 0.45, gain: 0.18, type: 'triangle', delay: i * 0.14 })); },
  lose() { [392, 330, 262].forEach((f, i) =>
    tone({ freq: f, dur: 0.4, gain: 0.14, type: 'triangle', delay: i * 0.16 })); },
  cheer(big = false) {
    burst({ freq: 1100, q: 0.6, dur: big ? 1.6 : 0.9, gain: big ? 0.34 : 0.2, slideTo: 1500 });
    burst({ freq: 700, q: 0.8, dur: big ? 1.3 : 0.7, gain: 0.18, slideTo: 950 });
  },
  whistle() { tone({ freq: 2100, dur: 0.28, gain: 0.08, type: 'square', slideTo: 2300 }); },
};

// Continuous loops driven by game state each frame.
function loopVoice(freq, type, q) {
  const src = ctx.createBufferSource(); src.buffer = noise(); src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(f); f.connect(g); g.connect(master); src.start();
  return { src, f, g };
}
export function updateLoops({ stoneSpeed = 0, sweeping = 0, crowdLevel = 0.05 }) {
  if (!ensureCtx()) return;
  if (!rumble) {
    rumble = loopVoice(220, 'lowpass', 0.7);
    brush = loopVoice(2600, 'bandpass', 1.4);
    crowd = loopVoice(520, 'bandpass', 0.45);
  }
  const t = ctx.currentTime;
  const rumbleGain = enabled ? Math.min(0.34, stoneSpeed * 0.11) : 0;
  rumble.g.gain.setTargetAtTime(rumbleGain, t, 0.08);
  rumble.f.frequency.setTargetAtTime(160 + stoneSpeed * 90, t, 0.1);
  brush.g.gain.setTargetAtTime(enabled ? sweeping * 0.30 : 0, t, 0.05);
  brush.f.frequency.setTargetAtTime(2200 + sweeping * 1400, t, 0.06);
  crowd.g.gain.setTargetAtTime(enabled ? crowdLevel : 0, t, 0.4);
}
export function unlockAudio() { ensureCtx(); }
