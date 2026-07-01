/*
 * Records a demo video of Feed Sanitizer in action for sharing (e.g. LinkedIn).
 * Drives the SHIPPING src/ files in real Chromium against a curated demo feed,
 * with deliberate pauses + a caption overlay so it reads as a walkthrough.
 *
 * Run:  node test/record-demo.mjs   (Node 18+, after `npm install`)
 * Out:  test/screenshots/demo/feed-sanitizer-demo.webm  (+ .mp4 if ffmpeg present)
 */
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import fs from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const OUT = resolve(root, 'test/screenshots/demo');
fs.mkdirSync(OUT, { recursive: true });

const W = 1280;
const H = 800;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function srcFiles() {
  return ['src/rules.js', 'src/sanitizer.js', 'src/content.js'].map((p) =>
    fs.readFileSync(resolve(root, p), 'utf8')
  );
}

// A caption banner injected into the page, animated via JS below.
async function caption(page, text) {
  await page.evaluate((t) => {
    let el = document.getElementById('__demo_caption');
    if (!el) {
      el = document.createElement('div');
      el.id = '__demo_caption';
      el.style.cssText =
        'position:fixed;left:50%;transform:translateX(-50%);bottom:28px;z-index:99999;' +
        'background:rgba(20,28,38,.94);color:#fff;padding:12px 22px;border-radius:24px;' +
        'font:600 16px -apple-system,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3);' +
        'max-width:80%;text-align:center;opacity:0;transition:opacity .35s;';
      document.body.appendChild(el);
    }
    el.textContent = t;
    requestAnimationFrame(() => (el.style.opacity = '1'));
  }, text);
}
async function clearCaption(page) {
  await page.evaluate(() => {
    const el = document.getElementById('__demo_caption');
    if (el) el.style.opacity = '0';
  });
}

const SETTINGS = {
  enabled: true,
  hidePromoted: true,
  hideSocialActivity: true, // opt-in; ON for the demo to show reaction-injection filtering
  hideSuggested: true,
  hidePolls: true,
  hideAiSlop: true,
  aiSlopThreshold: 3,
  mode: 'collapse', // collapse (not hide) so filtering is VISIBLE on video
  showBadges: true,
  muteKeywords: ['hustle', 'grind', 'rise and grind', 'who else', 'agree?'],
  whitelistKeywords: ['system design', 'hiring', 'kubernetes'],
  muteAuthors: [],
};

const context = await chromium.launchPersistentContext('', {
  headless: true,
  viewport: { width: W, height: H },
  recordVideo: { dir: OUT, size: { width: W, height: H } },
  deviceScaleFactor: 2,
});
const page = await context.newPage();
const video = page.video();

await page.goto('file://' + resolve(root, 'test/fixtures/demo-feed.html'));
await page.addStyleTag({ content: fs.readFileSync(resolve(root, 'src/content.css'), 'utf8') });

// 1. Show the raw, noisy feed first.
await caption(page, '📉 A typical LinkedIn feed — ads, broetry, engagement bait');
await sleep(2600);

// 2. Inject the extension (as if it just loaded) but don't process yet.
for (const code of srcFiles()) await page.addScriptTag({ content: code });
await page.evaluate((s) => window.__FeedSanitizer.setSettings(s), SETTINGS);
await clearCaption(page);
await caption(page, '🧹 Feed Sanitizer — one click to clean it up');
await sleep(1800);

// 3. Run the sanitizer — posts collapse in place.
await page.evaluate(() => window.__FeedSanitizer.reprocessAll());
await sleep(2400);
await clearCaption(page);
await caption(page, 'Promoted, AI "broetry", hustle-bait & reaction-spam → collapsed');
await sleep(3000);

// 4. Scroll through to show the cleaned feed.
await page.mouse.wheel(0, 320);
await sleep(1500);
await page.mouse.wheel(0, 320);
await sleep(1800);
await page.mouse.wheel(0, -640);
await sleep(1200);

// 5. Transparency: nothing is deleted — "Show anyway" reveals a collapsed post.
await clearCaption(page);
await caption(page, 'Nothing is deleted — “Show anyway” brings any post back');
const showBtn = page.locator('.fs-show-btn').first();
if (await showBtn.count()) {
  await showBtn.scrollIntoViewIfNeeded();
  await sleep(700);
  await showBtn.click();
  await sleep(2200);
}

// 6. One-click mute on a kept post.
await clearCaption(page);
await caption(page, '🔇 Mute any poster in one click');
const muteBtn = page.locator('.fs-mute-btn').first();
if (await muteBtn.count()) {
  await muteBtn.scrollIntoViewIfNeeded();
  await sleep(800);
  await muteBtn.hover();
  await sleep(1600);
}

// 7. Closing frame.
await clearCaption(page);
await caption(page, '✅ 100% local · open source · no data ever leaves your browser');
await sleep(3000);

await context.close(); // finalizes the video

// Rename the auto-generated video to a friendly name.
const finalWebm = resolve(OUT, 'feed-sanitizer-demo.webm');
if (video) {
  const p = await video.path();
  fs.renameSync(p, finalWebm);
}
console.log('VIDEO:', finalWebm);
