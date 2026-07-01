/*
 * content.js — runs on linkedin.com. Finds feed posts, extracts a plain post
 * object from the (obfuscated) DOM, asks the engine what to do, and applies it.
 *
 * Selector strategy: LinkedIn ships hashed class names (e.g. "_489dd918"), so
 * we anchor on STABLE aria-labels that survive redesigns:
 *   - "Open control menu for post by {Author}"  -> identifies a post + author
 *   - "Hide post by {Author}"                   -> backup anchor
 * From the anchor we walk up to the post "card" container and operate on it.
 */

(function () {
  const ENGINE = window.FeedSanitizerEngine;
  const DEFAULTS = window.DEFAULT_SETTINGS;

  let settings = Object.assign({}, DEFAULTS);
  const PROCESSED = 'data-fs-processed';
  const stats = { hidden: 0, kept: 0, byCategory: {} };
  // Review log (work stream #3): a transparent record of what got hidden and
  // why, so users can audit + undo rather than distrust a silent black box.
  const reviewLog = []; // { author, category, reason, ts }
  const MAX_LOG = 200;

  // ---------------------------------------------------------------------------
  // Settings load + live updates
  // ---------------------------------------------------------------------------
  function loadSettings(cb) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get('settings', (res) => {
        if (res && res.settings) settings = Object.assign({}, DEFAULTS, res.settings);
        cb && cb();
      });
    } else {
      cb && cb();
    }
  }

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.settings) {
        settings = Object.assign({}, DEFAULTS, changes.settings.newValue || {});
        reprocessAll();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Post discovery (anchored on stable aria-labels)
  // ---------------------------------------------------------------------------
  function findPostCards() {
    const anchors = Array.from(
      document.querySelectorAll(
        '[aria-label^="Open control menu for post by"], [aria-label^="Hide post by"]'
      )
    );
    const cards = new Set();
    for (const a of anchors) {
      const card = closestPostCard(a);
      if (card) cards.add(card);
    }
    return Array.from(cards);
  }

  // Walk up to the repeating feed-item container. We climb until we reach an
  // element that looks like a top-level feed item: a child of the feed list, or
  // a reasonably large block. Heuristic but resilient to hashing.
  function closestPostCard(el) {
    let node = el;
    let hops = 0;
    while (node && node.parentElement && hops < 25) {
      const parent = node.parentElement;
      // A feed list often uses role="list" with role="listitem" children, or a
      // <div> directly under the main feed container. Prefer an ancestor that is
      // a direct child of something with data-testid="mainFeed" or role=list.
      if (
        parent.getAttribute &&
        (parent.getAttribute('data-testid') === 'mainFeed' ||
          parent.getAttribute('role') === 'list' ||
          parent.getAttribute('role') === 'main')
      ) {
        return node;
      }
      node = parent;
      hops++;
    }
    // Fallback: nearest ancestor article/listitem, else a big block.
    return (
      el.closest('[role="listitem"]') ||
      el.closest('article') ||
      el.closest('div[data-id]') ||
      el.parentElement
    );
  }

  // ---------------------------------------------------------------------------
  // Extraction: DOM -> plain post object for the engine
  // ---------------------------------------------------------------------------
  function extractPost(card) {
    const author = extractAuthor(card);
    const text = extractText(card);
    return {
      author,
      text,
      socialHeader: extractSocialHeader(card, author),
      isPromoted: detectPromoted(card),
      isSuggested: detectSuggested(card),
      hasPoll: detectPoll(card),
    };
  }

  // The social-context header is the small line LinkedIn injects ABOVE the
  // author ("Chandan finds this funny", "…133 other connections follow this
  // Page"). It sits between the "Feed post" label and the post body. We isolate
  // it as the card's leading text up to where the post BODY begins.
  //
  // We cut at the body — NOT at the author name — because when the reaction is
  // attributed to the post's own author LinkedIn renders a "View {name}'s
  // profile" link first, so slicing at the first occurrence of the author name
  // would chop off the "{name} likes this" reaction line and the post would
  // wrongly survive the social-activity filter.
  function extractSocialHeader(card, author) {
    let head = (card.innerText || card.textContent || '').replace(/\s+/g, ' ').trim();
    head = head.replace(/^feed post\s*/i, '');
    // Strip the "View {name}'s profile" affordance text that precedes the
    // reaction line, so the reaction phrasing is left clean for classification.
    head = head.replace(/view\b[^.]*?'s profile/gi, ' ');
    const body = (extractText(card) || '').replace(/\s+/g, ' ').trim();
    if (body) {
      const probe = body.slice(0, 40).toLowerCase();
      const bidx = probe ? head.toLowerCase().indexOf(probe) : -1;
      if (bidx > 0) head = head.slice(0, bidx);
    } else if (author) {
      // No detectable body: fall back to slicing at the author name.
      const idx = head.toLowerCase().indexOf(author.toLowerCase());
      if (idx > 0) head = head.slice(0, idx);
    }
    return head.slice(0, 160).trim();
  }

  function extractAuthor(card) {
    const ctrl = card.querySelector('[aria-label^="Open control menu for post by"]');
    if (ctrl) {
      const m = ctrl.getAttribute('aria-label').match(/post by (.+)$/);
      if (m) return m[1].trim();
    }
    const hide = card.querySelector('[aria-label^="Hide post by"]');
    if (hide) {
      const m = hide.getAttribute('aria-label').match(/Hide post by (.+)$/);
      if (m) return m[1].trim();
    }
    return '';
  }

  function extractText(card) {
    // Prefer the expandable post body, else fall back to the card's text.
    const bodies = card.querySelectorAll('[data-testid="expandable-text-box"]');
    if (bodies.length) {
      return Array.from(bodies)
        .map((b) => b.innerText || b.textContent || '')
        .join('\n')
        .trim();
    }
    return (card.innerText || card.textContent || '').trim();
  }

  // "Promoted" / "Sponsored" appears as a STANDALONE label in the actor subline
  // of a sponsored post — never embedded in prose. We therefore require it to be
  // its own line, so a post body that merely says "I just got promoted" or "we
  // sponsored a hackathon" is NOT mistaken for an ad. (Scanning the whole body
  // — the old behaviour — defeated exactly the intent the comment claimed.)
  function detectPromoted(card) {
    const lines = (card.innerText || card.textContent || '').split(/\n+/);
    return lines.some((line) => {
      const l = line.trim().toLowerCase();
      if (!/\b(promoted|sponsored)\b/.test(l)) return false;
      // It's a subline LABEL (not body prose) when the word stands essentially
      // alone on a short line — possibly beside the "⋯" menu glyph or a "· 1st"
      // connection-degree tag. A sentence like "I just got promoted to…" has
      // many words and is rejected.
      const words = l.split(/\s+/).filter((w) => /[a-z]/.test(w));
      return words.length <= 3;
    });
  }

  // Likewise "Suggested" / "Recommended for you" / "Promoted by your network" are
  // standalone subline labels, matched on their own line — not as a substring of
  // body text (so "I suggested we refactor…" is not hidden). The page-follow
  // signal is connection-activity and belongs to classifySocialActivity, not here.
  function detectSuggested(card) {
    const lines = (card.innerText || card.textContent || '').split(/\n+/);
    return lines.some((line) => {
      const l = line.trim().toLowerCase();
      if (l.includes('recommended for you') || l.includes('promoted by your network')) return true;
      // Standalone "Suggested" label only — not the verb in "I suggested we…".
      if (!/\bsuggested\b/.test(l)) return false;
      const words = l.split(/\s+/).filter((w) => /[a-z]/.test(w));
      return words.length <= 3;
    });
  }

  function detectPoll(card) {
    // Rely on the STRUCTURAL poll widget only. The old prose fallback
    // (/\bvotes?\b/ && /\b(poll|…)\b/ over body text) false-positived on any
    // post merely discussing votes/polls (election/news commentary) when no poll
    // widget was present.
    return !!card.querySelector('[aria-label*="poll" i], [data-test-poll], [data-test-id*="poll" i]');
  }

  // ---------------------------------------------------------------------------
  // Apply decisions
  // ---------------------------------------------------------------------------
  function applyDecision(card, post, decision) {
    card.setAttribute(PROCESSED, '1');
    if (decision.action === 'keep') {
      stats.kept++;
      broadcastStats();
      return;
    }
    stats.hidden++;
    stats.byCategory[decision.category] = (stats.byCategory[decision.category] || 0) + 1;

    // Record in the transparent review log (newest first, capped).
    reviewLog.unshift({
      author: post.author || '(unknown)',
      category: decision.category,
      reason: decision.reason,
    });
    if (reviewLog.length > MAX_LOG) reviewLog.length = MAX_LOG;

    if ((settings.mode || decision.action) === 'collapse') {
      collapseCard(card, post, decision);
    } else {
      hideCard(card, post, decision);
    }
    broadcastStats();
  }

  function hideCard(card, post, decision) {
    card.classList.add('fs-hidden');
    card.setAttribute('data-fs-action', 'hidden');
    card.setAttribute('data-fs-reason', decision.reason);
  }

  function collapseCard(card, post, decision) {
    if (card.querySelector(':scope > .fs-collapsed-bar')) return;
    card.classList.add('fs-collapsed');
    const bar = document.createElement('div');
    bar.className = 'fs-collapsed-bar';
    const label = document.createElement('span');
    label.className = 'fs-collapsed-label';
    label.textContent =
      'Sanitised — ' + (decision.category || 'filtered') + (post.author ? ' · ' + post.author : '');
    const btn = document.createElement('button');
    btn.className = 'fs-show-btn';
    btn.type = 'button';
    btn.textContent = 'Show anyway';
    btn.addEventListener('click', () => {
      card.classList.remove('fs-collapsed');
      bar.remove();
      // Remember the user's explicit choice so a later reprocess (mute click,
      // settings change) doesn't silently re-collapse the post they just opened.
      card.setAttribute('data-fs-revealed', '1');
    });
    bar.title = decision.reason;
    bar.appendChild(label);
    bar.appendChild(btn);
    card.insertBefore(bar, card.firstChild);
  }

  function addBadge(card, decision) {
    if (!settings.showBadges) return;
    if (card.querySelector('.fs-badge')) return;
    // The badge only makes sense where the user can still see the card. In hide
    // mode the whole card is display:none, so a badge would be invisible — skip
    // it. In collapse mode we attach it to the visible collapse bar (a direct
    // card child would be hidden by the `.fs-collapsed > *` rule).
    const bar = card.querySelector(':scope > .fs-collapsed-bar');
    if (!bar) return;
    const badge = document.createElement('span');
    badge.className = 'fs-badge';
    badge.textContent = '🧹 ' + (decision.category || 'filtered');
    badge.title = decision.reason;
    bar.insertBefore(badge, bar.firstChild);
  }

  // ---------------------------------------------------------------------------
  // Processing loop
  // ---------------------------------------------------------------------------
  function processNew() {
    const cards = findPostCards();
    for (const card of cards) {
      if (card.getAttribute(PROCESSED)) continue;
      let post, decision;
      try {
        post = extractPost(card);
        decision = ENGINE.evaluatePost(post, settings);
      } catch (e) {
        card.setAttribute(PROCESSED, 'err');
        continue;
      }
      applyDecision(card, post, decision);
      if (decision.action !== 'keep') addBadge(card, decision);
      else addMuteButton(card, post);
    }
  }

  // Work stream #2: a one-click "Mute this poster" control on each kept post.
  function addMuteButton(card, post) {
    if (!post.author) return;
    if (card.querySelector(':scope > .fs-mute-btn')) return;
    if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
    const btn = document.createElement('button');
    btn.className = 'fs-mute-btn';
    btn.type = 'button';
    btn.textContent = '🔇 Mute ' + post.author.split(' ')[0];
    btn.title = 'Hide all future posts from ' + post.author;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      mutePoster(post.author);
    });
    card.appendChild(btn);
  }

  function mutePoster(author) {
    if (!author) return;
    settings.muteAuthors = settings.muteAuthors || [];
    if (!settings.muteAuthors.some((a) => a.toLowerCase() === author.toLowerCase())) {
      settings.muteAuthors.push(author);
    }
    persistSettings();
    reprocessAll();
  }

  function persistSettings() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ settings });
      }
    } catch (e) {
      /* test/page context without chrome.* — settings stay in memory */
    }
  }

  function reprocessAll() {
    // Clear our marks + restore, then re-run (used when settings change).
    document.querySelectorAll('[' + PROCESSED + ']').forEach((card) => {
      // Leave posts the user explicitly revealed via "Show anyway" untouched, so
      // a settings change or mute click doesn't snap them shut again.
      if (card.getAttribute('data-fs-revealed')) return;
      card.removeAttribute(PROCESSED);
      card.removeAttribute('data-fs-action');
      card.removeAttribute('data-fs-reason');
      card.classList.remove('fs-hidden', 'fs-collapsed');
      card
        .querySelectorAll(':scope > .fs-collapsed-bar, :scope > .fs-badge, :scope > .fs-mute-btn')
        .forEach((n) => n.remove());
    });
    stats.hidden = 0;
    stats.kept = 0;
    stats.byCategory = {};
    reviewLog.length = 0;
    processNew();
    broadcastStats();
  }

  function broadcastStats() {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ type: 'fs-stats', stats });
      }
    } catch (e) {
      /* popup may be closed; ignore */
    }
  }

  // Respond to popup stat requests.
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
      if (msg && msg.type === 'fs-get-stats') {
        sendResponse({ stats, reviewLog });
      } else if (msg && msg.type === 'fs-unmute-author') {
        settings.muteAuthors = (settings.muteAuthors || []).filter(
          (a) => a.toLowerCase() !== (msg.author || '').toLowerCase()
        );
        persistSettings();
        reprocessAll();
        sendResponse({ ok: true });
      }
      return true;
    });
  }

  // ---------------------------------------------------------------------------
  // Boot + observe infinite scroll
  // ---------------------------------------------------------------------------
  function boot() {
    processNew();
    const observer = new MutationObserver(() => {
      // Debounce via rAF to avoid thrashing on rapid feed mutations.
      if (boot._raf) return;
      boot._raf = requestAnimationFrame(() => {
        boot._raf = null;
        processNew();
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // Expose internals for Playwright/unit testing in a page context.
  window.__FeedSanitizer = {
    extractPost,
    findPostCards,
    processNew,
    reprocessAll,
    getStats: () => stats,
    getReviewLog: () => reviewLog,
    getSettings: () => settings,
    mutePoster,
    setSettings: (s) => {
      settings = Object.assign({}, DEFAULTS, s);
    },
  };

  loadSettings(boot);
})();
