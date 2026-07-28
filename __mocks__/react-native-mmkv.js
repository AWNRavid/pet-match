/**
 * Manual mock for react-native-mmkv under plain ts-jest.
 *
 * The real createMMKV() needs a JSI/TurboModule native binding, which does not
 * exist in a node test environment. src/state/entitlements.ts calls createMMKV()
 * at module load, so merely requiring anything that imports it — notably
 * src/iap/purchases.ts — throws before a single assertion runs. That is the
 * structural reason purchases.ts had no tests.
 *
 * Backed by a Map, so it behaves like real storage across reads and writes
 * within a test without touching a device.
 */

/** One store per id, mirroring MMKV's per-id isolation. */
const stores = new Map();

function createMMKV({ id }) {
  if (!stores.has(id)) stores.set(id, new Map());
  const data = stores.get(id);
  return {
    getString: (key) => (data.has(key) ? data.get(key) : undefined),
    set: (key, value) => {
      data.set(key, value);
    },
    delete: (key) => {
      data.delete(key);
    },
    clearAll: () => {
      data.clear();
    },
  };
}

/**
 * Wipes every store. Call in beforeEach — persisted entitlements leaking between
 * cases would make a test pass on state its own setup never created.
 */
function resetMockStorage() {
  for (const data of stores.values()) data.clear();
}

/** Seeds a raw value, for testing how a corrupt or legacy save is handled. */
function seedMockStorage(id, key, value) {
  if (!stores.has(id)) stores.set(id, new Map());
  stores.get(id).set(key, value);
}

module.exports = { createMMKV, resetMockStorage, seedMockStorage };
