/**
 * Targets the API key guard.
 *
 * This is a regression test for a real mistake: a SECRET key (sk_...) was once
 * pasted into the source as the app's API key. Two things were wrong — a server
 * credential shipped inside a client, and the app treated "a key is present" as
 * "the store works", so it reported successful purchases while still granting
 * products for free. The guard exists so neither can recur silently, and these
 * tests exist so the guard cannot be removed without a failure.
 *
 * react-native is mocked because this suite runs under plain ts-jest with no
 * react-native preset (see jest.config.js).
 */

jest.mock('react-native');

const ANDROID_ENV = 'EXPO_PUBLIC_REVENUECAT_ANDROID_KEY';
const IOS_ENV = 'EXPO_PUBLIC_REVENUECAT_IOS_KEY';

/**
 * Sets the platform, then loads config.ts fresh.
 *
 * Order matters and is easy to get wrong: jest.resetModules() discards the
 * module registry, so the mock handle must be re-required AFTER the reset.
 * Grabbing it once at the top of the file would mutate a stale copy while
 * config.ts receives a fresh one still defaulting to Android — the platform
 * cases would then pass for the wrong reason.
 */
function loadOn(os: 'ios' | 'android' | 'web', env: Partial<Record<string, string>>) {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const rn = require('react-native') as { Platform: { OS: string } };
  rn.Platform.OS = os;

  delete process.env[ANDROID_ENV];
  delete process.env[IOS_ENV];
  for (const [name, value] of Object.entries(env)) {
    if (value !== undefined) process.env[name] = value;
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('./config') as typeof import('./config');
}

/** Android is the platform being shipped first, so it is the default. */
function loadConfig(value: string | undefined) {
  return loadOn('android', { [ANDROID_ENV]: value });
}

/** Same, for the iOS variable — reachable only with Platform.OS === 'ios'. */
function loadConfigIos(value: string | undefined) {
  return loadOn('ios', { [IOS_ENV]: value });
}

afterEach(() => {
  delete process.env[ANDROID_ENV];
  delete process.env[IOS_ENV];
});

describe('apiKey', () => {
  it('returns null when no key is configured', () => {
    expect(loadConfig(undefined).apiKey()).toBeNull();
  });

  it('treats an empty or whitespace-only key as not configured', () => {
    expect(loadConfig('').apiKey()).toBeNull();
    expect(loadConfig('   ').apiKey()).toBeNull();
  });

  it('accepts an Android public SDK key', () => {
    expect(loadConfig('goog_abc123').apiKey()).toBe('goog_abc123');
  });

  it('trims surrounding whitespace, as copy-paste tends to add', () => {
    expect(loadConfig('  goog_abc123  ').apiKey()).toBe('goog_abc123');
  });

  it('REJECTS a secret key rather than shipping it', () => {
    // The original bug. Must throw, not return, and not fall through to
    // simulation quietly.
    expect(() => loadConfig('sk_FAKE_NOT_A_REAL_KEY').apiKey()).toThrow(/SECRET key/i);
  });

  it('explains what to do when it rejects a secret key', () => {
    // The message is the whole value of the guard: it has to name the fix.
    expect(() => loadConfig('sk_anything').apiKey()).toThrow(/public SDK key/i);
  });

  it('rejects a key with an unrecognised prefix', () => {
    expect(() => loadConfig('pk_live_whatever').apiKey()).toThrow(/unrecognised/i);
  });

  it('rejects the test_ prefix that is not a RevenueCat key at all', () => {
    // A real mistake: `test_...` was pasted in believing it was a sandbox key.
    expect(() => loadConfig('test_abc123def456').apiKey()).toThrow(/unrecognised/i);
  });

  it('says the key is QUOTED rather than blaming its format', () => {
    // "goog_abc" is the right format; only the quotes are wrong. Reporting
    // "unrecognised format" here would send the developer hunting the wrong bug.
    expect(() => loadConfig('"goog_abc123"').apiKey()).toThrow(/quotes/i);
    expect(() => loadConfig("'goog_abc123'").apiKey()).toThrow(/quotes/i);
  });

  it('says a SPACE is present when two variables share one line', () => {
    // Exactly the .env damage seen in this project: one line, two variables.
    expect(() =>
      loadConfig('goog_abc EXPO_PUBLIC_REVENUECAT_IOS_KEY=appl_x').apiKey(),
    ).toThrow(/space/i);
  });

  it('says a SPACE is present for a trailing inline comment', () => {
    expect(() => loadConfig('goog_abc123 # android key').apiKey()).toThrow(/space/i);
  });

  it('names the real issuer, since Google and Apple do not issue these keys', () => {
    // The misconception worth pre-empting: these come from RevenueCat.
    expect(() => loadConfig('test_abc').apiKey()).toThrow(/RevenueCat itself/i);
  });
});

describe('apiKey per platform', () => {
  it('reads the iOS variable on iOS', () => {
    expect(loadConfigIos('appl_abc123').apiKey()).toBe('appl_abc123');
  });

  it('returns null on iOS when only the Android key is set', () => {
    // Guards against a typo in either variable name silently reading the other.
    const config = loadOn('ios', { [ANDROID_ENV]: 'goog_abc123' });
    expect(config.apiKey()).toBeNull();
  });

  it('rejects a secret key on iOS too, not just Android', () => {
    expect(() => loadConfigIos('sk_FAKE_NOT_A_REAL_KEY').apiKey()).toThrow(/SECRET key/i);
  });

  it('reports no key on an unsupported platform such as web', () => {
    // config.ts has `default: undefined`, so web falls back to simulation. IAP
    // is not supported there; this pins the behaviour rather than leaving it to
    // chance.
    const config = loadOn('web', { [ANDROID_ENV]: 'goog_abc123' });
    expect(config.apiKey()).toBeNull();
    expect(config.isSimulated()).toBe(true);
  });
});

describe('isSimulated', () => {
  it('is true when no key is set, which is how the app runs without an account', () => {
    expect(loadConfig(undefined).isSimulated()).toBe(true);
  });

  it('is false once a valid public key is set', () => {
    expect(loadConfig('goog_abc123').isSimulated()).toBe(false);
  });

  it('propagates the rejection for a bad key instead of reporting simulation', () => {
    // Reporting "simulated" here would be the silent-failure path this design
    // is meant to eliminate: the caller must find out the key is wrong.
    expect(() => loadConfig('sk_bad').isSimulated()).toThrow();
  });
});
