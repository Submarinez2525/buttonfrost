// Local profile: settings, tournament progress, challenge stars, stats,
// and a resumable match. Everything lives in localStorage; no accounts.
const KEY = 'buttonfrost-save-v1';
const DEFAULTS = {
  settings: {
    sound: true, preview: true, slowmo: true, reducedMotion: false,
    highContrast: false, bigText: false, patterns: true,
  },
  tournament: { beaten: 0, trophies: 0 },
  challenges: {},           // id -> stars 0..3
  stats: { matches: 0, wins: 0, ends: 0, steals: 0, bigEnds: 0, buttonDraws: 0, takeouts: 0 },
  match: null,              // resumable match snapshot
  seenTutorial: false,
};
let cache = null;
export function loadSave() {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = raw ? { ...structuredClone(DEFAULTS), ...JSON.parse(raw) } : structuredClone(DEFAULTS);
    cache.settings = { ...DEFAULTS.settings, ...(cache.settings || {}) };
    cache.stats = { ...DEFAULTS.stats, ...(cache.stats || {}) };
    cache.tournament = { ...DEFAULTS.tournament, ...(cache.tournament || {}) };
  } catch { cache = structuredClone(DEFAULTS); }
  return cache;
}
export function writeSave() {
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* private mode */ }
}
export function resetSave() {
  cache = structuredClone(DEFAULTS);
  writeSave();
}
