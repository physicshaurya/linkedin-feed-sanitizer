/*
 * sanitizer.js — the decision engine.
 *
 * Two layers, kept deliberately separate so the hard part (deciding) is pure
 * and unit-testable without a browser:
 *
 *   1. extractPost(el)      — DOM  -> plain {author, text, ...flags} object.
 *   2. evaluatePost(post, settings) -> {action, reason, ...}.
 *
 * Only layer 2 contains the real logic; layer 1 is thin glue around the
 * (heavily obfuscated) LinkedIn DOM, anchored on STABLE aria-labels rather than
 * hashed class names.
 */

(function (root) {
  // In the content script, DEFAULT_SETTINGS etc. are globals from rules.js.
  // In Node, pull them from the required module.
  const rules =
    typeof module !== 'undefined' && module.exports
      ? require('./rules.js')
      : { BROETRY_PHRASES: root.BROETRY_PHRASES, BULLET_EMOJI: root.BULLET_EMOJI };

  const BROETRY_PHRASES = rules.BROETRY_PHRASES;
  const BULLET_EMOJI = rules.BULLET_EMOJI;

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  function normalize(s) {
    return (s || '').toLowerCase();
  }

  // Match a keyword as a whole word/phrase, case-insensitive. Multi-word terms
  // and terms with symbols ("10x", "agree?") are matched as substrings on word
  // boundaries where it makes sense.
  function containsKeyword(text, keyword) {
    if (!keyword) return false;
    const t = normalize(text);
    const k = normalize(keyword.trim());
    if (!k) return false;
    // For alphanumeric single tokens, use word boundaries to avoid e.g.
    // "grind" matching "grinder" unexpectedly is acceptable, but "10x" has no
    // \b on the left, so fall back to substring for tokens with symbols.
    if (/^[a-z0-9]+$/.test(k)) {
      const re = new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
      return re.test(t);
    }
    return t.includes(k);
  }

  function matchedKeywords(text, keywords) {
    return (keywords || []).filter((k) => containsKeyword(text, k));
  }

  // ---------------------------------------------------------------------------
  // AI "broetry" heuristic
  // ---------------------------------------------------------------------------
  // Returns a score; higher = more likely low-effort AI/engagement-bait.
  // Signals (each contributes points):
  //   - many very short lines (one-sentence-per-line "broetry")
  //   - high ratio of single-line paragraphs
  //   - leading/!!! emoji bullets
  //   - classic bait phrases
  //   - excessive hashtags
  function broetryScore(text) {
    const t = (text || '').trim();
    if (!t) return 0;
    let score = 0;
    const details = [];

    const lines = t
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length >= 5) {
      const shortLines = lines.filter((l) => l.length > 0 && l.split(/\s+/).length <= 6);
      const shortRatio = shortLines.length / lines.length;
      if (shortRatio >= 0.5) {
        score += 2;
        details.push('many short one-line sentences');
      }
      if (lines.length >= 8 && shortRatio >= 0.4) {
        score += 1;
        details.push('long broetry-style list');
      }
      // Extreme one-line-per-thought walls are the defining broetry shape. Real
      // technical/discussion posts almost never exceed ~12 lines; genuine
      // broetry routinely hits 30-40. Score these graduated tiers.
      if (lines.length >= 15 && shortRatio >= 0.55) {
        score += 1;
        details.push('very long one-line wall (' + lines.length + ' lines)');
      }
      if (lines.length >= 25 && shortRatio >= 0.55) {
        score += 1;
        details.push('extreme broetry length');
      }
    }

    // Emoji bullets at the start of lines.
    const emojiBulletLines = lines.filter((l) => BULLET_EMOJI.some((e) => l.startsWith(e)));
    if (emojiBulletLines.length >= 2) {
      score += 2;
      details.push('emoji bullet list');
    }

    // Bait phrases.
    const baitHits = BROETRY_PHRASES.filter((p) => normalize(t).includes(p));
    if (baitHits.length >= 1) {
      score += baitHits.length >= 2 ? 2 : 1;
      details.push('engagement-bait phrasing (' + baitHits.slice(0, 3).join(', ') + ')');
    }

    // Hashtag spam.
    const hashtags = (t.match(/#\w+/g) || []).length;
    if (hashtags >= 5) {
      score += 1;
      details.push(hashtags + ' hashtags');
    }

    // A single trailing question used as bait on a short post.
    if (/\b(agree|thoughts|am i wrong|who else)\b\s*\??\s*$/i.test(t)) {
      score += 1;
      details.push('bait question ending');
    }

    return { score, details };
  }

  // Match an author/company name against a mute list (case-insensitive, exact
  // or substring — "Acme" mutes "Acme Corp"). Returns the first matching entry.
  function matchedAuthor(author, list) {
    if (!author || !list || !list.length) return null;
    const a = normalize(author);
    for (const entry of list) {
      const e = normalize((entry || '').trim());
      if (e && (a === e || a.includes(e))) return entry;
    }
    return null;
  }

  // Classify the small "social context" header LinkedIn injects above a post —
  // e.g. "Chandan finds this funny", "Subham likes this", "Kriti commented",
  // "…and 133 other connections follow this Page". These are the posts a user
  // never asked to see; they appear only because of a connection's activity.
  // Returns a short reason string, or null if the post is a first-party post.
  function classifySocialActivity(header) {
    const h = normalize(header);
    if (!h) return null;
    // "N connections follow this Page" / "follows this page" -> page-follow bait
    if (/\bfollows? this page\b/.test(h)) return 'connection follows this Page';
    // reaction injections
    if (/\b(likes?|loves?|celebrates?|finds? this (funny|insightful|inspiring))\s+this\b/.test(h))
      return 'surfaced via a connection’s reaction';
    if (/\bfinds? this\b/.test(h)) return 'surfaced via a connection’s reaction';
    // comment injections
    if (/\bcommented\b/.test(h)) return 'surfaced because a connection commented';
    if (/\breposted\b/.test(h)) return 'surfaced via a repost';
    return null;
  }

  // ---------------------------------------------------------------------------
  // Core evaluation — PURE. Operates on a plain post object:
  //   { author, text, isPromoted, isSuggested, hasPoll, socialHeader }
  // ---------------------------------------------------------------------------
  function evaluatePost(post, settings) {
    const s = settings || {};
    if (!s.enabled) return { action: 'keep', reason: 'extension disabled' };

    const text = post.text || '';

    // 1. Whitelist short-circuit — always keep.
    const wl = matchedKeywords(text, s.whitelistKeywords);
    if (wl.length) {
      return { action: 'keep', reason: 'whitelisted: ' + wl.join(', '), whitelist: wl };
    }

    // 2. Muted author / company — highest-priority block after whitelist.
    if (s.muteAuthors && s.muteAuthors.length) {
      const ma = matchedAuthor(post.author, s.muteAuthors);
      if (ma) {
        return {
          action: s.mode || 'hide',
          reason: 'muted poster: ' + ma,
          category: 'author',
          author: ma,
        };
      }
    }

    // 3. Promoted / sponsored.
    if (s.hidePromoted && post.isPromoted) {
      return { action: s.mode || 'hide', reason: 'promoted', category: 'promoted' };
    }

    // 4. Social-activity injections ("X likes this", "follows this Page", …).
    if (s.hideSocialActivity) {
      const sa = classifySocialActivity(post.socialHeader);
      if (sa) {
        return { action: s.mode || 'hide', reason: sa, category: 'social-activity' };
      }
    }

    // 5. Suggested / recommended.
    if (s.hideSuggested && post.isSuggested) {
      return { action: s.mode || 'hide', reason: 'suggested', category: 'suggested' };
    }

    // 6. Polls.
    if (s.hidePolls && post.hasPoll) {
      return { action: s.mode || 'hide', reason: 'poll', category: 'poll' };
    }

    // 7. Keyword mute.
    const mk = matchedKeywords(text, s.muteKeywords);
    if (mk.length) {
      return {
        action: s.mode || 'hide',
        reason: 'muted keyword: ' + mk.join(', '),
        category: 'keyword',
        keywords: mk,
      };
    }

    // 6. AI slop / broetry.
    if (s.hideAiSlop) {
      const { score, details } = broetryScore(text);
      const threshold = s.aiSlopThreshold || 4;
      if (score >= threshold) {
        return {
          action: s.mode || 'hide',
          reason: 'AI-slop score ' + score + ' (' + details.join('; ') + ')',
          category: 'ai-slop',
          score,
        };
      }
    }

    return { action: 'keep', reason: 'clean' };
  }

  const api = {
    evaluatePost,
    broetryScore,
    containsKeyword,
    matchedKeywords,
    matchedAuthor,
    classifySocialActivity,
  };

  // Export for both worlds.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.FeedSanitizerEngine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
