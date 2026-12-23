// Run: npx tsx lib/locale.check.ts
// Checks over the ten interface languages.
import assert from 'node:assert';

import tr from './i18n/locales/tr.json';
import en from './i18n/locales/en.json';
import es from './i18n/locales/es.json';
import fr from './i18n/locales/fr.json';
import pt from './i18n/locales/pt.json';
import ru from './i18n/locales/ru.json';
import ar from './i18n/locales/ar.json';
import ja from './i18n/locales/ja.json';
import ko from './i18n/locales/ko.json';

// The paywall's sync feature was left in English.
for (const [lang, locale] of Object.entries({ tr, es, fr, pt, ru, ar, ja, ko })) {
  for (const value of [locale.paywall.features.cloudSync, locale.energyModal.cloudSync]) {
    assert.notStrictEqual(value.toLowerCase(), en.energyModal.cloudSync.toLowerCase(), `${lang}: cloudSync is English`);
  }
}

console.log('locale ok');
