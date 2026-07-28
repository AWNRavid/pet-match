import { Platform } from 'react-native';

/**
 * Where the store credentials come from, and the guard that keeps the wrong
 * kind of credential out.
 *
 * RevenueCat issues two very different kinds of key:
 *
 *   - PUBLIC SDK keys ("appl_..." for iOS, "goog_..." for Android). These are
 *     designed to ship inside an app. They can only do what a customer is
 *     allowed to do: read their own status, start a purchase.
 *   - SECRET keys ("sk_..."). These are server credentials that can grant or
 *     revoke entitlements for ANY customer and read the whole customer list.
 *
 * A mobile app can always be unpacked and its strings read, so a secret key
 * placed here would be handed to everyone who installs the game. It also simply
 * does not work with the client SDK. This module therefore refuses any key that
 * is not a public SDK key, loudly, rather than letting the mistake ship.
 *
 * Keys are read from the environment rather than written in source. The
 * EXPO_PUBLIC_ prefix is required for Expo to expose them to app code; note
 * that Expo inlines those values into the JS bundle at build time, so they are
 * NOT secret. That is exactly right for a public SDK key and exactly wrong for
 * anything else — which is the other half of why the guard below exists.
 */

/** Prefixes RevenueCat uses for keys that are safe to ship in an app. */
const PUBLIC_KEY_PREFIXES = ['appl_', 'goog_', 'amzn_', 'rcb_'] as const;

/** Prefix of the server-side secret key, which must never appear in the app. */
const SECRET_KEY_PREFIX = 'sk_';

function readRawKey(): string {
  const key = Platform.select({
    ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY,
    android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY,
    default: undefined,
  });
  return (key ?? '').trim();
}

/**
 * The public SDK key for this platform, or null when none is configured.
 *
 * Throws when a key is present but is not a public SDK key. Failing loudly is
 * deliberate: the alternative — quietly ignoring a bad key and running in
 * simulation — is how a build reaches the store believing it can take money
 * when it cannot.
 */
export function apiKey(): string | null {
  const key = readRawKey();
  if (key.length === 0) return null;

  if (key.startsWith(SECRET_KEY_PREFIX)) {
    throw new Error(
      'RevenueCat: a SECRET key (sk_...) was supplied to the app. Secret keys are ' +
        'server credentials and must never ship inside an app — anyone who installs ' +
        'it could read the key and change any customer\'s entitlements. Revoke this ' +
        'key in the RevenueCat dashboard and use the public SDK key (appl_... / ' +
        'goog_...) from Project Settings → API Keys instead.',
    );
  }

  // Two common paste accidents are diagnosed before the prefix test, because
  // both otherwise produce "unrecognised format" for a key whose format is in
  // fact correct — a loud error pointing at the wrong thing.
  if (/^["'].*["']$/.test(key)) {
    throw new Error(
      'RevenueCat: the API key is wrapped in quotes. Remove them — .env values are ' +
        'used literally, so the quotes become part of the key. Write ' +
        'EXPO_PUBLIC_REVENUECAT_ANDROID_KEY=goog_abc123, not ="goog_abc123".',
    );
  }

  if (/\s/.test(key)) {
    throw new Error(
      'RevenueCat: the API key contains a space. This usually means a trailing ' +
        'comment or a second variable ended up on the same line — .env needs one ' +
        `variable per line. Received ${key.length} characters, starting "${key.slice(0, 5)}".`,
    );
  }

  if (!PUBLIC_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) {
    throw new Error(
      `RevenueCat: unrecognised API key format "${key.slice(0, 5)}...". Expected one of ` +
        `${PUBLIC_KEY_PREFIXES.join(', ')} — these are the PUBLIC SDK keys, issued by ` +
        'RevenueCat itself (Project Settings → API Keys), not by Google Play or the ' +
        'App Store.',
    );
  }

  return key;
}

/**
 * True when no store credentials are configured.
 *
 * Simulation mode is what lets the entire buy flow be built and played without
 * a Google Play or Apple developer account. It answers only "is a key set?" —
 * whether the live SDK actually came up is a separate question, tracked in
 * purchases.ts, because a key can be present while the SDK still fails.
 */
export function isSimulated(): boolean {
  return apiKey() === null;
}
