/**
 * Targets the purchase layer — specifically the invariant that the app can never
 * mistakenly believe it is live.
 *
 * This is the regression suite for a real bug. purchases.ts once branched on
 * "is an API key set?" and swallowed configure() failures in an empty catch, so
 * filling in a key made the app report successful purchases while still granting
 * products for free. The header comment in purchases.ts calls that "the failure
 * mode this design exists to prevent" — until this file existed, only the comment
 * enforced it.
 *
 * Both mocks are mandatory, not conveniences: config.ts imports Platform from
 * react-native, and entitlements.ts calls createMMKV() at module load. Without
 * them, importing purchases.ts throws before any assertion runs.
 */

jest.mock('react-native');
jest.mock('react-native-mmkv');

import { resetMockStorage } from '../../__mocks__/react-native-mmkv';
import { ENTITLEMENT_IDS } from './entitlementMapping';

const ANDROID_ENV = 'EXPO_PUBLIC_REVENUECAT_ANDROID_KEY';
const VALID_KEY = 'goog_validlookingkey';

/** A CustomerInfo shaped like RevenueCat's, granting the given entitlements. */
function customerInfo(...activeIds: string[]) {
  return {
    entitlements: {
      active: Object.fromEntries(activeIds.map((id) => [id, { isActive: true }])),
    },
  };
}

interface SdkStub {
  configure: jest.Mock;
  getOfferings: jest.Mock;
  purchaseProduct: jest.Mock;
  restorePurchases: jest.Mock;
  getCustomerInfo: jest.Mock;
}

/** A react-native-purchases stand-in whose every call is observable. */
function makeSdk(overrides: Partial<SdkStub> = {}): SdkStub {
  return {
    configure: jest.fn().mockResolvedValue(undefined),
    getOfferings: jest.fn().mockResolvedValue({ current: { availablePackages: [] } }),
    purchaseProduct: jest.fn().mockResolvedValue({ customerInfo: customerInfo() }),
    restorePurchases: jest.fn().mockResolvedValue(customerInfo()),
    getCustomerInfo: jest.fn().mockResolvedValue(customerInfo()),
    ...overrides,
  };
}

/**
 * Loads purchases.ts fresh with a chosen key and SDK.
 *
 * The module caches `liveReady`, `initialised` and the SDK handle at module
 * scope, so state must be reset between cases or a single successful configure()
 * would make every later test look live.
 *
 * `sdk: null` simulates the native module being absent from the build — which is
 * exactly what happens in Expo Go, and the case that used to be silently
 * swallowed.
 */
function load(key: string | undefined, sdk: SdkStub | null) {
  jest.resetModules();
  resetMockStorage();

  if (key === undefined) delete process.env[ANDROID_ENV];
  else process.env[ANDROID_ENV] = key;

  if (sdk === null) {
    // Force the deferred require to fail, as it does when the native module is
    // not in the build.
    jest.doMock('react-native-purchases', () => {
      throw new Error('native module not present');
    });
  } else {
    jest.doMock('react-native-purchases', () => ({ default: sdk }));
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const purchases = require('./purchases') as typeof import('./purchases');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const entitlements = require('../state/entitlements') as typeof import('../state/entitlements');
  return { purchases, entitlements };
}

beforeEach(() => {
  jest.spyOn(console, 'info').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  delete process.env[ANDROID_ENV];
});

describe('the liveReady invariant', () => {
  it('stays simulated when no key is configured', async () => {
    const { purchases } = load(undefined, makeSdk());
    await purchases.initPurchases();
    expect(purchases.storeStatus()).toBe('simulated');
    expect(purchases.isSimulatedMode()).toBe(true);
  });

  it('goes live only when configure() actually succeeds', async () => {
    const sdk = makeSdk();
    const { purchases } = load(VALID_KEY, sdk);
    await purchases.initPurchases();
    expect(sdk.configure).toHaveBeenCalledWith({ apiKey: VALID_KEY });
    expect(purchases.storeStatus()).toBe('live');
    expect(purchases.isSimulatedMode()).toBe(false);
  });

  it('does NOT go live when a key is set but the native module is missing', async () => {
    // The Expo Go case. A key is present, so a key-based check would wrongly
    // conclude the store works.
    const { purchases } = load(VALID_KEY, null);
    await purchases.initPurchases();
    expect(purchases.isSimulatedMode()).toBe(true);
    expect(purchases.storeStatus()).toBe('error');
  });

  it('does NOT go live when configure() rejects', async () => {
    const sdk = makeSdk({ configure: jest.fn().mockRejectedValue(new Error('bad key')) });
    const { purchases } = load(VALID_KEY, sdk);
    await purchases.initPurchases();
    expect(purchases.isSimulatedMode()).toBe(true);
    expect(purchases.storeStatus()).toBe('error');
  });

  it('does NOT go live when the key is a secret key', async () => {
    const sdk = makeSdk();
    const { purchases } = load('sk_FAKE_NOT_A_REAL_KEY', sdk);
    await purchases.initPurchases();
    expect(sdk.configure).not.toHaveBeenCalled();
    expect(purchases.isSimulatedMode()).toBe(true);
    expect(purchases.storeStatus()).toBe('error');
  });

  it('reports a configured-but-broken key differently from no key at all', async () => {
    // The distinction that makes a typo diagnosable: both simulate, but only one
    // is intentional.
    const { purchases: noKey } = load(undefined, makeSdk());
    await noKey.initPurchases();
    expect(noKey.storeStatus()).toBe('simulated');

    const { purchases: badKey } = load('test_wrongprefix', makeSdk());
    await badKey.initPurchases();
    expect(badKey.storeStatus()).toBe('error');
  });

  it('logs when falling back to simulation, so a typo is not silent', async () => {
    const { purchases } = load(undefined, makeSdk());
    await purchases.initPurchases();
    expect(console.info).toHaveBeenCalledWith(expect.stringContaining('SIMULATION'));
  });

  it('is safe to initialise twice', async () => {
    const sdk = makeSdk();
    const { purchases } = load(VALID_KEY, sdk);
    await purchases.initPurchases();
    await purchases.initPurchases();
    expect(sdk.configure).toHaveBeenCalledTimes(1);
  });

  it('never throws from storeStatus, even on a malformed key', () => {
    // Called during render; an exception would take the screen down instead of
    // reporting the problem.
    const { purchases } = load('sk_FAKE_NOT_A_REAL_KEY', makeSdk());
    expect(() => purchases.storeStatus()).not.toThrow();
    expect(() => purchases.isSimulated()).not.toThrow();
  });
});

describe('purchase', () => {
  it('grants locally in simulation without touching the SDK', async () => {
    const sdk = makeSdk();
    const { purchases, entitlements } = load(undefined, sdk);
    await purchases.initPurchases();

    const result = await purchases.purchase('unlimited_lives');
    expect(result).toEqual({ status: 'ok', productId: 'unlimited_lives' });
    expect(sdk.purchaseProduct).not.toHaveBeenCalled();
    expect(entitlements.hasUnlimitedLives()).toBe(true);
  });

  it('takes entitlements from RevenueCat when live, not from the local catalogue', async () => {
    // friend_pack's local grants claim three entitlements. If the store only
    // reports remove_ads, only remove_ads may be granted — the store is the
    // authority on what was paid for.
    const sdk = makeSdk({
      purchaseProduct: jest
        .fn()
        .mockResolvedValue({ customerInfo: customerInfo(ENTITLEMENT_IDS.removedAds) }),
    });
    const { purchases, entitlements } = load(VALID_KEY, sdk);
    await purchases.initPurchases();

    await purchases.purchase('friend_pack');
    expect(sdk.purchaseProduct).toHaveBeenCalledWith('friend_pack');
    expect(entitlements.hasRemovedAds()).toBe(true);
    expect(entitlements.hasUnlimitedLives()).toBe(false);
    expect(entitlements.dailyBoosterCount()).toBe(0);
  });

  it('REVOKES an entitlement the store no longer reports', async () => {
    // The refund property. A live purchase replaces rather than merges, so an
    // entitlement that has been refunded disappears. Merge semantics could never
    // do this.
    const sdk = makeSdk({
      purchaseProduct: jest
        .fn()
        .mockResolvedValue({ customerInfo: customerInfo(ENTITLEMENT_IDS.removedAds) }),
    });
    const { purchases, entitlements } = load(VALID_KEY, sdk);
    await purchases.initPurchases();

    // Player already owns unlimited lives locally.
    entitlements.useEntitlements.getState().applyEntitlements({ unlimitedLives: true });
    expect(entitlements.hasUnlimitedLives()).toBe(true);

    await purchases.purchase('remove_ads');
    expect(entitlements.hasUnlimitedLives()).toBe(false);
  });

  it('reports cancellation distinctly from failure', async () => {
    const sdk = makeSdk({
      purchaseProduct: jest.fn().mockRejectedValue({ userCancelled: true }),
    });
    const { purchases } = load(VALID_KEY, sdk);
    await purchases.initPurchases();
    expect(await purchases.purchase('remove_ads')).toEqual({ status: 'cancelled' });
  });

  it('reports an error without granting anything', async () => {
    const sdk = makeSdk({
      purchaseProduct: jest.fn().mockRejectedValue({ message: 'Kartu ditolak' }),
    });
    const { purchases, entitlements } = load(VALID_KEY, sdk);
    await purchases.initPurchases();

    const result = await purchases.purchase('remove_ads');
    expect(result).toEqual({ status: 'error', message: 'Kartu ditolak' });
    expect(entitlements.hasRemovedAds()).toBe(false);
  });

  it('rejects an unknown product id', async () => {
    const { purchases } = load(undefined, makeSdk());
    await purchases.initPurchases();
    // @ts-expect-error deliberately passing an invalid id
    const result = await purchases.purchase('gold_pack');
    expect(result.status).toBe('error');
  });
});

describe('restorePurchases', () => {
  it('maps what the store reports when live', async () => {
    const sdk = makeSdk({
      restorePurchases: jest
        .fn()
        .mockResolvedValue(customerInfo(ENTITLEMENT_IDS.unlimitedLives)),
    });
    const { purchases, entitlements } = load(VALID_KEY, sdk);
    await purchases.initPurchases();

    expect(await purchases.restorePurchases()).toEqual({ status: 'ok' });
    expect(entitlements.hasUnlimitedLives()).toBe(true);
  });

  it('revokes locally-held entitlements the store does not confirm', async () => {
    // Apple requires restore to work; it must also be honest. A player who
    // restores on a fresh device gets exactly what they paid for.
    const sdk = makeSdk({ restorePurchases: jest.fn().mockResolvedValue(customerInfo()) });
    const { purchases, entitlements } = load(VALID_KEY, sdk);
    await purchases.initPurchases();
    entitlements.useEntitlements.getState().applyEntitlements({ removedAds: true });

    await purchases.restorePurchases();
    expect(entitlements.hasRemovedAds()).toBe(false);
  });

  it('does not claim a restore happened against a store it never contacted', async () => {
    const sdk = makeSdk();
    const { purchases } = load(undefined, sdk);
    await purchases.initPurchases();
    await purchases.restorePurchases();
    expect(sdk.restorePurchases).not.toHaveBeenCalled();
  });

  it('reports an error when the store fails', async () => {
    const sdk = makeSdk({
      restorePurchases: jest.fn().mockRejectedValue({ message: 'Tidak ada koneksi' }),
    });
    const { purchases } = load(VALID_KEY, sdk);
    await purchases.initPurchases();
    expect(await purchases.restorePurchases()).toEqual({
      status: 'error',
      message: 'Tidak ada koneksi',
    });
  });
});

describe('startup entitlement sync', () => {
  it('adopts the store’s view on launch, so an off-device refund lands', async () => {
    const sdk = makeSdk({
      getCustomerInfo: jest.fn().mockResolvedValue(customerInfo(ENTITLEMENT_IDS.removedAds)),
    });
    const { purchases, entitlements } = load(VALID_KEY, sdk);
    await purchases.initPurchases();
    expect(entitlements.hasRemovedAds()).toBe(true);
  });

  it('survives a failed sync without losing what the player already owns', async () => {
    // Launching offline must not revoke a purchase.
    const sdk = makeSdk({
      getCustomerInfo: jest.fn().mockRejectedValue(new Error('offline')),
    });
    const { purchases, entitlements } = load(VALID_KEY, sdk);
    entitlements.useEntitlements.getState().applyEntitlements({ unlimitedLives: true });

    await purchases.initPurchases();
    // Live despite the sync failing, and the existing purchase is intact.
    expect(purchases.storeStatus()).toBe('live');
    expect(entitlements.hasUnlimitedLives()).toBe(true);
    expect(console.warn).toHaveBeenCalled();
  });
});

describe('getOfferings', () => {
  it('returns the catalogue with simulated prices when not live', async () => {
    const { purchases } = load(undefined, makeSdk());
    await purchases.initPurchases();


    const offerings = await purchases.getOfferings();
    expect(offerings).toHaveLength(3);
    expect(offerings.every((p) => /Rp/.test(p.price))).toBe(true);
  });

  it('prefers the real store price when live', async () => {
    const sdk = makeSdk({
      getOfferings: jest.fn().mockResolvedValue({
        current: {
          availablePackages: [
            { product: { identifier: 'remove_ads', priceString: 'Rp 25.000' } },
          ],
        },
      }),
    });
    const { purchases } = load(VALID_KEY, sdk);
    await purchases.initPurchases();

    const offerings = await purchases.getOfferings();
    const removeAds = offerings.find((p) => p.id === 'remove_ads');
    expect(removeAds?.price).toBe('Rp 25.000');
  });

  it('falls back to placeholder prices rather than showing a blank store', async () => {
    const sdk = makeSdk({ getOfferings: jest.fn().mockRejectedValue(new Error('offline')) });
    const { purchases } = load(VALID_KEY, sdk);
    await purchases.initPurchases();

    const offerings = await purchases.getOfferings();
    expect(offerings).toHaveLength(3);
    expect(offerings.every((p) => /Rp/.test(p.price))).toBe(true);
  });

  it('marks a product owned once its entitlements are satisfied', async () => {
    const { purchases, entitlements } = load(undefined, makeSdk());
    await purchases.initPurchases();
    entitlements.useEntitlements.getState().applyEntitlements({ removedAds: true });

    const offerings = await purchases.getOfferings();
    expect(offerings.find((p) => p.id === 'remove_ads')?.owned).toBe(true);
    expect(offerings.find((p) => p.id === 'unlimited_lives')?.owned).toBe(false);
  });
});
