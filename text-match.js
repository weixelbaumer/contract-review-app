(function () {
  'use strict';

  // Finds a clause in the text of a PDF page. No DOM code here (tested in tests/text-match.test.mjs).
  // PDF text arrives in small items with unpredictable spaces, line breaks and hyphens, so only
  // letters and digits are compared, and every compared character remembers where it came from.

  const NON_ALPHANUMERIC = /[^\p{L}\p{N}]/gu;
  const MIN_FALLBACK_WORDS = 5;

  function normalize(text) {
    return String(text || '').normalize('NFKD').toLowerCase().replace(NON_ALPHANUMERIC, '');
  }

  /**
   * @param {string[]} items text items of one page, in reading order
   * @returns {{text: string, source: Array<{item: number, from: number, to: number}>, wordStart: boolean[]}}
   */
  function buildIndex(items) {
    let text = '';
    const source = [];
    const wordStart = [];
    items.forEach((str, item) => {
      let atBoundary = true; // an item edge may or may not be a word edge, so it is accepted as one
      let from = 0;
      for (const char of str) {
        const to = from + char.length;
        const clean = normalize(char);
        for (let i = 0; i < clean.length; i += 1) {
          text += clean[i];
          source.push({ item, from, to });
          wordStart.push(atBoundary && i === 0);
        }
        // A combining accent belongs to the letter before it and does not end the word.
        if (clean || !/\p{M}/u.test(char)) atBoundary = !clean;
        from = to;
      }
    });
    return { text, source, wordStart };
  }

  /** Every occurrence, also inside words (used by the text search box). */
  function findAll(index, query) {
    const needle = normalize(query);
    const matches = [];
    if (!needle) return matches;
    let start = index.text.indexOf(needle);
    while (start !== -1) {
      matches.push({ start, end: start + needle.length });
      start = index.text.indexOf(needle, start + needle.length);
    }
    return matches;
  }

  /** First occurrence that starts and ends at a word edge, or null. */
  function findPhrase(index, phrase) {
    const needle = normalize(phrase);
    if (!needle) return null;
    let start = index.text.indexOf(needle);
    while (start !== -1) {
      const end = start + needle.length;
      if (index.wordStart[start] && (end === index.text.length || index.wordStart[end])) return { start, end };
      start = index.text.indexOf(needle, start + 1);
    }
    return null;
  }

  /** Longest run of consecutive words of the phrase found on the page (at least 5 words), or null. */
  function findLongest(index, phrase) {
    const words = String(phrase || '').split(/\s+/).filter((word) => normalize(word));
    let best = null;
    let size = MIN_FALLBACK_WORDS;
    for (let i = 0; i + size <= words.length; i += 1) {
      let match = findPhrase(index, words.slice(i, i + size).join(' '));
      while (match) {
        best = match;
        size += 1; // from now on only a longer run is interesting
        match = i + size <= words.length ? findPhrase(index, words.slice(i, i + size).join(' ')) : null;
      }
    }
    return best;
  }

  /** Character ranges per text item, so the viewer can mark them. */
  function toRanges(index, match) {
    const ranges = [];
    for (let i = match.start; i < match.end; i += 1) {
      const { item, from, to } = index.source[i];
      const last = ranges[ranges.length - 1];
      if (last && last.item === item) last.to = to;
      else ranges.push({ item, from, to });
    }
    return ranges;
  }

  window.TextMatch = Object.freeze({ buildIndex, findAll, findPhrase, findLongest, toRanges });
})();
