/**
 * The match-3 engine in src/game/ is pure TypeScript with zero React/React Native
 * imports, so it runs under plain ts-jest without the react-native preset.
 *
 * The IAP layer is not pure: config.ts imports Platform from react-native and
 * entitlements.ts calls createMMKV() at module load. Both are covered by manual
 * mocks in <rootDir>/__mocks__, which is why that directory is in `roots` —
 * without it Jest never discovers them and those modules cannot be imported at
 * all under testEnvironment 'node'.
 *
 * KNOWN GAP: testMatch covers only .test.ts, so a render-layer test written as
 * StoreScreen.test.tsx would be silently ignored — collected by nothing and
 * still exiting 0. Closing that needs @testing-library/react-native plus a
 * separate jsdom project entry. Deliberately not done; logic worth testing lives
 * in purchases.ts and config.ts instead, where it is reachable without a
 * renderer.
 */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/__mocks__'],
  testMatch: ['**/*.test.ts'],
};
