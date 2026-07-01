# Privacy & Permission Justifications

The Chrome Web Store review form requires a justification for **each** permission,
plus a data-use disclosure. Copy the blocks below into the matching dashboard
fields. These are written to be truthful for this codebase — do not overstate.

---

## Single purpose (required)

```
Feed Sanitizer has one purpose: to filter and de-clutter the LinkedIn feed
according to rules the user configures (muted keywords, muted posters,
whitelisted topics, and format filters for promoted/suggested/poll/AI-bait
posts). All filtering happens locally in the page.
```

---

## Permission justifications

### `storage`

```
Used only to save the user's own settings (their keyword mute list, whitelist,
muted posters, filter toggles, sensitivity threshold, and hide/collapse mode)
via chrome.storage.local so they persist between sessions. No user content or
browsing data is stored. Nothing is synced or transmitted.
```

### Host permission — `https://www.linkedin.com/*`

```
The extension's entire function is to clean the LinkedIn feed, so it must run a
content script on linkedin.com to read the feed's post text/author (in-page
only) and hide or collapse posts that match the user's rules. It requests no
other sites. It makes no network requests to linkedin.com or anywhere else — it
only reads and restyles DOM that is already on the page.
```

> Note: the extension declares NO `tabs`, `scripting`, `webRequest`, `cookies`,
> `<all_urls>`, or remote-code permissions. If a reviewer asks "why no broad
> host access" — there is none by design; access is scoped to www.linkedin.com.

---

## Data usage disclosures (the checkbox section)

Answer the "What user data do you collect?" form as follows:

| Data type | Collected? | Notes |
|---|---|---|
| Personally identifiable information | **No** | |
| Health information | **No** | |
| Financial / payment information | **No** | |
| Authentication information | **No** | |
| Personal communications | **No** | The extension reads post text on-screen to decide whether to hide it, but does NOT collect, store, or transmit it. |
| Location | **No** | |
| Web history | **No** | |
| User activity | **No** | No analytics, no click/keystroke logging. |
| Website content | **No** | Post text is read transiently in-page to make a hide/keep decision; never persisted or sent. |

Then check the three certification boxes (all TRUE for this extension):

```
☑ I do not sell or transfer user data to third parties, outside of the approved use cases.
☑ I do not use or transfer user data for purposes unrelated to my item's single purpose.
☑ I do not use or transfer user data to determine creditworthiness or for lending purposes.
```

---

## Privacy policy

A privacy policy URL is required when any data permission is requested.
`PRIVACY-POLICY.md` in this folder is ready-to-host copy. Publish it at a public
URL (e.g. GitHub Pages / a Gist / your site) and paste that URL into the
"Privacy policy URL" field.

---

## Remote code

```
No. The extension executes no remotely-hosted code. All logic ships in the
package (src/*.js) and runs locally.
```
