# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A local-only Chrome extension (Manifest V3) that filters the LinkedIn feed — mutes keywords/authors, hides promoted/suggested/poll posts, and collapses AI "broetry". No build step, no bundler, no network. Source files ship verbatim.

## Commands

```bash
node --test test/engine.test.mjs   # fast, browserless unit tests of the decision engine
node --test test/engine.test.mjs --test-name-pattern "broetry"  # single test by name

npm install && npx playwright install chromium   # one-time e2e setup
npm test            # unit + e2e
npm run test:unit   # just node --test
npm run test:e2e    # just Playwright
npx playwright test --config=playwright.config.mjs -g "real captured feed"  # single e2e test
```

Load in browser: `chrome://extensions` → Developer mode → **Load unpacked** → this folder. There is no compile/lint step; edit a `src/` file and reload the extension.

## Architecture

The core design rule: **the decision logic is a pure function, isolated from the DOM.** This is what makes the engine unit-testable without a browser and is the single most important thing to preserve.

- **`src/sanitizer.js`** — the pure engine. `evaluatePost(post, settings) → {action, reason, category, ...}` operates on a plain object `{author, text, isPromoted, isSuggested, hasPoll, socialHeader}` and contains *all* the real logic. No DOM access. Exposed as `window.FeedSanitizerEngine` in the browser and as a CommonJS module in Node (UMD-style shim at the bottom).
- **`src/content.js`** — the only DOM-aware file. Extracts a plain post object from LinkedIn's obfuscated DOM, calls the engine, applies the decision (hide/collapse/badge/mute button), and re-runs on scroll via `MutationObserver`. Holds `stats` and the `reviewLog`.
- **`src/rules.js`** — `DEFAULT_SETTINGS` + heuristic constants (`BROETRY_PHRASES`, `BULLET_EMOJI`). Dependency-free; same dual browser-global / CommonJS export shim.
- **`src/popup.*`** — toolbar panel: toggles, live stats, review log. **`src/options.*`** — full settings editor (keyword/whitelist/author lists, thresholds).

### Decision precedence (order matters — defined in `evaluatePost`)

1. Whitelist (always keep — beats *everything*, including author mute)
2. Muted author
3. Promoted
4. Social-activity injection (opt-in)
5. Suggested
6. Poll
7. Muted keyword
8. AI-slop / broetry score ≥ threshold

When changing filter behavior, change it in `evaluatePost`, not `content.js`. Reordering these branches changes the `category`/`reason` a post gets attributed to.

### Two conventions that the whole codebase depends on

1. **No CSS class-name selectors.** LinkedIn ships hashed classes (`_489dd918`). All DOM anchoring uses **stable aria-labels** — primarily `aria-label^="Open control menu for post by {Author}"` (also yields the author) and `"Hide post by {Author}"`. `closestPostCard` walks up from the anchor to the feed-item container heuristically. If post discovery breaks, this is where to look — never reach for class names.

2. **Dual-context module shim.** `rules.js` and `sanitizer.js` must load both as plain page scripts (assigning `window.*` globals) and via Node `require()`. Keep the `if (typeof module !== 'undefined')` / `if (typeof window !== 'undefined')` guards intact, or one of the two test layers breaks.

## Testing model

- **Unit (`test/engine.test.mjs`)** — `require()`s `rules.js` + `sanitizer.js` directly and tests `evaluatePost` and helpers. Fast, no browser. This is where decision-logic changes get covered.
- **E2e (`test/sanitizer.e2e.mjs`)** — launches real Chromium, injects the *shipping* `rules.js`+`sanitizer.js`+`content.js` into a fixture page, and drives `window.__FeedSanitizer` (the test API content.js exposes: `findPostCards`, `processNew`, `reprocessAll`, `setSettings`, `getStats`, `getReviewLog`, `mutePoster`). Needed because `innerText`/line-break behavior (which broetry scoring relies on) only works in a real browser.
- Fixtures: `synthetic-feed.html` (committed, one post per category) and `real-feed.html` (git-ignored, ~3 MB real capture; regenerate with `node test/fixtures/make-real-fixture.mjs`).

## Settings & messaging

Settings live in `chrome.storage.local` under key `settings`. `content.js` merges stored settings over `DEFAULT_SETTINGS`, re-runs `reprocessAll()` on `storage.onChanged`, and answers runtime messages: `fs-get-stats` → `{stats, reviewLog}`, `fs-unmute-author`. `content.js` broadcasts `fs-stats` after hiding. When adding a setting, wire it in **four** places: `DEFAULT_SETTINGS` (rules.js), `evaluatePost` (sanitizer.js), and the load/save handlers in `options.js` (and `popup.js` if it belongs there).

## Notes

- `hideSocialActivity` is **opt-in (default off)** on purpose: on heavily algorithmic feeds it can hide almost everything, which reads as "broken". Preserve that default.
- The review log is a deliberate product feature (transparency — "show exactly what was hidden and why"), not debug scaffolding. Don't strip it.
- `manifest.json` version (`0.1.0`) and `package.json` version (`1.0.0`) are intentionally separate; the manifest is the user-facing one. `package.json` has a duplicate `devDependencies` key — the second (`@playwright/test`) wins, so `linkedom` is effectively not installed.
