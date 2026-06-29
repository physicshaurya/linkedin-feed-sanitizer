# Test fixtures

- **synthetic-feed.html** — committed. Deterministic, one post per filter
  category, mirrors LinkedIn's stable ARIA structure
  (`aria-label="Open control menu for post by {Author}"`).

- **real-feed.html / real-feed-body.html** — git-ignored (≈3 MB). A real
  captured LinkedIn feed `<body>`. To regenerate from a capture:

  ```bash
  # 1. Save the feed <body> HTML to test/fixtures/real-feed-body.html
  # 2. Strip rehydration scripts (they wipe the static DOM on load) + wrap:
  node test/fixtures/make-real-fixture.mjs
  ```
