import { useEntitlements } from '../state/entitlements';
import { PRODUCTS, Product, ProductId, getProduct } from './products';
import { apiKey } from './config';
import { CustomerInfoLike, mapCustomerInfo } from './entitlementMapping';

/**
 * The purchase layer.
 *
 * Three properties matter more than anything:
 *
 * 1. The app runs fully with no store account and no registered products. With
 *    no API key this operates in SIMULATION mode: a "purchase" simply grants
 *    the product's entitlements locally, exactly as the debug gate does. This
 *    is what lets the whole buy flow be built and tested before the developer
 *    has a RevenueCat / Play Console account — the same pattern the sound layer
 *    uses to ship before the audio files exist.
 *
 * 2. This module is the ONLY place that turns a purchase into entitlements. It
 *    calls into the entitlements store; game logic, lives and boosters never
 *    learn where an entitlement came from.
 *
 * 3. The app can never MISTAKENLY BELIEVE it is live. Having a key and having a
 *    working store are different things: the key may be malformed, the native
 *    module may be missing from the build, configure() may fail. So every
 *    branch below tests `liveReady` — set only after configure() actually
 *    succeeded — rather than testing whether a key exists. An earlier version
 *    branched on the key and swallowed configure() failures in an empty catch,
 *    which meant filling in a key made the app report success while still
 *    handing out products for free. That failure mode is the one this design
 *    exists to prevent.
 *
 * To go live: set EXPO_PUBLIC_REVENUECAT_IOS_KEY / _ANDROID_KEY (see
 * .env.example) and make a development build. No code changes.
 */

export interface StoreProduct extends Product {
  /** Price string from the store when live, or the simulated fallback. */
  price: string;
  owned: boolean;
}

export type PurchaseResult =
  | { status: 'ok'; productId?: ProductId }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

/** Minimal shape of the react-native-purchases module that we rely on. */
interface PurchasesSDK {
  configure(options: { apiKey: string }): void | Promise<void>;
  getOfferings(): Promise<{
    current?: { availablePackages?: Array<{ product?: { identifier?: string; priceString?: string } }> } | null;
  }>;
  purchaseProduct(productId: string): Promise<{ customerInfo?: CustomerInfoLike } | null>;
  restorePurchases(): Promise<CustomerInfoLike | null>;
  getCustomerInfo(): Promise<CustomerInfoLike | null>;
}

let initialised = false;

/**
 * Whether the live store is genuinely usable.
 *
 * False until configure() has returned successfully. Nothing else may set it.
 */
let liveReady = false;

/** Cached module handle, so the native module is required at most once. */
let sdk: PurchasesSDK | null = null;

/**
 * Loads the native module, or returns null if it is not in this build.
 *
 * Deferred require so the native module is only touched when a key is actually
 * configured — that is what keeps the app working in Expo Go and in tests,
 * where the native module does not exist.
 */
function loadSDK(): PurchasesSDK | null {
  if (sdk) return sdk;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-purchases');
    sdk = (mod.default ?? mod) as PurchasesSDK;
    return sdk;
  } catch {
    return null;
  }
}

/** True when running without a live store, so purchases are simulated. */
export function isSimulatedMode(): boolean {
  return !liveReady;
}

/**
 * What state the store is actually in.
 *
 * One place for the UI to ask, so a screen never has to infer the mode from a
 * combination of flags:
 *
 *   'live'      — configure() succeeded; purchases charge real money.
 *   'simulated' — no key configured. The normal state during development.
 *   'error'     — a key IS configured but unusable (malformed, or the native
 *                 module is missing). Purchases are still simulated, but this is
 *                 a misconfiguration rather than an intended state.
 *
 * Never throws: apiKey() rejects a bad key by throwing, and this is called from
 * render, where an exception would take the screen down instead of reporting the
 * problem.
 */
export function storeStatus(): 'live' | 'simulated' | 'error' {
  if (liveReady) return 'live';
  try {
    return apiKey() === null ? 'simulated' : 'error';
  } catch {
    // A malformed or secret key. Configured, but unusable.
    return 'error';
  }
}

/**
 * True when no store credentials are configured.
 *
 * Wraps config.isSimulated, which throws on a malformed key. A caller asking
 * "are we simulating?" wants an answer, not an exception — and the answer when
 * the key is unusable is yes, because nothing can be charged.
 */
export function isSimulated(): boolean {
  return storeStatus() !== 'live';
}

/**
 * Initialises the store SDK.
 *
 * Safe to call more than once. A missing key is a normal, supported state
 * (simulation). A key that is present but unusable is NOT swallowed: it is
 * reported, because shipping a build that silently cannot sell anything is
 * worse than a loud failure during development.
 */
export async function initPurchases(): Promise<void> {
  if (initialised) return;
  initialised = true;

  let key: string | null;
  try {
    key = apiKey();
  } catch (err) {
    // Malformed or secret key. Stay in simulation, but make the reason obvious.
    console.error('[iap] Store disabled:', (err as Error).message);
    return;
  }

  if (key === null) {
    // Simulation mode, by design — but say so. Silence here is what makes a
    // typo in an env var name ("EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY") look
    // identical to deliberately having no key: both give a working store screen
    // that hands out products for free.
    console.info(
      '[iap] No RevenueCat key configured — running in SIMULATION mode. Purchases ' +
        'grant entitlements locally and charge nothing. If this is unexpected, check ' +
        'that .env sets EXPO_PUBLIC_REVENUECAT_ANDROID_KEY (or _IOS_KEY) with one ' +
        'variable per line, and rebuild — .env is inlined at build time, not read at runtime.',
    );
    return;
  }

  const Purchases = loadSDK();
  if (!Purchases) {
    console.error(
      '[iap] Store disabled: a RevenueCat key is configured but the native module is ' +
        'missing. In-app purchases need a development build — they cannot run in Expo Go. ' +
        'Run `npx expo run:android` (or run:ios).',
    );
    return;
  }

  try {
    await Purchases.configure({ apiKey: key });
    liveReady = true;
  } catch (err) {
    console.error('[iap] Store disabled: RevenueCat configure() failed:', err);
    return;
  }

  // The store is authoritative from the moment it comes up: sync entitlements
  // so a refund, lapse or purchase made on another device is reflected here.
  try {
    const info = await Purchases.getCustomerInfo();
    useEntitlements.getState().replaceEntitlements(mapCustomerInfo(info));
  } catch (err) {
    // Non-fatal: the player keeps whatever was last persisted locally, and the
    // next purchase or restore will refresh it.
    console.warn('[iap] Could not sync entitlements at startup:', err);
  }
}

/** Which products the player currently owns, derived from entitlements. */
function ownedProducts(): Set<ProductId> {
  const e = useEntitlements.getState();
  const owned = new Set<ProductId>();
  // A product counts as owned when its grants are all already satisfied.
  for (const product of PRODUCTS) {
    const g = product.grants;
    const satisfied =
      (g.unlimitedLives === undefined || e.unlimitedLives) &&
      (g.removedAds === undefined || e.removedAds) &&
      (g.dailyBoosters === undefined || e.dailyBoosters >= g.dailyBoosters);
    if (satisfied) owned.add(product.id);
  }
  return owned;
}

/** The catalogue with simulated prices — the fallback shape for the store screen. */
function simulatedOfferings(): StoreProduct[] {
  const owned = ownedProducts();
  return PRODUCTS.map((p) => ({ ...p, price: p.simulatedPrice, owned: owned.has(p.id) }));
}

/** The catalogue with prices and ownership, for the store screen. */
export async function getOfferings(): Promise<StoreProduct[]> {
  if (!liveReady) return simulatedOfferings();

  const Purchases = loadSDK();
  if (!Purchases) return simulatedOfferings();

  try {
    const owned = ownedProducts();
    const offerings = await Purchases.getOfferings();
    const packages = offerings?.current?.availablePackages ?? [];
    return PRODUCTS.map((p) => {
      const pkg = packages.find((x) => x.product?.identifier === p.id);
      return {
        ...p,
        // Real store price when the product is registered; the simulated price
        // is a visible placeholder rather than a blank card if it is not.
        price: pkg?.product?.priceString ?? p.simulatedPrice,
        owned: owned.has(p.id),
      };
    });
  } catch (err) {
    console.warn('[iap] Could not load offerings, showing placeholder prices:', err);
    return simulatedOfferings();
  }
}

/** Buys a product. Grants its entitlements on success. */
export async function purchase(productId: ProductId): Promise<PurchaseResult> {
  const product = getProduct(productId);
  if (!product) return { status: 'error', message: 'Produk tidak dikenal' };

  if (!liveReady) {
    // Simulation: grant immediately, mirroring a completed real purchase.
    useEntitlements.getState().applyEntitlements(product.grants);
    return { status: 'ok', productId };
  }

  const Purchases = loadSDK();
  if (!Purchases) return { status: 'error', message: 'Toko tidak tersedia' };

  try {
    const result = await Purchases.purchaseProduct(productId);
    // Entitlements come from RevenueCat's answer, not from the local product
    // map. The store is the authority on what was actually paid for.
    useEntitlements.getState().replaceEntitlements(mapCustomerInfo(result?.customerInfo));
    return { status: 'ok', productId };
  } catch (err) {
    const e = err as { userCancelled?: boolean; message?: string };
    if (e.userCancelled) return { status: 'cancelled' };
    return { status: 'error', message: e.message ?? 'Pembelian gagal' };
  }
}

/**
 * Restores previous purchases.
 *
 * Apple requires this for non-consumables, and it saves any parent who changes
 * phone. In simulation the entitlements already live in local storage, so the
 * current state IS the restored state.
 */
export async function restorePurchases(): Promise<PurchaseResult> {
  if (!liveReady) return { status: 'ok' };

  const Purchases = loadSDK();
  if (!Purchases) return { status: 'error', message: 'Toko tidak tersedia' };

  try {
    const info = await Purchases.restorePurchases();
    useEntitlements.getState().replaceEntitlements(mapCustomerInfo(info));
    return { status: 'ok' };
  } catch (err) {
    const e = err as { message?: string };
    return { status: 'error', message: e.message ?? 'Gagal memulihkan' };
  }
}

/** Test seam: forget initialisation state. Not used by the app. */
export function resetForTests(): void {
  initialised = false;
  liveReady = false;
  sdk = null;
}
