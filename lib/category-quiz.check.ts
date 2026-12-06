import {
  CATEGORY_LEARNED_MIN_BOX,
  CATEGORY_QUIZ_MIN_READY,
  computeCategoryNodeStats,
  evaluateCategoryQuizSelection,
  type CategoryTreeNode,
  type CategoryQuizTermRef,
  type CategoryQuizProgress,
} from './category-quiz';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

// 1. Empty selection returns noSelection while computeCategoryNodeStats still computes counts.
{
  const tree: CategoryTreeNode[] = [
    { id: 'ai-ml', subcategories: [{ id: 'machine-learning' }] },
    { id: 'cloud' },
  ];
  const terms: CategoryQuizTermRef[] = [
    { id: 't1', tags: ['machine-learning'] },
    { id: 't2', tags: ['cloud'] },
  ];
  const progress: Record<string, CategoryQuizProgress> = {
    t1: { box: 3, timesSeen: 2 },
  };

  const summary = evaluateCategoryQuizSelection([], tree, terms, progress);
  assert(summary.termIds.length === 0, 'empty selection must yield 0 termIds');
  assert(summary.readyCount === 0, 'empty selection must yield 0 readyCount');
  assert(!summary.canStartQuiz, 'empty selection cannot start quiz');
  assert(summary.disabledReason === 'noSelection', 'empty selection reason must be noSelection');

  const stats = computeCategoryNodeStats(tree, terms, progress);
  assert(stats['machine-learning'].learned === 1 && stats['machine-learning'].total === 1, 'leaf stats mismatch');
  assert(stats['ai-ml'].learned === 1 && stats['ai-ml'].total === 1, 'parent stats mismatch');
  assert(stats['cloud'].learned === 0 && stats['cloud'].total === 1, 'cloud stats mismatch');
}

// 2. Below threshold (< MIN_SCOPED_QUIZ_SIZE, 3 ready out of 5 terms): disabled with notEnoughReady.
{
  assert(CATEGORY_QUIZ_MIN_READY === 4, 'default threshold should be 4');
  const tree: CategoryTreeNode[] = [{ id: 'frontend' }];
  const terms: CategoryQuizTermRef[] = [
    { id: 'f1', tags: ['frontend'] },
    { id: 'f2', tags: ['frontend'] },
    { id: 'f3', tags: ['frontend'] },
    { id: 'f4', tags: ['frontend'] },
    { id: 'f5', tags: ['frontend'] },
  ];
  const progress: Record<string, CategoryQuizProgress> = {
    f1: { box: 1 },
    f2: { box: 2 },
    f3: { box: 4 },
  };

  const summary = evaluateCategoryQuizSelection(['frontend'], tree, terms, progress);
  assert(summary.totalCount === 5, 'totalCount should be 5');
  assert(summary.readyCount === 3, 'readyCount should be 3');
  assert(!summary.canStartQuiz, 'below threshold should disable quiz');
  assert(summary.disabledReason === 'notEnoughReady', 'below threshold reason must be notEnoughReady');
}

// 3. At threshold (exact 4 ready, including box-1 struggling word; learned counts box >= 3).
{
  const tree: CategoryTreeNode[] = [{ id: 'backend' }];
  const terms: CategoryQuizTermRef[] = [
    { id: 'b1', tags: ['backend'] },
    { id: 'b2', tags: ['backend'] },
    { id: 'b3', tags: ['backend'] },
    { id: 'b4', tags: ['backend'] },
    { id: 'b5', tags: ['backend'] },
  ];
  const progress: Record<string, CategoryQuizProgress> = {
    b1: { box: 1 },
    b2: { box: CATEGORY_LEARNED_MIN_BOX - 1 },
    b3: { box: CATEGORY_LEARNED_MIN_BOX },
    b4: { box: 5 },
  };

  const summary = evaluateCategoryQuizSelection(['backend'], tree, terms, progress);
  assert(summary.readyCount === 4, 'readyCount should be 4 including box 1 & 2');
  assert(summary.canStartQuiz, 'exact threshold should enable quiz');
  assert(summary.disabledReason === null, 'enabled quiz should have null disabledReason');

  const stats = computeCategoryNodeStats(tree, terms, progress);
  assert(stats['backend'].learned === 2 && stats['backend'].total === 5, 'learned counts only box >= 3');
}

// 4. Above threshold across multiple categories (5 ready) deduplicates shared terms.
{
  const tree: CategoryTreeNode[] = [{ id: 'devops' }, { id: 'cloud' }];
  const terms: CategoryQuizTermRef[] = [
    { id: 'd1', tags: ['devops'] },
    { id: 'd2', tags: ['devops', 'cloud'] },
    { id: 'd3', tags: ['devops'] },
    { id: 'c1', tags: ['cloud'] },
    { id: 'c2', tags: ['cloud'] },
  ];
  const progress: Record<string, CategoryQuizProgress> = {
    d1: { box: 3 },
    d2: { box: 2 },
    d3: { box: 4 },
    c1: { box: 1 },
    c2: { box: 5 },
  };

  const summary = evaluateCategoryQuizSelection(['devops', 'cloud'], tree, terms, progress);
  assert(summary.termIds.length === 5, 'shared term d2 must be deduplicated');
  assert(summary.readyCount === 5, 'readyCount should be 5');
  assert(summary.canStartQuiz, 'above threshold should enable quiz');
  assert(summary.disabledReason === null, 'disabledReason must be null');
}

// 5. Subcategories (3-level tree): selecting mid node includes leaf terms and prevents double counting.
{
  const tree: CategoryTreeNode[] = [
    {
      id: 'cybersecurity',
      subcategories: [
        {
          id: 'blue-team',
          subcategories: [
            { id: 'siem-log-analysis' },
            { id: 'incident-response' },
          ],
        },
        { id: 'cryptography' },
      ],
    },
  ];
  const terms: CategoryQuizTermRef[] = [
    { id: 's1', tags: ['siem-log-analysis', 'blue-team'] },
    { id: 's2', tags: ['siem-log-analysis'] },
    { id: 'i1', tags: ['incident-response'] },
    { id: 'i2', tags: ['incident-response', 'cybersecurity'] },
    { id: 'k1', tags: ['cryptography'] },
  ];
  const progress: Record<string, CategoryQuizProgress> = {
    s1: { box: 3 },
    s2: { box: 1 },
    i1: { box: 4 },
    i2: { box: 2 },
    k1: { box: 5 },
  };

  const blueTeamSummary = evaluateCategoryQuizSelection(['blue-team'], tree, terms, progress);
  assert(blueTeamSummary.termIds.length === 4, 'selecting blue-team must expand to 4 unique terms');
  assert(blueTeamSummary.readyCount === 4, 'selecting blue-team must find 4 ready terms');
  assert(blueTeamSummary.canStartQuiz, 'blue-team selection should enable quiz');

  const stats = computeCategoryNodeStats(tree, terms, progress);
  assert(stats['siem-log-analysis'].learned === 1 && stats['siem-log-analysis'].total === 2, 'siem leaf stats');
  assert(stats['incident-response'].learned === 1 && stats['incident-response'].total === 2, 'ir leaf stats');
  assert(stats['blue-team'].learned === 2 && stats['blue-team'].total === 4, 'blue-team rollup must not double-count s1');
  assert(stats['cybersecurity'].learned === 3 && stats['cybersecurity'].total === 5, 'root rollup must not double-count i2');
}

// 6. Duplicate selection IDs, unknown tag, custom threshold, and input immutability.
{
  const tree: CategoryTreeNode[] = [{ id: 'git' }];
  const terms: CategoryQuizTermRef[] = [
    { id: 'g1', tags: ['git'] },
    { id: 'g2', tags: ['git'] },
  ];
  const progress: Record<string, CategoryQuizProgress> = {
    g1: { box: 3 },
    g2: { box: 4 },
  };

  const treeSnap = JSON.stringify(tree);
  const termsSnap = JSON.stringify(terms);
  const progressSnap = JSON.stringify(progress);

  const dupSummary = evaluateCategoryQuizSelection(['git', 'git'], tree, terms, progress, 2);
  assert(dupSummary.termIds.length === 2 && dupSummary.readyCount === 2, 'duplicate selectedIds must deduplicate');
  assert(dupSummary.canStartQuiz && dupSummary.minRequired === 2, 'custom minRequired=2 should enable quiz');

  const unknownSummary = evaluateCategoryQuizSelection(['unknown-tag'], tree, terms, progress);
  assert(unknownSummary.termIds.length === 0 && !unknownSummary.canStartQuiz, 'unknown tag must not start quiz');
  assert(unknownSummary.disabledReason === 'notEnoughReady', 'unknown non-empty selection reason must be notEnoughReady');

  assert(
    JSON.stringify(tree) === treeSnap &&
      JSON.stringify(terms) === termsSnap &&
      JSON.stringify(progress) === progressSnap,
    'inputs must not be mutated'
  );
}

console.log('category-quiz: 6 checks passed');
