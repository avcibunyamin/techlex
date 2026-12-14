export interface ReviewOrderProgress {
  readonly box: number;
  readonly nextReview: number;
}

function compareFiniteAsc(a: number, b: number): number {
  const na = Number.isFinite(a) ? a : Number.POSITIVE_INFINITY;
  const nb = Number.isFinite(b) ? b : Number.POSITIVE_INFINITY;
  if (na < nb) return -1;
  if (na > nb) return 1;
  return 0;
}

/**
 * Compare two term progress entries for due-review ordering:
 * - Two new terms (`!pa && !pb`) return 0 to preserve pack/list order.
 * - New terms come before seen terms.
 * - Seen terms are ordered by box ascending, then nextReview ascending.
 */
export function compareReviewTerms(
  pa: ReviewOrderProgress | null | undefined,
  pb: ReviewOrderProgress | null | undefined
): number {
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;

  const boxDiff = compareFiniteAsc(pa.box, pb.box);
  if (boxDiff !== 0) return boxDiff;

  return compareFiniteAsc(pa.nextReview, pb.nextReview);
}
