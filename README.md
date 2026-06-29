# 🧹 Feed Sanitizer for LinkedIn

A local, privacy-first Chrome extension (Manifest V3) that cleans up the LinkedIn
feed so you can read the signal instead of the noise.

> **Why:** the LinkedIn feed has drifted into engagement-bait, promoted clutter,
> and low-effort AI "broetry" (one-sentence-per-line walls of text). This hides
> that and surfaces the topics you actually care about. Everything runs locally —
> **no data ever leaves your browser.**

## Features

- **Keyword muting** — hide posts containing words/phrases you choose (`hustle`, `synergy`, `10x`, …).
- **Whitelisting** — protect topics you care about (`system design`, `hiring`, …); a whitelisted post is always kept, even if it also matches a mute rule.
- **Social-activity filtering** *(opt-in)* — hide posts that only appear because a connection *liked / commented on* them, or because *"N connections follow this Page"*. This is the single biggest source of feed noise. Off by default, because on some feeds it can hide almost everything — turn it on deliberately and watch the review log.
- **Mute any poster in one click** — hover a post and hit **🔇 Mute** to silence that person/company forever. Managed in Settings.
- **Format blocking** — hide **promoted/sponsored**, **suggested/recommended**, and **poll** posts.
- **AI-slop detection** — a heuristic "broetry score" (short one-line sentences, emoji bullet lists, bait phrasing, hashtag spam) collapses suspected AI/engagement-bait posts. Sensitivity is adjustable.
- **Transparent review log** — the popup shows **exactly what was hidden and why**, so the extension is never a silent black box. (This is the #1 complaint about other feed cleaners.)
- **Hide or collapse** — remove posts entirely, or collapse them into a thin "Show anyway" bar.
- **Live stats** in the popup; **"why filtered" badges** while tuning.

## How it works

LinkedIn ships heavily obfuscated/hashed CSS class names, so this extension
**does not rely on class names**. It anchors on stable accessibility labels —
`aria-label="Open control menu for post by {Author}"` and `"Hide post by …"` —
to locate each post card, then extracts the author/body and asks a small pure
decision engine (`src/sanitizer.js`) what to do. A `MutationObserver` keeps up
with infinite scroll.

```
src/
  rules.js       # default settings + heuristics constants (also requireable in Node)
  sanitizer.js   # PURE decision engine — unit-tested without a browser
  content.js     # DOM extraction + applying decisions on linkedin.com
  content.css    # hide/collapse styles
  popup.*        # toolbar control panel + live stats
  options.*      # advanced settings (keyword lists, whitelist, thresholds)
```

## Install (development)

1. `chrome://extensions` → enable **Developer mode**.
2. **Load unpacked** → select this folder.
3. Open `linkedin.com/feed`. Click the toolbar icon to tune filters.

## Develop & test

Requires Node 18+ (this repo was built with Node 22).

```bash
# fast, browserless unit tests of the decision engine
node --test test/engine.test.mjs

# end-to-end tests against a real captured feed + synthetic posts
npm install
npx playwright install chromium
npm test
```

Playwright loads the real (hashed) DOM fixture in `test/fixtures/` and asserts
that promoted/keyword/broetry posts get filtered while clean posts survive.

## Privacy

No network requests, no analytics, no accounts. `storage` holds only your
settings, locally. `host_permissions` is limited to `https://www.linkedin.com/*`.

## Status

Early (`v0.1.0`). Heuristics will need tuning as the feed evolves. PRs welcome.

## License

MIT
