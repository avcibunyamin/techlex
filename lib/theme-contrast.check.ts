import assert from 'node:assert';
import { colors } from '../constants/theme';

/** WCAG contrast of two #RRGGBB colors. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

assert.ok(contrast('#000000', '#FFFFFF') > 20.9, 'black on white');

for (const [theme, t] of Object.entries({ light: colors.light, dark: colors.dark })) {
  for (const text of ['text', 'textSecondary', 'textTertiary', 'warningText', 'successText', 'dangerText'] as const) {
    for (const page of ['bg', 'bgElevated'] as const) {
      const ratio = contrast(t[text], t[page]);
      assert.ok(ratio >= 4.5, `${theme}.${text} on ${page} is ${ratio.toFixed(2)}:1, needs 4.5:1`);
    }
  }
}
// The due-count badge writes dark text on the yellow fill in both themes.
assert.ok(contrast(colors.light.text, colors.warning) >= 4.5, 'badge text on the warning fill');

console.log('theme-contrast: ok');
