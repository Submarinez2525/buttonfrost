// BUTTONFROST playthrough + adversarial QA (headless Chromium).
// Drives the real game through its UI and test hooks: menu, tutorial,
// a full match end vs AI, challenges, save/continue, resize, input spam.
// Run: node serve.ts --port 8091 &  then  node tests/playthrough.mjs
import { chromium } from '/home/hatch/workspace/custom-skills/animation-kit/node_modules/playwright/index.mjs';

const BASE = process.env.GAME_URL || 'http://127.0.0.1:8091';
let pass = 0, fail = 0;
const results = [];
function check(name, ok, extra = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`);
  ok ? pass++ : fail++;
}
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [], netReqs = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
page.on('request', r => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) netReqs.push(r.url()); });

await page.goto(BASE + '/?seed=42', { waitUntil: 'load' });
await page.waitForTimeout(700);
check('menu shows title', await page.locator('h1.title').isVisible());
check('menu shows tournament', await page.locator('#m-tourney').isVisible());
check('menu quick play + daily', await page.locator('#m-quickplay').isVisible() && await page.locator('#m-daily').isVisible());
check('version hook', await page.evaluate(() => window.__game.version) === 'buttonfrost-2.0');

// Tutorial: play step 1 with a perfect draw via hooks + real deliver button.
await page.click('#m-how');
await page.waitForTimeout(300);
check('how-to rules visible', (await page.locator('.panel').innerText()).includes('Free guards'));
await page.click('#h-tut');
await page.waitForTimeout(400);
check('tutorial aim phase', await page.evaluate(() => __game.state.phase) === 'aim');
await page.evaluate(() => __game.setAim(Math.atan2(-0.85 * 0.95, 35.1), 4.89, 0.85));
await page.click('#deliver');
await page.waitForFunction(() => __game.state.tutorialStep >= 1 || __game.state.phase === 'aim', null, { timeout: 30000 });
check('tutorial step 1 draw succeeded', await page.evaluate(() => __game.state.tutorialStep) >= 1);

// Quick match: full end vs rookie AI, player throws perfect-ish draws.
await page.evaluate(() => __game.api.toMenu());
await page.waitForTimeout(300);
await page.click('#m-quick');
await page.waitForTimeout(300);
await page.click('#s-start');
await page.waitForTimeout(500);
check('match starts, AI or player aiming', ['aim'].includes(await page.evaluate(() => __game.state.phase)));
check('ice chip + skip call + momentum live',
  await page.locator('#icechip').isVisible() &&
  (await page.locator('#skipcall').innerText()).includes("Skip's call") &&
  await page.locator('#momentum').isVisible());
let guard = 0;
while (guard++ < 240) {
  const st = await page.evaluate(() => ({
    phase: __game.state.phase, team: __game.state.currentTeam,
    idx: __game.state.stoneIndex, end: __game.state.end,
  }));
  if (st.phase === 'endsummary' || st.end > 1) break;
  if (st.phase === 'aim' && st.team === 0) {
    await page.evaluate(() => {
      __game.setAim(Math.atan2(-0.85 * 0.95, 35.1) + (Math.random() - 0.5) * 0.01, 4.89, 0.85);
      __game.deliver(__game.state.aim.angle, __game.state.aim.speed, __game.state.aim.curl);
      __game.holdSweep(true);
    });
  }
  await page.waitForTimeout(900);
}
const endState = await page.evaluate(() => ({
  phase: __game.state.phase, scores: __game.state.scores, idx: __game.state.stoneIndex,
}));
check('full end completed (16 stones)', endState.idx >= 16 || endState.phase === 'endsummary',
  JSON.stringify(endState));
check('end scored or blank recorded', endState.scores[0].length >= 1 && endState.scores[1].length >= 1);
await page.waitForTimeout(1800);
check('end summary panel shows', await page.locator('#e-next').isVisible().catch(() => false));
await page.click('#e-next');
await page.waitForTimeout(600);
check('next end begins', await page.evaluate(() => __game.state.end) === 2);

// Save / continue round-trip.
await page.evaluate(() => __game.api.toMenu());
await page.waitForTimeout(400);
const hasContinue = await page.locator('#m-continue').isVisible().catch(() => false);
check('continue offered after save', hasContinue);
if (hasContinue) {
  await page.click('#m-continue');
  await page.waitForTimeout(500);
  check('continue restores end 2', await page.evaluate(() => __game.state.end) === 2);
}

// Challenge: take-out challenge with a firm hit.
await page.evaluate(() => __game.startChallenge('takeout'));
await page.waitForTimeout(400);
await page.evaluate(() => {
  const a = Math.atan2(0.15 - 0.5 * 0.95, 41.2 - 6.4);
  __game.setAim(a, 6.6, 0.5);
  __game.deliver(a, 6.6, 0.5);
});
await page.waitForTimeout(16000);
const chal = await page.evaluate(() => ({
  phase: __game.state.phase,
  stars: JSON.parse(localStorage.getItem('buttonfrost-save-v1') || '{}').challenges?.takeout || 0,
}));
check('challenge resolves', chal.phase === 'challengedone', JSON.stringify(chal));

// Adversarial: input spam, resize storm, corrupt save.
await page.evaluate(() => __game.api.toMenu());
await page.waitForTimeout(300);
await page.click('#m-quick'); await page.waitForTimeout(200);
await page.click('#s-start'); await page.waitForTimeout(400);
for (let i = 0; i < 30; i++) {
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('q');
  await page.mouse.move(200 + i * 20, 300 + i * 5);
}
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(600);
await page.screenshot({ path: 'tests/phone-portrait.png' });
await page.setViewportSize({ width: 844, height: 390 });
await page.waitForTimeout(600);
await page.screenshot({ path: 'tests/phone-landscape.png' });
await page.setViewportSize({ width: 1280, height: 800 });
check('survives input spam + resize', await page.evaluate(() => !!window.__game.state));
await page.evaluate(() => localStorage.setItem('buttonfrost-save-v1', '{corrupt!!'));
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(700);
check('corrupt save recovers to menu', await page.locator('h1.title').isVisible());

check('zero console/page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
check('zero external network requests', netReqs.length === 0, netReqs.slice(0, 3).join(' | '));
console.log(results.join('\n'));
console.log(`\nQA: ${pass} pass / ${fail} fail`);
await browser.close();
process.exit(fail ? 1 : 0);
