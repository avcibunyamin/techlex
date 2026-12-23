// Run: npx tsx lib/word-data.check.ts
// Checks over the shipped words and categories.
import assert from 'node:assert';

import { categories } from '../data/categories';
import { computeCategoryNodeStats, type CategoryTreeNode } from './category-quiz';
import { BADGES } from '../constants/badges';
import type { Term } from '../types';
import cybersecurity from '../data/terms/cybersecurity.json';
import softwareDev from '../data/terms/software-dev.json';
import aiMl from '../data/terms/ai-ml.json';
import networking from '../data/terms/networking.json';
import designUx from '../data/terms/design-ux.json';
import ngsl1 from '../data/packs/ngsl-1.json';
import ngsl2 from '../data/packs/ngsl-2.json';
import ngsl3 from '../data/packs/ngsl-3.json';
import nawl from '../data/packs/nawl.json';
import bsl1 from '../data/packs/bsl-1.json';
import bsl2 from '../data/packs/bsl-2.json';
import tsl1 from '../data/packs/tsl-1.json';
import tsl2 from '../data/packs/tsl-2.json';

const terms = [...cybersecurity, ...softwareDev, ...aiMl, ...networking, ...designUx] as Term[];

// A category whose words the app has must not be listed as empty.
const stats = computeCategoryNodeStats(categories, terms, {});
const empty: string[] = [];
(function walk(nodes: readonly CategoryTreeNode[]) {
  for (const node of nodes) {
    if (stats[node.id].total === 0) empty.push(node.id);
    walk(node.subcategories ?? []);
  }
})(categories);
// Every category a reader can open lists words; basic security words without a narrower topic belong to "General Terms".
assert.deepStrictEqual(empty, [], 'categories without words');

// A badge that counts reviews of a tag can only be earned if some word carries the tag.
for (const badge of BADGES) {
  const tag = badge.display.tag;
  if (tag) assert(terms.some((t) => t.tags.includes(tag)), `badge ${badge.id} counts a tag no word has: ${tag}`);
}

// The term screen prints `pos` as it is, so each part of speech has one spelling.
const PARTS_OF_SPEECH = new Set([
  'noun', 'verb', 'adjective', 'adverb', 'preposition', 'pronoun', 'determiner',
  'conjunction', 'interjection', 'prefix', 'auxiliary', 'numeral',
]);
const packWords = [ngsl1, ngsl2, ngsl3, nawl, bsl1, bsl2, tsl1, tsl2].flat() as Term[];
const badPos = packWords.filter((w) => !PARTS_OF_SPEECH.has(w.pos ?? ''));
assert.strictEqual(badPos.length, 0, `unknown pos: ${badPos.slice(0, 5).map((w) => `${w.id} ${w.pos}`)}`);

console.log('word-data ok');
