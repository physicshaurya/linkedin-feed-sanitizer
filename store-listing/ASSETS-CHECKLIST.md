# Chrome Web Store — Submission Checklist

Everything needed to publish **Feed Sanitizer for LinkedIn**. Items marked
🟢 are done/provided in this repo; 🟡 need a real design asset before public launch.

## The package

- 🟢 **Upload zip** — `~/Desktop/feed-sanitizer-for-linkedin-v1.0.0.zip`
      (manifest v1.0.0 + icons + src only; no dev files). Upload as-is; do NOT unzip.
- 🟢 Manifest V3, single purpose, minimal permissions (`storage` + `www.linkedin.com` host).

## Listing text  (→ store-listing/LISTING.md)

- 🟢 Item name, summary (≤132), detailed description, category (Productivity), language.

## Privacy  (→ store-listing/PRIVACY-AND-PERMISSIONS.md, PRIVACY-POLICY.md)

- 🟢 Single-purpose statement.
- 🟢 Justification for `storage`.
- 🟢 Justification for the `www.linkedin.com` host permission.
- 🟢 Data-usage disclosure table + the 3 certification checkboxes.
- 🟢 "No remote code" statement.
- 🟡 **Privacy policy URL** — host `PRIVACY-POLICY.md` at a public URL (GitHub Pages,
      a Gist, or your site) and paste the URL into the dashboard. (Copy is ready; it
      just needs to live somewhere public.)

## Graphics

- 🟢 **Screenshots** (need 1–5, exactly 1280×800 or 640×400) — 5 provided in
      `store-listing/screenshots/`, all 1280×800:
      1. `01-feed-filtered-1280x800.png`      — feed with each category filtered
      2. `02-collapse-show-anyway-1280x800.png` — collapse mode + "Show anyway" bar
      3. `03-real-feed-1280x800.png`          — real captured feed, sanitized
      4. `04-popup-review-log-1280x800.png`   — popup toggles + live stats + review log
      5. `05-settings-1280x800.png`           — advanced settings page
      > These are generated from the test harness (padded to spec, no distortion).
      > Fine for launch; swap for hand-composed marketing shots later if desired.
- 🟡 **Store icon 128×128** — `icons/icon128.png` exists but is a PLACEHOLDER stub
      (355 bytes). Replace with a real 128×128 PNG before public launch.
- 🟡 **Small promo tile 440×280** (optional, recommended) — needs design.
- 🟡 **Marquee promo tile 1400×560** (optional) — needs design.

## Dashboard settings

- 🟢 Visibility: Public (or Unlisted for a soft launch).
- 🟡 Distribution regions — default all; narrow if desired.
- 🟡 A **developer account** ($5 one-time registration fee) is required to publish.
- 🟡 Support/contact email (shown on the listing).

## Pre-submit sanity

- 🟢 All tests green: 17 unit + 11 e2e (run with Node 18+).
- 🟢 Zip verified: integrity OK, no node_modules/tests/dev files leaked.
- 🟡 Load-unpacked smoke test on a live linkedin.com/feed session (recommended
      final manual check before hitting Publish).

---

### Summary of the only blockers for a *public* launch
1. A real 128×128 store icon (current one is a stub).
2. Host the privacy policy at a public URL.
3. A $5 Chrome Web Store developer account.

Everything else (package, copy, privacy answers, screenshots) is ready in this folder.
