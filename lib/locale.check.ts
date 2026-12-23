// Run: npx tsx lib/locale.check.ts
// Checks over the ten interface languages.
import assert from 'node:assert';
import { createInstance } from 'i18next';

import tr from './i18n/locales/tr.json';
import en from './i18n/locales/en.json';
import de from './i18n/locales/de.json';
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

// A counted text takes the form its number needs, the way the app asks for it.
const i18n = createInstance();
i18n.init({
  resources: Object.fromEntries(
    Object.entries({ en, de, es, fr, pt, ru, ar }).map(([l, translation]) => [l, { translation }]),
  ),
  lng: 'en',
  initAsync: false,
  interpolation: { escapeValue: false },
});
const counted: [lang: string, key: string, count: number, expected: string][] = [
  ['en', 'packs.resultCount', 1, '1 word'],
  ['en', 'packs.resultCount', 2, '2 words'],
  ['de', 'home.streak', 1, '1 Tag in Folge'],
  ['es', 'home.streak', 1, '1 día seguido'],
  ['fr', 'home.todayNewTerms', 1, '1 nouveau mot'],
  ['pt', 'syncConflict.terms', 1, '1 termo'],
  ['ru', 'syncConflict.terms', 21, '21 термин'],
  ['ru', 'syncConflict.terms', 3, '3 термина'],
  ['ru', 'syncConflict.terms', 5, '5 терминов'],
  ['ru', 'onboarding.subcategories', 3, '3 подкатегории'],
  ['ar', 'home.streak', 2, 'يومان متتاليان'],
  ['ar', 'home.streak', 5, '5 أيام متتالية'],
  ['ar', 'home.streak', 15, '15 يومًا متتاليًا'],
  ['ar', 'quiz.sizeOptionA11y', 10, '10 أسئلة'],
];
for (const [lang, key, count, expected] of counted) {
  assert.strictEqual(i18n.t(key, { lng: lang, count }), expected);
}

// The Leitner box keeps one name inside a language.
for (const [lang, locale, name, other] of [['de', de, /box/i, /fach|^F\{/i], ['ko', ko, /상자/, /박스/]] as const) {
  const { boxLabel } = locale.profile;
  const { boxesLabel, boxShort, filterBox } = locale.packs;
  assert.match(boxLabel, name, lang);
  for (const value of [boxLabel, boxesLabel, boxShort, filterBox]) assert.doesNotMatch(value, other, lang);
}

console.log('locale ok');
