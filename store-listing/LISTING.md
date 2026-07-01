# Chrome Web Store — Listing Copy

Paste these into the Web Store Developer Dashboard fields when you submit.

---

## Item name (≤ 45 chars)

```
Feed Sanitizer for LinkedIn
```

## Summary / short description (≤ 132 chars)

```
Clean up your LinkedIn feed: mute keywords, hide promoted/suggested posts, and collapse AI "broetry". 100% local, no data leaves.
```

## Category

```
Productivity
```

## Language

```
English (United States)
```

---

## Detailed description (store "Description" field)

```
Feed Sanitizer cleans up your LinkedIn feed so you can read the signal instead of the noise — and it does it entirely on your own machine. No accounts, no servers, no analytics, no data ever leaves your browser.

WHAT IT DOES

• Mute keywords — hide posts containing words or phrases you choose (e.g. "hustle", "synergy", "10x"). Matching is smart about plurals and word boundaries, so "grind" won't wrongly match "grinder".

• Whitelist topics you care about — a post matching your whitelist (e.g. "system design", "hiring", "kubernetes") is always kept, even if it also matches a mute rule.

• Mute any poster in one click — hover a post and hit the 🔇 Mute button to silence that person or company for good. Manage the list any time in Settings.

• Hide promoted / sponsored posts — anchored to LinkedIn's actual "Promoted" label, so a genuine post that merely says "I just got promoted!" is never mistaken for an ad.

• Hide suggested / recommended posts.

• Hide polls.

• Hide "reaction" injections (opt-in) — posts that only appear because a connection liked, celebrated, supported, or commented on them, or because "N connections follow this Page". This is the single biggest source of feed noise. It's OFF by default because on some feeds it can hide almost everything — turn it on deliberately and watch the review log.

• Collapse suspected AI "broetry" — a tunable heuristic score (short one-line-per-thought walls, emoji-bullet lists, engagement-bait phrasing, hashtag spam) flags low-effort AI/engagement-bait posts. You control the sensitivity.

• Hide OR collapse — remove filtered posts entirely, or collapse them into a thin "Show anyway" bar so nothing is ever silently deleted.

• Transparent review log — the popup shows exactly what was hidden and why. The extension is never a silent black box.

PRIVACY

100% local. The only permission used to store data is Chrome's local "storage", which holds your settings on your device. The extension runs only on linkedin.com and makes zero network requests.

HOW IT WORKS

LinkedIn ships obfuscated CSS class names, so Feed Sanitizer never relies on them. It anchors on stable accessibility labels to find each post, extracts the author and text, and asks a small local decision engine what to do — keeping up with infinite scroll automatically.

Open source (MIT).
```

---

## Store icon

- 128×128 PNG, provided at `../icons/icon128.png`.
- NOTE: the current icon is a placeholder stub. Replace with a real 128×128 icon before public submission (see ASSETS-CHECKLIST.md).

## Screenshots

- At least 1 required; up to 5. Must be exactly **1280×800** or **640×400** PNG/JPEG.
- Store-spec screenshots are generated into `screenshots/` (1280×800). See ASSETS-CHECKLIST.md.

## Promotional images (optional but recommended)

- Small promo tile: **440×280** PNG/JPEG.
- Marquee promo tile: **1400×560** PNG/JPEG.
