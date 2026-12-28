// Capture the four dossier screenshots from staged states (?shot=...).
// 1280x800 JPEG, each under the 256 KiB cap. Run with serve.ts up.
import { chromium } from '/home/hatch/workspace/custom-skills/animation-kit/node_modules/playwright/index.mjs';
const BASE = process.env.GAME_URL || 'http://127.0.0.1:8091';
const SHOTS = [
  ['1-cover-sweep.jpg', 'cover'],
  ['2-aim-hammer.jpg', 'aim'],
  ['3-tournament.jpg', 'tournament'],
  ['4-end-score.jpg', 'score'],
];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
for (const [name, shot] of SHOTS) {
  await page.goto(`${BASE}/?shot=${shot}&seed=1`, { waitUntil: 'load' });
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `screenshots/${name}`, type: 'jpeg', quality: 82 });
  console.log('shot', name);
}
await browser.close();
