/*
 * Playwright end-to-end tests. Loads the unpacked extension into a real
 * Chromium instance and verifies feed sanitisation on two fixtures:
 *   1. synthetic-feed.html — deterministic, one post per filter category.
 *   2. real-feed.html      — a real captured (hashed-DOM) LinkedIn feed body.
 *
 * Because content scripts only match https://www.linkedin.com/*, we don't rely
 * on auto-injection for file:// fixtures. Instead we inject the extension's own
 * source files (rules.js + sanitizer.js + content.js) into the page, then drive
 * the exposed window.__FeedSanitizer test API. This exercises the SAME code that
 * ships, in a real browser (so innerText / line-breaks behave correctly).
 */
import { test, expect, chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import fs from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const EXT = root;

function srcFiles() {
  return ['src/rules.js', 'src/sanitizer.js', 'src/content.js'].map((p) =>
    fs.readFileSync(resolve(root, p), 'utf8')
  );
}

async function launch() {
  const context = await chromium.launchPersistentContext('', {
    headless: true,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  return context;
}

// Load a fixture page, inject the extension code, apply settings, run once.
async function setupPage(context, fixture, settings) {
  const page = await context.newPage();
  const url = 'file://' + resolve(root, 'test/fixtures', fixture);
  await page.goto(url);
  // Inject the shipping stylesheet so hide/collapse render exactly as in prod,
  // and screenshots reflect what a user actually sees.
  await page.addStyleTag({ content: fs.readFileSync(resolve(root, 'src/content.css'), 'utf8') });
  // A chrome.storage shim is unnecessary — content.js falls back to defaults
  // when chrome.storage is absent. Inject our three scripts in order.
  for (const code of srcFiles()) {
    await page.addScriptTag({ content: code });
  }
  await page.evaluate((s) => {
    window.__FeedSanitizer.setSettings(s);
    window.__FeedSanitizer.reprocessAll();
  }, settings);
  return page;
}

const DEFAULTS_OVERRIDE = {
  enabled: true,
  hidePromoted: true,
  hideSocialActivity: false,
  hideSuggested: true,
  hidePolls: true,
  hideAiSlop: true,
  aiSlopThreshold: 4,
  mode: 'hide',
  showBadges: true,
  muteKeywords: ['hustle', 'grind', 'synergy', '10x'],
  whitelistKeywords: ['system design'],
  muteAuthors: [],
};

test('synthetic feed: each category is handled correctly', async () => {
  const context = await launch();
  try {
    const page = await setupPage(context, 'synthetic-feed.html', DEFAULTS_OVERRIDE);

    const decisionFor = async (id) =>
      page.evaluate((sel) => {
        const el = document.querySelector(sel);
        return {
          action: el.getAttribute('data-fs-action'),
          reason: el.getAttribute('data-fs-reason'),
          hidden: el.classList.contains('fs-hidden'),
        };
      }, '#' + id);

    expect((await decisionFor('post-clean')).hidden).toBe(false);
    expect((await decisionFor('post-promoted')).hidden).toBe(true);
    expect((await decisionFor('post-keyword')).hidden).toBe(true);
    expect((await decisionFor('post-broetry')).hidden).toBe(true);
    expect((await decisionFor('post-poll')).hidden).toBe(true);
    // whitelisted keeps even though it contains "hustle"
    expect((await decisionFor('post-whitelist')).hidden).toBe(false);
    // false-positive guards: body words must not trip format filters
    expect((await decisionFor('post-got-promoted')).hidden).toBe(false);
    expect((await decisionFor('post-said-suggested')).hidden).toBe(false);
    expect((await decisionFor('post-poll-prose')).hidden).toBe(false);

    const stats = await page.evaluate(() => window.__FeedSanitizer.getStats());
    expect(stats.hidden).toBe(4);
    // hideSocialActivity is OFF by default, so the "likes this" post is kept here.
    expect(stats.kept).toBe(6);

    await page.screenshot({ path: 'test/screenshots/synthetic-feed.png', fullPage: true });
  } finally {
    await context.close();
  }
});

test('synthetic feed: collapse mode shows a "Show anyway" bar', async () => {
  const context = await launch();
  try {
    const page = await setupPage(
      context,
      'synthetic-feed.html',
      Object.assign({}, DEFAULTS_OVERRIDE, { mode: 'collapse' })
    );
    const bars = await page.locator('.fs-collapsed-bar').count();
    expect(bars).toBe(4); // promoted, keyword, broetry, poll
    const showBtns = await page.locator('.fs-show-btn').count();
    expect(showBtns).toBe(4);
    await page.screenshot({ path: 'test/screenshots/collapse-mode.png', fullPage: true });
  } finally {
    await context.close();
  }
});

test('synthetic feed: showBadges renders a visible "why filtered" badge in collapse mode', async () => {
  const context = await launch();
  try {
    const page = await setupPage(
      context,
      'synthetic-feed.html',
      Object.assign({}, DEFAULTS_OVERRIDE, { mode: 'collapse', showBadges: true })
    );
    // Badges live inside the (visible) collapse bar, one per filtered post.
    const badges = page.locator('.fs-collapsed-bar .fs-badge');
    expect(await badges.count()).toBe(4);
    await expect(badges.first()).toBeVisible();
    const opacity = await badges
      .first()
      .evaluate((b) => parseFloat(getComputedStyle(b).opacity));
    expect(opacity).toBeGreaterThan(0.5);
  } finally {
    await context.close();
  }
});

test('synthetic feed: "Show anyway" survives a later reprocess', async () => {
  const context = await launch();
  try {
    const page = await setupPage(
      context,
      'synthetic-feed.html',
      Object.assign({}, DEFAULTS_OVERRIDE, { mode: 'collapse' })
    );
    // Reveal the keyword post, then trigger a reprocess (as a mute click would).
    const stillRevealed = await page.evaluate(() => {
      const card = document.querySelector('#post-keyword');
      card.querySelector('.fs-show-btn').click();
      window.__FeedSanitizer.reprocessAll();
      return !card.classList.contains('fs-collapsed');
    });
    expect(stillRevealed).toBe(true);
  } finally {
    await context.close();
  }
});

test('synthetic feed: a "{author} likes this" self-reaction is caught when social-activity is on', async () => {
  const context = await launch();
  try {
    const page = await setupPage(
      context,
      'synthetic-feed.html',
      Object.assign({}, DEFAULTS_OVERRIDE, { hideSocialActivity: true, mode: 'collapse' })
    );
    const d = await page.evaluate(() => {
      const el = document.querySelector('#post-react-self');
      const log = window.__FeedSanitizer.getReviewLog();
      return {
        collapsed: el.classList.contains('fs-collapsed'),
        socialEntries: log.filter((e) => e.category === 'social-activity').length,
      };
    });
    expect(d.collapsed).toBe(true);
    expect(d.socialEntries).toBeGreaterThanOrEqual(1);
  } finally {
    await context.close();
  }
});

test('synthetic feed: disabling the extension keeps everything', async () => {
  const context = await launch();
  try {
    const page = await setupPage(
      context,
      'synthetic-feed.html',
      Object.assign({}, DEFAULTS_OVERRIDE, { enabled: false })
    );
    const stats = await page.evaluate(() => window.__FeedSanitizer.getStats());
    expect(stats.hidden).toBe(0);
  } finally {
    await context.close();
  }
});

test('real captured feed: finds posts and filters at least the obvious noise', async () => {
  const context = await launch();
  try {
    const page = await setupPage(context, 'real-feed.html', DEFAULTS_OVERRIDE);

    const found = await page.evaluate(() => window.__FeedSanitizer.findPostCards().length);
    expect(found).toBeGreaterThanOrEqual(8);

    const stats = await page.evaluate(() => window.__FeedSanitizer.getStats());
    // At minimum the keyword-matching post(s) must be filtered; the real feed
    // contained a "dividend"/finance broetry post hitting our rules.
    expect(stats.hidden).toBeGreaterThanOrEqual(1);
    expect(stats.kept).toBeGreaterThanOrEqual(1);

    await page.screenshot({ path: 'test/screenshots/real-feed.png', fullPage: false });
    // eslint-disable-next-line no-console
    console.log('REAL FEED stats:', JSON.stringify(stats));
  } finally {
    await context.close();
  }
});

test('work stream #1: social-activity filtering catches connection-injected posts', async () => {
  const context = await launch();
  try {
    const page = await setupPage(
      context,
      'real-feed.html',
      Object.assign({}, DEFAULTS_OVERRIDE, { hideSocialActivity: true })
    );
    const stats = await page.evaluate(() => window.__FeedSanitizer.getStats());
    // The real capture is ~100% algorithmic injection, so enabling this should
    // hide the bulk of the feed and attribute it to 'social-activity'.
    expect(stats.byCategory['social-activity']).toBeGreaterThanOrEqual(5);
  } finally {
    await context.close();
  }
});

test('work stream #2: mute button is rendered AND visible at rest (not hover-gated)', async () => {
  const context = await launch();
  try {
    // Inject content.css too, so we test the real shipped visibility.
    const page = await context.newPage();
    await page.goto('file://' + resolve(root, 'test/fixtures/synthetic-feed.html'));
    await page.addStyleTag({ content: fs.readFileSync(resolve(root, 'src/content.css'), 'utf8') });
    for (const code of srcFiles()) await page.addScriptTag({ content: code });
    await page.evaluate((s) => {
      window.__FeedSanitizer.setSettings(s);
      window.__FeedSanitizer.reprocessAll();
    }, DEFAULTS_OVERRIDE);

    const btns = page.locator('.fs-mute-btn');
    expect(await btns.count()).toBeGreaterThanOrEqual(1);
    // The first button must be visible without any hover interaction.
    const opacity = await btns.first().evaluate((b) => parseFloat(getComputedStyle(b).opacity));
    expect(opacity).toBeGreaterThan(0.3);
    await expect(btns.first()).toBeVisible();
    await page.close();
  } finally {
    await context.close();
  }
});

test('work stream #2: muting a poster hides their posts and persists', async () => {
  const context = await launch();
  try {
    const page = await setupPage(context, 'real-feed.html', DEFAULTS_OVERRIDE);
    const result = await page.evaluate(() => {
      const before = window.__FeedSanitizer.getStats().hidden;
      window.__FeedSanitizer.mutePoster('Mayank Pal');
      const s = window.__FeedSanitizer.getSettings();
      const after = window.__FeedSanitizer.getStats();
      return { before, muted: s.muteAuthors, authorCat: after.byCategory['author'] || 0 };
    });
    expect(result.muted).toContain('Mayank Pal');
    expect(result.authorCat).toBeGreaterThanOrEqual(1);
  } finally {
    await context.close();
  }
});

test('work stream #3: review log records what was hidden and why', async () => {
  const context = await launch();
  try {
    const page = await setupPage(context, 'real-feed.html', DEFAULTS_OVERRIDE);
    const log = await page.evaluate(() => window.__FeedSanitizer.getReviewLog());
    expect(log.length).toBeGreaterThanOrEqual(1);
    for (const entry of log) {
      expect(entry).toHaveProperty('author');
      expect(entry).toHaveProperty('category');
      expect(entry).toHaveProperty('reason');
      expect(typeof entry.reason).toBe('string');
    }
  } finally {
    await context.close();
  }
});
