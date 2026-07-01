/*
 * rules.js — default configuration + shared constants.
 *
 * Loaded as a plain script in the content-script context (declares globals on
 * `window`) and also `require()`-able in Node for unit tests (see the
 * module.exports shim at the bottom). Keep this file dependency-free.
 */

const DEFAULT_SETTINGS = {
  enabled: true,

  // Keyword muting: posts whose text contains any of these (case-insensitive,
  // word-boundary) are hidden.
  muteKeywords: [
    'hustle',
    'grind',
    'synergy',
    '10x',
    'rise and grind',
    'agree?',
    'thoughts?',
    'who else',
    'comment below',
    'repost this',
  ],

  // Whitelist: if non-empty, a post matching a whitelist term is ALWAYS kept,
  // even if it also matches a mute rule. Lets the user protect topics they care
  // about (e.g. "system design", "hiring", "kubernetes").
  whitelistKeywords: [],

  // Muted authors / companies. Posts authored by any of these names are hidden
  // regardless of content. Populated via the "Mute this poster" feed button.
  muteAuthors: [],

  // Format-based blocking toggles.
  hidePromoted: true, // sponsored / "Promoted" posts
  // Opt-in (default OFF): on feeds that are ~100% algorithmic injection this can
  // hide everything, which reads as "broken". Let users enable it deliberately;
  // the review log then shows exactly what/why so it never feels like a black box.
  hideSocialActivity: false, // "X likes/commented", "N connections follow this Page"
  hideSuggested: true, // "Suggested" / "Recommended for you" / followed-by-network
  hidePolls: true, // posts containing a poll widget
  hideAiSlop: true, // suspected AI "broetry" — see sanitizer heuristics

  // AI-slop sensitivity. A post is flagged when its broetry score >= threshold.
  aiSlopThreshold: 4,

  // Allow-only ("tech-only") mode. When ON, a post that survives the block rules
  // above is KEPT only if it's from a trusted author (allowAuthors) or matches a
  // topic in allowTopics; otherwise it's collapsed as 'off-topic'. This flips the
  // extension from a block-list ("hide the bad") to an allow-list ("show only
  // what I want"). OFF by default — and a no-op if both allow-lists are empty, so
  // it can never silently empty the feed.
  allowOnlyMode: false,
  allowAuthors: [], // "people I value" — kept regardless of topic
  // Topics worth keeping. Broad on purpose: erring toward keeping a borderline
  // post is the safe failure direction. Tune to taste in Settings.
  allowTopics: [
    'algorithm',
    'algorithms',
    'kubernetes',
    'k8s',
    'system design',
    'distributed systems',
    'database',
    'databases',
    'backend',
    'frontend',
    'devops',
    'infrastructure',
    'cloud',
    'aws',
    'gcp',
    'azure',
    'machine learning',
    'ml',
    'ai',
    'llm',
    'programming',
    'software',
    'engineering',
    'developer',
    'open source',
    'open-source',
    'security',
    'performance',
    'latency',
    'scalability',
    'api',
    'microservices',
    'hackathon',
    'hackathons',
    'kernel',
    'compiler',
    'rust',
    'golang',
    'python',
    'typescript',
    'react',
    'linux',
  ],

  // Behaviour
  mode: 'hide', // 'hide' = remove from layout, 'collapse' = show a thin placeholder
  showBadges: true, // annotate why a post was acted on (useful while tuning)
};

// Phrases that strongly signal low-effort engagement-bait / AI broetry.
const BROETRY_PHRASES = [
  'agree?',
  'thoughts?',
  "here's why",
  'let that sink in',
  'read that again',
  'i was today years old',
  'unpopular opinion',
  'hot take',
  'the result?',
  'the lesson?',
  'plot twist',
  'and guess what',
  "here's the thing",
  'normalize ',
  'this is your sign',
  'who else',
  'drop a',
  'comment below',
  'tag someone',
];

// Emoji-bullet characters frequently used to format broetry lists.
const BULLET_EMOJI = ['👇', '🚀', '🔥', '✅', '💡', '🙌', '👏', '💯', '⬇️', '➡️', '✨'];

// Expose as globals for the content-script / page context...
if (typeof window !== 'undefined') {
  window.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
  window.BROETRY_PHRASES = BROETRY_PHRASES;
  window.BULLET_EMOJI = BULLET_EMOJI;
}
// ...and as a CommonJS module for Node unit tests.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { DEFAULT_SETTINGS, BROETRY_PHRASES, BULLET_EMOJI };
}
