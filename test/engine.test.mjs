/*
 * Plain-node unit tests for the pure decision engine. No browser needed.
 * Run: node --test test/engine.test.mjs   (Node 18+)
 */
import { test } from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const { DEFAULT_SETTINGS } = require('../src/rules.js');
const { evaluatePost, broetryScore, classifySocialActivity, matchedAuthor, containsKeyword } =
  require('../src/sanitizer.js');

const S = (over = {}) => Object.assign({}, DEFAULT_SETTINGS, over);

test('keeps a clean professional post', () => {
  const d = evaluatePost(
    { author: 'A', text: 'We migrated our API gateway to gRPC and cut p99 latency by 40%. Write-up linked.' },
    S()
  );
  assert.equal(d.action, 'keep');
});

test('mutes a keyword post', () => {
  const d = evaluatePost({ author: 'A', text: 'Time to hustle and grind, team!' }, S());
  assert.equal(d.action, 'hide');
  assert.equal(d.category, 'keyword');
});

test('whitelist overrides a mute', () => {
  const d = evaluatePost(
    { author: 'A', text: 'Hustle culture aside, here is a deep system design thread.' },
    S({ whitelistKeywords: ['system design'] })
  );
  assert.equal(d.action, 'keep');
  assert.ok(d.whitelist.includes('system design'));
});

test('hides promoted posts', () => {
  const d = evaluatePost({ author: 'BrandCo', text: 'Buy our SaaS', isPromoted: true }, S());
  assert.equal(d.category, 'promoted');
});

test('hides polls', () => {
  const d = evaluatePost({ author: 'A', text: 'Quick poll', hasPoll: true }, S());
  assert.equal(d.category, 'poll');
});

test('detects broetry / AI-slop', () => {
  // Pure broetry shape (short lines, emoji bullets, bait phrasing) that does
  // NOT contain any default muted keyword, so we isolate the AI-slop path.
  const broetry = [
    'I failed my first startup.',
    'It hurt.',
    'But here is what I learned.',
    'Read that again.',
    '🚀 Resilience.',
    '🔥 Focus.',
    '💯 Grit.',
    'Unpopular opinion: never give up.',
  ].join('\n');
  const { score } = broetryScore(broetry);
  assert.ok(score >= DEFAULT_SETTINGS.aiSlopThreshold, 'score should reach threshold, got ' + score);
  const d = evaluatePost({ author: 'A', text: broetry }, S());
  assert.equal(d.category, 'ai-slop');
});

test('does not flag a normal multi-line post as slop', () => {
  const normal = [
    'We just open-sourced our rate limiter.',
    'It handles 2M req/s on a single node using a sharded token bucket.',
    'The tricky part was clock skew across replicas; we solved it with a hybrid logical clock.',
    'Repo and benchmarks in the comments.',
  ].join('\n');
  const d = evaluatePost({ author: 'A', text: normal }, S());
  assert.equal(d.action, 'keep');
});

// --- Work stream #1: social-activity filtering ---
test('classifies social-activity headers from the real feed', () => {
  assert.ok(classifySocialActivity('Chandan Agrawal finds this funny'));
  assert.ok(classifySocialActivity('Subham Kumar likes this'));
  assert.ok(classifySocialActivity('Kriti Jaiswal commented'));
  assert.ok(
    classifySocialActivity('Ayushi and 133 other connections follow this Page')
  );
  // Full LinkedIn reaction set must be covered (regression: "supports this").
  assert.ok(classifySocialActivity('Kritika Jha supports this'));
  assert.ok(classifySocialActivity('Someone loves this'));
  assert.ok(classifySocialActivity('Someone celebrates this'));
  assert.ok(classifySocialActivity('Someone finds this insightful'));
  assert.ok(classifySocialActivity('Someone reacted to this'));
  // A first-party post (no injected social context) must NOT be flagged.
  assert.equal(classifySocialActivity(''), null);
  assert.equal(classifySocialActivity('• 2nd'), null);
});

test('hides a post surfaced only via a connection reaction (when opted in)', () => {
  // hideSocialActivity is opt-in (default off) so it never silently empties a
  // feed; the test enables it explicitly.
  const d = evaluatePost(
    { author: 'Some Influencer', text: 'A normal post', socialHeader: 'Bob likes this' },
    S({ hideSocialActivity: true })
  );
  assert.equal(d.category, 'social-activity');
});

test('does NOT hide a clean first-party post (no social header)', () => {
  const d = evaluatePost(
    { author: 'A', text: 'A grounded technical update.', socialHeader: '' },
    S()
  );
  assert.equal(d.action, 'keep');
});

// --- Work stream #2: author muting ---
test('mutes posts from a muted author (exact + substring)', () => {
  const d = evaluatePost({ author: 'Guru Bro', text: 'anything' }, S({ muteAuthors: ['Guru Bro'] }));
  assert.equal(d.category, 'author');
  assert.equal(matchedAuthor('Acme Corp Pvt Ltd', ['Acme Corp']), 'Acme Corp');
  assert.equal(matchedAuthor('Unrelated Person', ['Acme Corp']), null);
});

test('whitelist still beats author mute', () => {
  const d = evaluatePost(
    { author: 'Guru Bro', text: 'deep dive on system design' },
    S({ muteAuthors: ['Guru Bro'], whitelistKeywords: ['system design'] })
  );
  assert.equal(d.action, 'keep');
});

test('respects global disable', () => {
  const d = evaluatePost({ author: 'A', text: 'hustle', isPromoted: true }, S({ enabled: false }));
  assert.equal(d.action, 'keep');
});

test('collapse mode yields collapse action', () => {
  const d = evaluatePost({ author: 'A', text: 'hustle grind', isPromoted: true }, S({ mode: 'collapse' }));
  assert.equal(d.action, 'collapse');
});

// --- Regression: a single broetry signal must not trip an aggressive threshold ---
test('does not collapse ordinary short-line posts at the aggressive threshold 2', () => {
  const kubecon = [
    'Great week at KubeCon!',
    'Met so many people.',
    'Learned a ton.',
    'Talks were amazing.',
    'Food was good too.',
    'Cannot wait for next year.',
  ].join('\n');
  assert.ok(broetryScore(kubecon).score < 2, 'short-line recap should score < 2');
  assert.equal(evaluatePost({ author: 'A', text: kubecon }, S({ aiSlopThreshold: 2 })).action, 'keep');

  const checklist = ['✅ VSCode', '✅ Docker', '✅ k8s'].join('\n');
  assert.ok(broetryScore(checklist).score < 2, 'short emoji checklist should score < 2');
  assert.equal(evaluatePost({ author: 'A', text: checklist }, S({ aiSlopThreshold: 2 })).action, 'keep');
});

test('genuine broetry still reaches the default threshold', () => {
  const broetry = [
    'I failed my first startup.',
    'It hurt.',
    'But here is what I learned.',
    'Read that again.',
    '🚀 Resilience.',
    '🔥 Focus.',
    '💯 Grit.',
    'Unpopular opinion: never give up.',
  ].join('\n');
  assert.ok(broetryScore(broetry).score >= DEFAULT_SETTINGS.aiSlopThreshold);
});

// --- Tech-only (allow-only) mode ---
test('tech-only mode keeps on-topic posts and collapses off-topic ones', () => {
  const on = S({ allowOnlyMode: true, mode: 'collapse' });
  // on-topic (matches a default allowTopic) -> keep
  assert.equal(
    evaluatePost({ author: 'X', text: 'Deep dive into Kubernetes autoscaling internals.' }, on).action,
    'keep'
  );
  // off-topic clean post -> collapsed as off-topic
  const d = evaluatePost({ author: 'X', text: 'My cousin got married this weekend, so happy!' }, on);
  assert.equal(d.action, 'collapse');
  assert.equal(d.category, 'off-topic');
});

test('tech-only mode keeps posts from trusted authors regardless of topic', () => {
  const d = evaluatePost(
    { author: 'Linus Torvalds', text: 'A totally off-topic personal update.' },
    S({ allowOnlyMode: true, allowAuthors: ['Linus Torvalds'], allowTopics: ['kubernetes'] })
  );
  assert.equal(d.action, 'keep');
  assert.ok(/trusted author/.test(d.reason));
});

test('tech-only mode still lets block rules win first (an on-topic AD is still hidden)', () => {
  const d = evaluatePost(
    { author: 'AdCo', text: 'Our Kubernetes platform is amazing', isPromoted: true },
    S({ allowOnlyMode: true })
  );
  assert.equal(d.category, 'promoted'); // not kept just because it says "kubernetes"
});

test('tech-only mode is a no-op when both allow-lists are empty (never blanks the feed)', () => {
  const d = evaluatePost(
    { author: 'X', text: 'Some random off-topic post.' },
    S({ allowOnlyMode: true, allowTopics: [], allowAuthors: [] })
  );
  assert.equal(d.action, 'keep');
});

// --- Regression: keyword matching tolerates common plural / verb inflections ---
test('keyword matches common inflections but not unrelated derivations', () => {
  assert.equal(containsKeyword('healthy relationships matter', 'relationship'), true);
  assert.equal(containsKeyword('modern situationships', 'situationship'), true);
  assert.equal(containsKeyword('rise and grind', 'grind'), true);
  // must NOT over-match an unrelated word that merely starts with the keyword
  assert.equal(containsKeyword('a coffee grinder', 'grind'), false);
});
