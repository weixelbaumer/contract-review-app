// Run with: node --test tests/*.test.mjs (Node built-ins only, nothing to install).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sandbox = { window: {} };
vm.runInNewContext(readFileSync(new URL('../text-match.js', import.meta.url), 'utf8'), sandbox);
const { buildIndex, findAll, findPhrase, findLongest, toRanges } = sandbox.window.TextMatch;

/** The original text covered by a match, item by item. */
const covered = (items, index, match) =>
  Array.from(toRanges(index, match), (r) => items[r.item].slice(r.from, r.to));

test('ignores case, whitespace and line breaks between text items', () => {
  const items = ['Either party may  TERMINATE', 'this Agreement.'];
  const index = buildIndex(items);
  const match = findPhrase(index, 'may terminate this agreement');
  assert.deepEqual(covered(items, index, match), ['may  TERMINATE', 'this Agreement']);
});

test('matches words hyphenated across lines, ligatures and accents', () => {
  const index = buildIndex(['confi-', 'dential of\uFB01ce in Zu\u0308rich']);
  assert.ok(findPhrase(index, 'confidential office'));
  assert.ok(findPhrase(index, 'Z\u00FCrich'));
});

test('phrases only match whole words, search matches inside words', () => {
  const index = buildIndex(['We determine the terms.']);
  assert.equal(findPhrase(index, 'term'), null);
  assert.equal(findAll(index, 'term').length, 2);
});

test('falls back to the longest matching phrase, but not to a trivial one', () => {
  const items = ['The invoice is payable within thirty days of receipt by Customer.'];
  const index = buildIndex(items);
  const match = findLongest(index, 'Fees are payable within thirty days of receipt, unless disputed');
  assert.deepEqual(covered(items, index, match), ['payable within thirty days of receipt']);
  assert.equal(findLongest(index, 'some other text of receipt entirely'), null);
});

test('empty and punctuation-only queries match nothing', () => {
  const index = buildIndex(['Some text.']);
  assert.equal(findAll(index, ' . ').length, 0);
  assert.equal(findPhrase(index, ''), null);
  assert.equal(findLongest(index, ''), null);
});
