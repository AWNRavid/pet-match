import { PRODUCTS, PRODUCT_IDS, getProduct } from './products';

/**
 * Targets the product catalogue: pure data, no MMKV, no native store.
 *
 * The purchase flow itself (grant → entitlement) is exercised on-device, since
 * it drives the MMKV-backed entitlements store; here we verify the catalogue
 * that flow reads from is correct.
 */

describe('product catalogue', () => {
  it('has the three planned products', () => {
    expect(PRODUCT_IDS).toEqual(['unlimited_lives', 'friend_pack', 'remove_ads']);
  });

  it('looks up a product by id', () => {
    expect(getProduct('unlimited_lives')?.name).toBe('Nyawa Tanpa Batas');
  });

  it('returns undefined for an unknown id', () => {
    // @ts-expect-error deliberately passing an invalid id
    expect(getProduct('gold_pack')).toBeUndefined();
  });

  it('grants unlimited lives from the lives product', () => {
    expect(getProduct('unlimited_lives')?.grants).toEqual({ unlimitedLives: true });
  });

  it('bundles everything into the friend pack', () => {
    const grants = getProduct('friend_pack')?.grants;
    expect(grants?.unlimitedLives).toBe(true);
    expect(grants?.removedAds).toBe(true);
    expect(grants?.dailyBoosters).toBe(3);
  });

  it('grants only ad removal from the ads product', () => {
    expect(getProduct('remove_ads')?.grants).toEqual({ removedAds: true });
  });

  it('gives every product a name, description and simulated price', () => {
    for (const p of PRODUCTS) {
      expect(p.name.length).toBeGreaterThan(0);
      expect(p.description.length).toBeGreaterThan(0);
      expect(p.simulatedPrice).toMatch(/Rp/);
    }
  });

  it('never grants a consumable — every product is a permanent unlock', () => {
    // No product should grant a spendable count that could deplete; the only
    // numeric grant is dailyBoosters, which refills rather than depletes.
    for (const p of PRODUCTS) {
      const keys = Object.keys(p.grants);
      for (const key of keys) {
        expect(['unlimitedLives', 'removedAds', 'dailyBoosters']).toContain(key);
      }
    }
  });
});
