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
  // Page"). It sits between the "Feed post" label and the author name. We grab
  // the card's leading text up to the author name to isolate it.
  function extractSocialHeader(card, author) {
    let head = (card.innerText || card.textContent || '').replace(/\s+/g, ' ').trim();
    head = head.replace(/^feed post\s*/i, '');
    if (author) {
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

  function detectPromoted(card) {
    // "Promoted" appears as visible text in the actor subline of sponsored posts.
    const txt = (card.innerText || card.textContent || '').toLowerCase();
    // Be specific to avoid matching the word inside post bodies: it appears in
    // the small actor description area. We accept a standalone "promoted" token.
    return /(^|\n|\s)promoted(\s|$|·)/i.test(txt) || /\bsponsored\b/i.test(txt);
  }

  function detectSuggested(card) {
    const txt = (card.innerText || card.textContent || '').toLowerCase();
    return (
      txt.includes('suggested') ||
      txt.includes('recommended for you') ||
      txt.includes('promoted by your network') ||
      /\bfollows? this page\b/i.test(txt)
    );
  }

  function detectPoll(card) {
    // Poll widgets expose radio options with vote semantics; anchor on text or
    // role hints. LinkedIn polls render "votes" and a list of options.
    const txt = (card.innerText || card.textContent || '').toLowerCase();
    if (card.querySelector('[aria-label*="poll" i], [data-test-poll]')) return true;
    return /\bvotes?\b/.test(txt) && /\b(poll|select your answer|cast your vote)\b/.test(txt);
  }

  // ---------------------------------------------------------------------------
  // Apply decisions
  // ---------------------------------------------------------------------------
  function applyDecision(card, post, decision) {
    card.setAttribute(PROCESSED, '1');
    if (decision.action === 'keep') {
      stats.kept++;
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
    });
    bar.title = decision.reason;
    bar.appendChild(label);
    bar.appendChild(btn);
    card.insertBefore(bar, card.firstChild);
  }

  function addBadge(card, decision) {
    if (!settings.showBadges) return;
    if (card.querySelector(':scope > .fs-badge')) return;
    const badge = document.createElement('div');
    badge.className = 'fs-badge';
    badge.textContent = '🧹 ' + (decision.category || 'filtered');
    badge.title = decision.reason;
    card.appendChild(badge);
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
