/// <reference types="node" />
// Run: npx tsx lib/not-found-page.check.ts
// The unknown-address page speaks the interface language and follows the theme.

import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../app/+not-found.tsx', import.meta.url), 'utf8');
for (const key of ['title', 'goHome']) {
  assert.ok(source.includes(`tr('pageNotFound.${key}')`), `page shows pageNotFound.${key}`);
  for (const locale of ['tr', 'en', 'de', 'es', 'fr', 'pt', 'ru', 'ar', 'ja', 'ko']) {
    const json = JSON.parse(fs.readFileSync(new URL(`./i18n/locales/${locale}.json`, import.meta.url), 'utf8'));
    assert.ok(json.pageNotFound?.[key], `${locale} has pageNotFound.${key}`);
  }
}
assert.ok(source.includes('backgroundColor: t.bg') && source.includes('color: t.text'), 'page uses theme colors');

console.log('not-found-page.check ok');
