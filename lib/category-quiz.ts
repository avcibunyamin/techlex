export const CATEGORY_LEARNED_MIN_BOX = 3;
export const CATEGORY_QUIZ_MIN_READY = 4;

export interface CategoryTreeNode {
  id: string;
  subcategories?: readonly CategoryTreeNode[];
}

export interface CategoryQuizTermRef {
  id: string;
  tags: readonly string[];
}

export interface CategoryQuizProgress {
  box: number;
  timesSeen?: number;
}

export interface CategoryNodeStats {
  learned: number;
  total: number;
}

export type CategoryQuizDisabledReason = 'noSelection' | 'notEnoughReady' | null;

export interface CategoryQuizSummary {
  termIds: string[];
  readyIds: string[];
  readyCount: number;
  totalCount: number;
  minRequired: number;
  canStartQuiz: boolean;
  disabledReason: CategoryQuizDisabledReason;
}

/**
 * Compute learned (box >= CATEGORY_LEARNED_MIN_BOX) and total term counts for each
 * category node in the tree, aggregating unique terms from all descendants without
 * double-counting multi-tag terms.
 */
export function computeCategoryNodeStats(
  categories: readonly CategoryTreeNode[],
  terms: readonly CategoryQuizTermRef[],
  progress: Readonly<Record<string, CategoryQuizProgress | undefined>>
): Record<string, CategoryNodeStats> {
  const tagToTermIds = new Map<string, Set<string>>();
  for (const term of terms) {
    for (const tag of term.tags) {
      let bucket = tagToTermIds.get(tag);
      if (!bucket) {
        bucket = new Set<string>();
        tagToTermIds.set(tag, bucket);
      }
      bucket.add(term.id);
    }
  }

  const stats: Record<string, CategoryNodeStats> = {};

  function visit(node: CategoryTreeNode): Set<string> {
    const matched = new Set<string>(tagToTermIds.get(node.id) ?? []);
    if (node.subcategories) {
      for (const sub of node.subcategories) {
        const subMatched = visit(sub);
        for (const termId of subMatched) {
          matched.add(termId);
        }
      }
    }

    let learned = 0;
    for (const termId of matched) {
      const entry = progress[termId];
      if (entry !== undefined && entry.box >= CATEGORY_LEARNED_MIN_BOX) {
        learned += 1;
      }
    }

    stats[node.id] = { learned, total: matched.size };
    return matched;
  }

  for (const cat of categories) {
    visit(cat);
  }

  return stats;
}

/** Expand selected category IDs to include all descendant subcategory IDs. */
export function expandCategorySelection(
  selectedIds: readonly string[],
  categories: readonly CategoryTreeNode[]
): Set<string> {
  const nodeById = new Map<string, CategoryTreeNode>();

  function indexNodes(nodes: readonly CategoryTreeNode[]): void {
    for (const node of nodes) {
      nodeById.set(node.id, node);
      if (node.subcategories) {
        indexNodes(node.subcategories);
      }
    }
  }

  indexNodes(categories);

  const expanded = new Set<string>();

  function addWithDescendants(node: CategoryTreeNode): void {
    expanded.add(node.id);
    if (node.subcategories) {
      for (const sub of node.subcategories) {
        addWithDescendants(sub);
      }
    }
  }

  for (const id of selectedIds) {
    expanded.add(id);
    const node = nodeById.get(id);
    if (node) {
      addWithDescendants(node);
    }
  }

  return expanded;
}

/**
 * Collect unique term IDs belonging to the selected categories (and their descendants),
 * preserving the input order of `terms`.
 */
export function collectCategoryTermIds(
  selectedIds: readonly string[],
  categories: readonly CategoryTreeNode[],
  terms: readonly CategoryQuizTermRef[]
): string[] {
  if (selectedIds.length === 0) return [];
  const expanded = expandCategorySelection(selectedIds, categories);
  const seen = new Set<string>();
  const collected: string[] = [];

  for (const term of terms) {
    if (seen.has(term.id)) continue;
    if (term.tags.some((tag) => expanded.has(tag))) {
      seen.add(term.id);
      collected.push(term.id);
    }
  }

  return collected;
}

/**
 * Evaluate whether the currently selected categories have enough seen terms in `progress`
 * to start a scoped quiz. Matches `store.ts` `scopedQuizIds` (any term in `progress` qualifies).
 */
export function evaluateCategoryQuizSelection(
  selectedIds: readonly string[],
  categories: readonly CategoryTreeNode[],
  terms: readonly CategoryQuizTermRef[],
  progress: Readonly<Record<string, CategoryQuizProgress | undefined>>,
  minRequired: number = CATEGORY_QUIZ_MIN_READY
): CategoryQuizSummary {
  const termIds = collectCategoryTermIds(selectedIds, categories, terms);
  const readyIds = termIds.filter((id) => progress[id] !== undefined);
  const readyCount = readyIds.length;
  const totalCount = termIds.length;

  let disabledReason: CategoryQuizDisabledReason = null;
  let canStartQuiz = true;

  if (selectedIds.length === 0) {
    canStartQuiz = false;
    disabledReason = 'noSelection';
  } else if (readyCount < minRequired) {
    canStartQuiz = false;
    disabledReason = 'notEnoughReady';
  }

  return {
    termIds,
    readyIds,
    readyCount,
    totalCount,
    minRequired,
    canStartQuiz,
    disabledReason,
  };
}
