export function pageFromOffset(offsetX: number, width: number, total: number): number {
  const safeTotal = Number.isFinite(total) ? Math.floor(total) : 0;
  if (safeTotal <= 1 || !Number.isFinite(width) || width <= 0 || !Number.isFinite(offsetX)) {
    return 0;
  }
  const raw = Math.round(offsetX / width);
  if (raw <= 0) return 0;
  if (raw >= safeTotal - 1) return safeTotal - 1;
  return raw;
}

export function offsetForPage(page: number, width: number, total: number): number {
  const safeTotal = Number.isFinite(total) ? Math.floor(total) : 0;
  if (safeTotal <= 1 || !Number.isFinite(width) || width <= 0 || !Number.isFinite(page)) {
    return 0;
  }
  const clampedPage = Math.min(safeTotal - 1, Math.max(0, Math.floor(page)));
  return clampedPage * width;
}
