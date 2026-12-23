export function toLocaleUpper(text: string, lang: string): string {
  if (lang !== 'tr') return text.toUpperCase();
  // "Siber Güvenlik (Cybersecurity)": the English term in parentheses keeps its dotless capital I.
  return text
    .split(/(\([^)]*\))/)
    .map((part) => (part.startsWith('(') ? part.toUpperCase() : part.toLocaleUpperCase('tr-TR')))
    .join('');
}

export function shouldMirrorForwardChevron(
  rowDirection: 'row' | 'row-reverse',
  isNativeRTL: boolean
): boolean {
  return (rowDirection === 'row-reverse') !== isNativeRTL;
}

export function clampLevelProgress(currentXp: number, nextLevelXp: number): number {
  if (!Number.isFinite(currentXp) || !Number.isFinite(nextLevelXp) || nextLevelXp <= 0) {
    return 0;
  }
  if (currentXp <= 0) return 0;
  if (currentXp >= nextLevelXp) return 1;
  const ratio = currentXp / nextLevelXp;
  return Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
}
