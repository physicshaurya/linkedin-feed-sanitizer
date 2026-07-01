# Privacy Policy — Feed Sanitizer for LinkedIn

**Last updated: 1 July 2026**

Feed Sanitizer for LinkedIn ("the extension") is designed to be private by
default. This policy explains exactly what it does and does not do with data.

## The short version

The extension collects **nothing**, sends **nothing**, and stores **only your
own settings** on your own device. There are no servers, no accounts, and no
analytics.

## What the extension accesses

- **LinkedIn feed content, in-page only.** To decide whether a post should be
  hidden or kept, the extension reads the text and author of posts on
  `https://www.linkedin.com/`. This reading happens entirely within your browser
  tab, in memory, at the moment a post is displayed. This content is **never
  copied, stored, logged, or transmitted** anywhere.

- **Your settings.** Your keyword mute list, whitelist, muted posters, filter
  toggles, sensitivity threshold, and display mode are saved using Chrome's
  local storage (`chrome.storage.local`) so they persist between sessions. These
  settings never leave your device and are not synced to any server.

## What the extension does NOT do

- It does **not** make any network requests.
- It does **not** collect personal information, browsing history, or location.
- It does **not** use analytics or tracking of any kind.
- It does **not** sell or share any data with third parties.
- It does **not** execute any remotely-hosted code.

## Permissions

- `storage` — to save your settings locally.
- Host access to `https://www.linkedin.com/*` — so the extension can run on the
  LinkedIn feed. It requests access to no other websites.

## Data retention & deletion

The only data stored is your settings, held locally by Chrome. You can clear it
at any time by removing the extension, or via **Reset to defaults** in the
extension's settings page.

## Changes

If this policy changes, the "Last updated" date above will change accordingly.

## Contact

Questions about this policy can be raised via the project's public repository
issue tracker.
