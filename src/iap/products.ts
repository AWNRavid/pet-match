import { Entitlements } from '../state/entitlements';

/**
 * The in-app purchase catalogue.
 *
 * Every product is NON-CONSUMABLE — bought once, owned forever. That is a
 * deliberate choice for a game played by young children whose parents pay:
 * consumables (buy 5 lives, buy 3 boosters, again and again) are both the
 * weaker commercial model here and the exact pattern regulators punish. A
 * parent pays once and is never asked again.
 */

export type ProductId = 'unlimited_lives' | 'friend_pack' | 'remove_ads';

export interface Product {
  id: ProductId;
  name: string;
  description: string;
  /** Fallback price shown in simulation mode; the store overrides when live. */
  simulatedPrice: string;
  /** What owning it grants. Applied through entitlements, never game logic. */
  grants: Partial<Entitlements>;
}

export const PRODUCTS: readonly Product[] = [
  {
    id: 'unlimited_lives',
    name: 'Nyawa Tanpa Batas',
    description: 'Main sepuasnya tanpa menunggu nyawa.',
    simulatedPrice: 'Rp 49.000',
    grants: { unlimitedLives: true },
  },
  {
    id: 'friend_pack',
    name: 'Paket Sahabat',
    description: 'Nyawa tanpa batas, tanpa iklan, dan 3 booster tiap hari.',
    simulatedPrice: 'Rp 89.000',
    grants: { unlimitedLives: true, removedAds: true, dailyBoosters: 3 },
  },
  {
    id: 'remove_ads',
    name: 'Hapus Iklan',
    description: 'Bermain tanpa iklan.',
    simulatedPrice: 'Rp 29.000',
    grants: { removedAds: true },
  },
];

export function getProduct(id: ProductId): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

/** All product ids, for registering with the store back end later. */
export const PRODUCT_IDS: readonly ProductId[] = PRODUCTS.map((p) => p.id);
