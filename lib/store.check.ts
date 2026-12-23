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
const at = (day: number, hour: number, minute = 0) => new RealDate(2026, 11, day, hour, minute).getTime();

function fresh(time: number): void {
  now = time;
  useAppStore.setState({ ...initial, lastEnergyRefill: time }, true);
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

console.log(`store: ${passed} checks passed`);
process.exit(0);
