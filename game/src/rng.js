// Seeded random so screenshot staging and tests are reproducible.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function rng() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
export function rngRange(rng, lo, hi) { return lo + rng() * (hi - lo); }
export function pick(rng, arr) { return arr[Math.floor(rng() * arr.length) % arr.length]; }
// Gaussian-ish error for AI hands: sum of three uniforms, centred on 0.
export function rngError(rng, sigma) {
  return ((rng() + rng() + rng()) / 1.5 - 1) * sigma;
}
