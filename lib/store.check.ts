// Run: npx tsx lib/store.check.ts
// Checks the store's own actions with a movable clock. The native modules it imports are replaced
// first, so the store is required after that instead of with a static import.
import Module from 'node:module';

const stored = new Map<string, string>();
const stubs: Record<string, unknown> = {
  '@react-native-async-storage/async-storage': {
    __esModule: true,
    default: {
      getItem: async (key: string) => stored.get(key) ?? null,
      setItem: async (key: string, value: string) => void stored.set(key, value),
    },
  },
  '@supabase/supabase-js': {},
  'react-native-url-polyfill/auto': {},
};
const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const load = loader._load;
loader._load = (request, ...rest) => stubs[request] ?? load.call(Module, request, ...rest);

let onStorage: (event: { key: string; newValue: string }) => void = () => {};
Object.assign(globalThis, {
  window: { addEventListener: (_type: string, listener: typeof onStorage) => void (onStorage = listener) },
});

let now = 0;
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...args: [] | [number]) {
    super(...((args.length ? args : [now]) as [number]));
  }
  static now() {
    return now;
  }
} as DateConstructor;

const { useAppStore, MAX_ENERGY } = require('./store') as typeof import('./store');

const store = () => useAppStore.getState();
const initial = useAppStore.getInitialState();
const [first, second] = initial.terms.map((term) => term.id);
const at = (day: number, hour: number, minute = 0) => new RealDate(2026, 11, day, hour, minute).getTime();

function fresh(time: number): void {
  now = time;
  useAppStore.setState({ ...initial, lastEnergyRefill: time }, true);
}

/** Swipes like CardDeck and returns its undo. */
function swipe(termId: string): () => void {
  const { progress, streak, longestStreak, lastActiveDate } = store();
  const before = progress[termId] ?? null;
  store().swipeRight(termId);
  return () => store().undoSwipe(termId, 'right', before, false, { streak, longestStreak, lastActiveDate });
}

let passed = 0;
function expectEqual(actual: unknown, expected: unknown, name: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
  passed += 1;
}

// Energy comes back while the deck stays open: 30 cards at 20 seconds each take 10 minutes.
fresh(at(20, 10));
let cards = 0;
while (store().consumeEnergy()) {
  cards += 1;
  now += 20_000;
}
expectEqual(cards, MAX_ENERGY + 2, 'cards before the energy wall at 20 seconds a card');
now += 5 * 60_000;
expectEqual(store().consumeEnergy(), true, 'one more card after five minutes on the same screen');
expectEqual(store().consumeEnergy(), false, 'and only one');

// Undo after midnight takes the swipe back from the day it was counted on.
fresh(at(20, 23, 58));
swipe(first);
const undoLate = swipe(second);
now = at(21, 0, 2);
store().submitQuizResults(1, 4);
undoLate();
expectEqual(
  store().dailyStats.map((day) => [day.date, day.swipes, day.newTerms, day.quizCorrect]),
  [
    ['2026-12-20', 1, 1, 0],
    ['2026-12-21', 0, 0, 1],
  ],
  'daily counts after undoing a swipe from before midnight'
);
expectEqual([store().todayCount, store().streak, store().lastActiveDate], [1, 2, '2026-12-21'], 'today keeps its own count and streak');

// Undo on the same day still takes back today's count and the streak it started.
fresh(at(20, 12));
swipe(first)();
expectEqual([store().todayCount, store().streak, store().lastActiveDate, store().dailyStats[0].swipes], [0, 0, null, 0], 'undoing the first swipe of the day');

void (async () => {
  // Another browser tab studied and saved; this tab must not write its older state back.
  fresh(at(20, 12));
  swipe(first);
  await store().saveData();
  const [[key, own]] = stored;
  swipe(second);
  await store().saveData();
  const fromOtherTab = stored.get(key)!;
  stored.set(key, own);
  await store().loadData();
  expectEqual(store().totalSwipes, 1, 'this tab knows only its own card');
  stored.set(key, fromOtherTab);
  onStorage({ key, newValue: fromOtherTab });
  await new Promise((resolve) => setTimeout(resolve, 0));
  store().toggleBookmark(first);
  await store().saveData();
  const kept = JSON.parse(stored.get(key)!);
  expectEqual([Object.keys(kept.progress), kept.totalSwipes, kept.bookmarkedIds], [[first, second], 2, [first]], 'both tabs keep their work');

  console.log(`store: ${passed} checks passed`);
  process.exit(0);
})();
