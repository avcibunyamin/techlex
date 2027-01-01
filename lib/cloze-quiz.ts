// Pure helpers for the cloze (fill-the-blank) quiz mode.
// No React/store imports, so it can be checked with `npx tsx lib/cloze-quiz.check.ts`.

export const CLOZE_BLANK = '_____';
export const CLOZE_DISTRACTOR_COUNT = 3;

/** Minimal shape needed to build a multiple-choice question (cloze and listen modes). */
export interface ChoiceTerm {
  id: string;
  term: string;
  pos?: string;
}

export interface ClozeTerm extends ChoiceTerm {
  translations: { en: { example: string } };
}

export interface ChoiceOptions {
  options: ClozeOption[];
  correctIndex: number;
}

export interface ClozeMask {
  masked: string;
  /** Surface form of the first match as written in the sentence, e.g. "Invoices". */
  answerForm: string;
}

export interface ClozeOption {
  id: string;
  term: string;
}

export interface ClozeQuestion {
  termId: string;
  masked: string;
  answerForm: string;
  options: ClozeOption[];
  correctIndex: number;
}

const VOWELS = 'aeiou';

// Lowercases one UTF-16 unit without changing the string length.
function normalizeUnit(unit: string): string {
  if (unit === '’' || unit === '‘') return "'";
  if (unit === 'İ' || unit === 'I') return 'i';
  const lower = unit.toLowerCase();
  return lower.length === 1 ? lower : unit;
}

function normalize(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) out += normalizeUnit(text[i]);
  return out;
}

function isLetter(unit: string | undefined): boolean {
  if (!unit) return false;
  return unit.toLowerCase() !== unit.toUpperCase();
}

function isDigit(unit: string | undefined): boolean {
  return unit !== undefined && unit >= '0' && unit <= '9';
}

function isAlphaNum(unit: string | undefined): boolean {
  return isDigit(unit) || isLetter(unit);
}

function isApostrophe(unit: string | undefined): boolean {
  return unit === "'" || unit === '’' || unit === '‘';
}

// Keep 's contractions (e.g. "it's") intra-word, unlike possessive nouns ("beneficiary's").
const APOSTROPHE_S_CONTRACTIONS = new Set([
  'it', 'he', 'she', 'that', 'there', 'here', 'what', 'who', 'where', 'when', 'why', 'how', 'let',
]);

function isLeadingBoundary(sentence: string, start: number): boolean {
  const prev = sentence[start - 1];
  if (!prev) return true;
  if (isAlphaNum(prev)) return false;
  // Opening single quote before the term is a boundary when not preceded by a letter/digit
  // (so `'cheers'` matches, while `t` inside `don't` does not).
  if (isApostrophe(prev)) return !isAlphaNum(sentence[start - 2]);
  return true;
}

function isTrailingBoundary(sentence: string, end: number, matchedForm: string): boolean {
  const next = sentence[end];
  if (!next) return true;
  if (isApostrophe(next)) {
    const afterNext = sentence[end + 1];
    // Closing single quote or plural possessive apostrophe (e.g. `'cheers'`, `recipients' `, `boss' `).
    if (!isAlphaNum(afterNext)) return true;
    // Possessive `'s` / `’s` (not followed by a letter/digit), except `'s` contractions (`it's`).
    if (
      (next === "'" || next === '’') &&
      normalizeUnit(afterNext) === 's' &&
      !isAlphaNum(sentence[end + 2]) &&
      !APOSTROPHE_S_CONTRACTIONS.has(matchedForm)
    ) {
      return true;
    }
    return false;
  }
  return !isAlphaNum(next);
}

// Ordered longest-first so prefixed verbs derive irregular forms from their root verb.
const VERB_PREFIXES: readonly string[] = [
  'counter', 'under', 'inter', 'over', 'fore', 'with', 'back', 'down',
  'mis', 'out', 'pre', 'sub', 'for', 're', 'un', 'up', 'be',
];

// 98 common irregular verbs (base → irregular past/participle forms).
const IRREGULAR_VERBS: ReadonlyMap<string, readonly string[]> = new Map([
  ['arise', ['arose', 'arisen']],
  ['bear', ['bore', 'borne', 'born']],
  ['beat', ['beaten']],
  ['begin', ['began', 'begun']],
  ['bend', ['bent']],
  ['bind', ['bound']],
  ['bite', ['bit', 'bitten']],
  ['bleed', ['bled']],
  ['blow', ['blew', 'blown']],
  ['break', ['broke', 'broken']],
  ['bring', ['brought']],
  ['build', ['built']],
  ['buy', ['bought']],
  ['catch', ['caught']],
  ['choose', ['chose', 'chosen']],
  ['come', ['came']],
  ['deal', ['dealt']],
  ['dig', ['dug']],
  ['do', ['did', 'done']],
  ['draw', ['drew', 'drawn']],
  ['drink', ['drank', 'drunk']],
  ['drive', ['drove', 'driven']],
  ['eat', ['ate', 'eaten']],
  ['fall', ['fell', 'fallen']],
  ['feed', ['fed']],
  ['feel', ['felt']],
  ['fight', ['fought']],
  ['find', ['found']],
  ['flee', ['fled']],
  ['fly', ['flew', 'flown']],
  ['forbid', ['forbade', 'forbidden']],
  ['freeze', ['froze', 'frozen']],
  ['get', ['got', 'gotten']],
  ['give', ['gave', 'given']],
  ['go', ['went', 'gone']],
  ['grind', ['ground']],
  ['grow', ['grew', 'grown']],
  ['hang', ['hung']],
  ['have', ['had', 'has']],
  ['hear', ['heard']],
  ['hide', ['hid', 'hidden']],
  ['hold', ['held']],
  ['keep', ['kept']],
  ['know', ['knew', 'known']],
  ['lay', ['laid']],
  ['lead', ['led']],
  ['leave', ['left']],
  ['lend', ['lent']],
  ['lie', ['lay', 'lain']],
  ['light', ['lit']],
  ['lose', ['lost']],
  ['make', ['made']],
  ['mean', ['meant']],
  ['meet', ['met']],
  ['pay', ['paid']],
  ['ride', ['rode', 'ridden']],
  ['ring', ['rang', 'rung']],
  ['rise', ['rose', 'risen']],
  ['run', ['ran']],
  ['say', ['said']],
  ['see', ['saw', 'seen']],
  ['seek', ['sought']],
  ['sell', ['sold']],
  ['send', ['sent']],
  ['shake', ['shook', 'shaken']],
  ['shine', ['shone']],
  ['shoot', ['shot']],
  ['show', ['shown']],
  ['shrink', ['shrank', 'shrunk']],
  ['sing', ['sang', 'sung']],
  ['sink', ['sank', 'sunk']],
  ['sit', ['sat']],
  ['sleep', ['slept']],
  ['slide', ['slid']],
  ['speak', ['spoke', 'spoken']],
  ['spend', ['spent']],
  ['spin', ['spun']],
  ['stand', ['stood']],
  ['steal', ['stole', 'stolen']],
  ['stick', ['stuck']],
  ['strike', ['struck']],
  ['swear', ['swore', 'sworn']],
  ['sweep', ['swept']],
  ['swim', ['swam', 'swum']],
  ['swing', ['swung']],
  ['take', ['took', 'taken']],
  ['teach', ['taught']],
  ['tear', ['tore', 'torn']],
  ['tell', ['told']],
  ['think', ['thought']],
  ['throw', ['threw', 'thrown']],
  ['understand', ['understood']],
  ['wake', ['woke', 'woken']],
  ['wear', ['wore', 'worn']],
  ['weave', ['wove', 'woven']],
  ['win', ['won']],
  ['wind', ['wound']],
  ['write', ['wrote', 'written']],
]);

// Explicit -fe and common irregular plurals (avoids blanket -fe → -ves turning "safe" into "saves").
const IRREGULAR_PLURALS: ReadonlyMap<string, readonly string[]> = new Map([
  ['knife', ['knives']],
  ['life', ['lives']],
  ['wife', ['wives']],
  ['child', ['children']],
  ['foot', ['feet']],
  ['tooth', ['teeth']],
  ['man', ['men']],
  ['woman', ['women']],
  ['mouse', ['mice']],
  ['person', ['people']],
  ['datum', ['data']],
  ['medium', ['media']],
  ['criterion', ['criteria']],
  ['phenomenon', ['phenomena']],
  ['index', ['indices']],
  ['appendix', ['appendices']],
  ['matrix', ['matrices']],
]);

function addIrregularForms(w: string, forms: Set<string>): void {
  const directVerb = IRREGULAR_VERBS.get(w);
  if (directVerb) {
    for (const form of directVerb) forms.add(form);
  } else {
    for (const prefix of VERB_PREFIXES) {
      if (w.length > prefix.length + 1 && w.startsWith(prefix)) {
        const rootForms = IRREGULAR_VERBS.get(w.slice(prefix.length));
        if (rootForms) {
          for (const form of rootForms) forms.add(`${prefix}${form}`);
          break;
        }
      }
    }
  }

  const pluralForms = IRREGULAR_PLURALS.get(w);
  if (pluralForms) {
    for (const form of pluralForms) forms.add(form);
  }

  if (w.length >= 5 && w.endsWith('us') && w !== 'minus') {
    forms.add(`${w.slice(0, -2)}i`);
  } else if (w.length >= 4 && w.endsWith('is')) {
    forms.add(`${w.slice(0, -2)}es`);
  } else if (w.length >= 3 && w.endsWith('f') && !w.endsWith('ff')) {
    forms.add(`${w.slice(0, -1)}ves`);
  }
}

function inflectWord(word: string, minLength: number): string[] {
  const w = normalize(word.trim());
  const forms = new Set<string>([w]);
  // Very short or non-ASCII words are matched only in their base form to avoid false hits ("be" → "bed").
  if (w.length < minLength || !/^[a-z]+$/.test(w)) return [...forms];

  const last = w[w.length - 1];
  const prev = w[w.length - 2];

  if (/(s|x|z|ch|sh)$/.test(w)) forms.add(`${w}es`);
  else forms.add(`${w}s`);
  if (last === 'o') forms.add(`${w}es`);

  if (last === 'y' && !VOWELS.includes(prev)) {
    const stem = w.slice(0, -1);
    forms.add(`${stem}ies`);
    forms.add(`${stem}ied`);
    forms.add(`${stem}ier`);
    forms.add(`${stem}iest`);
    forms.add(`${w}ing`);
  } else if (last === 'e') {
    forms.add(`${w}d`);
    if (w.endsWith('ie')) forms.add(`${w.slice(0, -2)}ying`);
    else if (w.endsWith('ee')) forms.add(`${w}ing`);
    else forms.add(`${w.slice(0, -1)}ing`);
  } else {
    forms.add(`${w}ed`);
    forms.add(`${w}ing`);
    // Consonant-vowel-consonant ending: stop → stopped, stopping; "qu" counts as a consonant onset.
    const beforePrev = w[w.length - 3];
    const isConsonantBeforeVowel =
      beforePrev !== undefined &&
      (!VOWELS.includes(beforePrev) || (beforePrev === 'u' && w[w.length - 4] === 'q'));
    if (!VOWELS.includes(last) && !'wxy'.includes(last) && VOWELS.includes(prev) && isConsonantBeforeVowel) {
      forms.add(`${w}${last}ed`);
      forms.add(`${w}${last}ing`);
      if (last === 'z' || last === 's') forms.add(`${w}${last}es`);
    }
  }
  addIrregularForms(w, forms);
  return [...forms];
}

/**
 * Base form plus regular inflections (s/es/ies, d/ed/ied, ier/iest, ing, e-drop, CVC doubling),
 * common irregular verbs (including prefixed roots), and irregular/-us/-is/-f plurals.
 */
export function inflectedForms(word: string): string[] {
  return inflectWord(word, 3);
}

/** Forms of a (possibly multi-word or hyphenated) term; only the last part is inflected. */
export function termForms(term: string): string[] {
  const words = normalize(term.trim()).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const head = words.slice(0, -1).join(' ');
  const lastWord = words[words.length - 1];
  const hyphenIdx = lastWord.lastIndexOf('-');
  const lastWordForms =
    hyphenIdx > 0 && hyphenIdx < lastWord.length - 1
      ? inflectWord(lastWord.slice(hyphenIdx + 1), 2).map(
          (form) => `${lastWord.slice(0, hyphenIdx)}-${form}`,
        )
      : inflectedForms(lastWord);
  return lastWordForms
    .map((form) => (head ? `${head} ${form}` : form))
    .sort((a, b) => b.length - a.length);
}

const ABBREVIATION = /^(?=(?:.*[A-Z0-9]){2})[A-Za-z0-9]+$/;

/**
 * The names inside a card's name: both of "CNN (Convolutional Neural Network)", the first of "Plugin (Figma)",
 * each of "TLS/SSL", and "line-height" for "Line Height".
 */
function namesWithin(term: string): string[] {
  const noted = /^(.+?)\s*\(([^()]+)\)$/.exec(term.trim());
  // one of the two is short for the other; "(Figma)", "(DNS)" only say where the word belongs
  const named = !noted ? [term] : ABBREVIATION.test(noted[1]) !== ABBREVIATION.test(noted[2]) ? [noted[1], noted[2]] : [noted[1]];
  const names = named.flatMap((name) => {
    const parts = name.split(/\s*\/\s*/);
    return parts.every((part) => part.length > 1) ? parts : [name];
  });
  return names.flatMap((name) => (/\s/.test(name) ? [name, name.replace(/\s+/g, '-')] : [name]));
}

/**
 * Replaces every occurrence of the term (or a simple inflected form) in the sentence with
 * CLOZE_BLANK. Case-insensitive and word-boundary aware ("cat" does not match "category").
 * When the full name does not occur, the names within it are tried. Returns null when none occurs.
 */
export function maskTermInSentence(sentence: string, term: string): ClozeMask | null {
  if (!sentence || !term.trim()) return null;
  return maskForms(sentence, termForms(term))
    ?? maskForms(sentence, namesWithin(term).flatMap(termForms).sort((a, b) => b.length - a.length));
}

function maskForms(sentence: string, forms: readonly string[]): ClozeMask | null {
  const lower = normalize(sentence);

  let masked = '';
  let answerForm: string | null = null;
  let i = 0;
  while (i < sentence.length) {
    let matched = '';
    if (isLeadingBoundary(sentence, i)) {
      for (const form of forms) {
        if (
          lower.startsWith(form, i) &&
          isTrailingBoundary(sentence, i + form.length, form)
        ) {
          matched = form;
          break;
        }
      }
    }
    if (matched) {
      if (answerForm === null) answerForm = sentence.slice(i, i + matched.length);
      masked += CLOZE_BLANK;
      i += matched.length;
    } else {
      masked += sentence[i];
      i += 1;
    }
  }
  return answerForm === null ? null : { masked, answerForm };
}

/** Deterministic PRNG (mulberry32) returning floats in [0, 1). */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Builds 4 shuffled options: the target plus 3 distractors.
 * Distractors come only from `packTerms` (the target's own pack), have distinct spellings,
 * and prefer the target's part of speech. Returns null when the pack has fewer than 3
 * usable distractors.
 */
export function buildChoiceOptions(
  target: ChoiceTerm,
  packTerms: readonly ChoiceTerm[],
  seed: number,
): ChoiceOptions | null {
  const targetKey = normalize(target.term.trim());
  if (!targetKey) return null;
  const seenKeys = new Set<string>([targetKey]);
  const seenIds = new Set<string>([target.id]);
  const candidates: ChoiceTerm[] = [];
  for (const t of packTerms) {
    const key = normalize(t.term.trim());
    if (!t.id || seenIds.has(t.id) || !key || seenKeys.has(key)) continue;
    seenIds.add(t.id);
    seenKeys.add(key);
    candidates.push(t);
  }
  if (candidates.length < CLOZE_DISTRACTOR_COUNT) return null;

  const rng = createRng(seed);
  const shuffled = seededShuffle(candidates, rng);
  const samePos = target.pos ? shuffled.filter((t) => t.pos === target.pos) : [];
  const samePosIds = new Set(samePos.map((t) => t.id));
  const distractors = [...samePos, ...shuffled.filter((t) => !samePosIds.has(t.id))]
    .slice(0, CLOZE_DISTRACTOR_COUNT);

  const options = seededShuffle([target, ...distractors], rng)
    .map((t): ClozeOption => ({ id: t.id, term: t.term }));
  return { options, correctIndex: options.findIndex((o) => o.id === target.id) };
}

/**
 * Builds a 4-option cloze question from the term's English example (options from
 * `buildChoiceOptions`). Returns null when the example does not contain the term or the
 * pack has fewer than 3 usable distractors.
 */
export function buildClozeQuestion(
  target: ClozeTerm,
  packTerms: readonly ClozeTerm[],
  seed: number,
): ClozeQuestion | null {
  const mask = maskTermInSentence(target.translations?.en?.example ?? '', target.term);
  if (!mask) return null;
  // "She ___ the ball" asks for "shoot", but the pack's own "shot" would fit the blank as well.
  const answerKey = normalize(mask.answerForm);
  const choice = buildChoiceOptions(target, packTerms.filter((t) => normalize(t.term.trim()) !== answerKey), seed);
  if (!choice) return null;
  return { termId: target.id, masked: mask.masked, answerForm: mask.answerForm, ...choice };
}
