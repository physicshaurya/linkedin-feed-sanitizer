/*
 * Plain-node unit tests for the pure decision engine. No browser needed.
 * Run: node --test test/engine.test.mjs   (Node 18+)
 */
import { test } from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const { DEFAULT_SETTINGS } = require('../src/rules.js');
const { evaluatePost, broetryScore } = require('../src/sanitizer.js');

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

test('respects global disable', () => {
  const d = evaluatePost({ author: 'A', text: 'hustle', isPromoted: true }, S({ enabled: false }));
  assert.equal(d.action, 'keep');
});

test('collapse mode yields collapse action', () => {
  const d = evaluatePost({ author: 'A', text: 'hustle grind', isPromoted: true }, S({ mode: 'collapse' }));
  assert.equal(d.action, 'collapse');
});
