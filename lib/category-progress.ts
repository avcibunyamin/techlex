export const CATEGORY_MASTERED_MIN_BOX = 4;

export interface CategoryProgressSource {
  id: string;
}

export interface CategoryTermRef {
  id: string;
  tags: readonly string[];
}

export interface CategoryTermProgress {
  box: number;
  timesSeen: number;
}

export type CategoryProgressItem<C extends CategoryProgressSource = CategoryProgressSource> = C & {
  seen: number;
  mastered: number;
  total: number;
};

/** Compute seen, mastered, and total counts per category, keeping only categories with at least one seen term. */
export function computeCategoryProgress<C extends CategoryProgressSource>(
  categories: readonly C[],
  terms: readonly CategoryTermRef[],
  progress: Readonly<Record<string, CategoryTermProgress | undefined>>
): CategoryProgressItem<C>[] {
  const result: CategoryProgressItem<C>[] = [];

  for (const cat of categories) {
    let total = 0;
    let seen = 0;
    let mastered = 0;

    for (const term of terms) {
      if (!term.tags.includes(cat.id)) continue;
      total += 1;
      const p = progress[term.id];
      if (p && p.timesSeen > 0) {
        seen += 1;
        if (p.box >= CATEGORY_MASTERED_MIN_BOX) {
          mastered += 1;
        }
      }
    }

    if (seen > 0) {
      result.push({ ...cat, seen, mastered, total });
    }
  }

  return result;
}
