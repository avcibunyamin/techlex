// Run: npx tsx lib/word-data.check.ts
// Checks over the shipped words and categories.
import assert from 'node:assert';

import { categories } from '../data/categories';
import { computeCategoryNodeStats, type CategoryTreeNode } from './category-quiz';
import type { Term } from '../types';
import cybersecurity from '../data/terms/cybersecurity.json';
import softwareDev from '../data/terms/software-dev.json';
import aiMl from '../data/terms/ai-ml.json';
import networking from '../data/terms/networking.json';
import designUx from '../data/terms/design-ux.json';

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
// "General Terms" has no words yet; which ones belong there is the owner's call.
assert.deepStrictEqual(empty, ['cybersecurity-general'], 'categories without words');

console.log('word-data ok');
