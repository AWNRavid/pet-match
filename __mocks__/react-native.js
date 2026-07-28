/**
 * Manual mock for react-native under plain ts-jest.
 *
 * jest.config.js uses `preset: 'ts-jest'` with `testEnvironment: 'node'` and no
 * react-native preset, so requiring the real package resolves to its Flow-typed
 * index.js, which ts-jest will not transform. Anything importing `Platform` —
 * src/iap/config.ts, and therefore purchases.ts — is untestable without this.
 *
 * Only the surface the app actually uses is mocked. Platform.OS defaults to
 * 'android' because that is the platform being built first; tests that care about
 * the iOS or web branch call setMockPlatform().
 */

const Platform = {
  OS: 'android',
  select: (spec) => {
    if (Platform.OS in spec) return spec[Platform.OS];
    return spec.default;
  },
};

/*
 * To target another platform, re-require this module AFTER jest.resetModules()
 * and assign Platform.OS on the returned instance:
 *
 *   jest.resetModules();
 *   require('react-native').Platform.OS = 'ios';
 *   const config = require('./config');
 *
 * A handle grabbed before the reset points at a discarded copy, so mutating it
 * has no effect on the module under test — see loadOn() in config.test.ts.
 */
module.exports = { Platform };
