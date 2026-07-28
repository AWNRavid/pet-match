import {
  DAILY_BOOSTER_GRANT,
  ENTITLEMENT_IDS,
  activeIdsFromCustomerInfo,
  mapActiveEntitlements,
  mapCustomerInfo,
} from './entitlementMapping';

/**
 * Targets the RevenueCat → entitlements translation: a pure function, so no
 * native module and no store account are involved.
 *
 * The cases that matter most are the negative ones. This mapping is what stands
 * between the store's answer and what the player gets, so "reports nothing when
 * it does not know" is the property worth pinning down — a mapper that grants on
 * a malformed response would hand out products for free.
 */

describe('mapActiveEntitlements', () => {
  it('grants nothing when no entitlements are active', () => {
    expect(mapActiveEntitlements([])).toEqual({
      unlimitedLives: false,
      removedAds: false,
      dailyBoosters: 0,
    });
  });

  it('grants unlimited lives on its own', () => {
    expect(mapActiveEntitlements([ENTITLEMENT_IDS.unlimitedLives])).toEqual({
      unlimitedLives: true,
      removedAds: false,
      dailyBoosters: 0,
    });
  });

  it('grants ad removal on its own', () => {
    expect(mapActiveEntitlements([ENTITLEMENT_IDS.removedAds])).toEqual({
      unlimitedLives: false,
      removedAds: true,
      dailyBoosters: 0,
    });
  });

  it('grants the booster count when daily boosters are active', () => {
    expect(mapActiveEntitlements([ENTITLEMENT_IDS.dailyBoosters]).dailyBoosters).toBe(
      DAILY_BOOSTER_GRANT,
    );
  });

  it('grants everything when all three are active, as the friend pack does', () => {
    // friend_pack is one PRODUCT attached to all three ENTITLEMENTS in the
    // dashboard, so it arrives here as three active ids rather than a name.
    const all = Object.values(ENTITLEMENT_IDS);
    expect(mapActiveEntitlements(all)).toEqual({
      unlimitedLives: true,
      removedAds: true,
      dailyBoosters: DAILY_BOOSTER_GRANT,
    });
  });

  it('ignores unknown entitlement ids without crashing', () => {
    // The dashboard may offer entitlements this app version predates.
    expect(mapActiveEntitlements(['gold_pack', 'season_pass_2027'])).toEqual({
      unlimitedLives: false,
      removedAds: false,
      dailyBoosters: 0,
    });
  });

  it('is not fooled by a product id in place of an entitlement id', () => {
    // 'friend_pack' is a product, never an entitlement. If it ever arrives here
    // it must grant nothing, not silently unlock the bundle.
    expect(mapActiveEntitlements(['friend_pack']).unlimitedLives).toBe(false);
  });

  it('revokes by omission — a lapsed entitlement maps to false', () => {
    // This is what makes refunds work: the result is a full picture, so an
    // entitlement that stops being reported comes back false.
    const before = mapActiveEntitlements([ENTITLEMENT_IDS.unlimitedLives]);
    const after = mapActiveEntitlements([]);
    expect(before.unlimitedLives).toBe(true);
    expect(after.unlimitedLives).toBe(false);
  });
});

describe('activeIdsFromCustomerInfo', () => {
  it('reads the keys of the active entitlements map', () => {
    const info = { entitlements: { active: { remove_ads: { isActive: true } } } };
    expect(activeIdsFromCustomerInfo(info)).toEqual(['remove_ads']);
  });

  it('returns nothing for a customer with no purchases', () => {
    expect(activeIdsFromCustomerInfo({ entitlements: { active: {} } })).toEqual([]);
  });

  it('survives null, undefined and a malformed shape', () => {
    expect(activeIdsFromCustomerInfo(null)).toEqual([]);
    expect(activeIdsFromCustomerInfo(undefined)).toEqual([]);
    expect(activeIdsFromCustomerInfo({})).toEqual([]);
    expect(activeIdsFromCustomerInfo({ entitlements: {} })).toEqual([]);
    // @ts-expect-error deliberately malformed, as a broken response would be
    expect(activeIdsFromCustomerInfo({ entitlements: { active: 'yes' } })).toEqual([]);
  });
});

describe('mapCustomerInfo', () => {
  it('maps a real-shaped response through to entitlements', () => {
    const info = {
      entitlements: {
        active: {
          unlimited_lives: { isActive: true },
          daily_boosters: { isActive: true },
        },
      },
    };
    expect(mapCustomerInfo(info)).toEqual({
      unlimitedLives: true,
      removedAds: false,
      dailyBoosters: DAILY_BOOSTER_GRANT,
    });
  });

  it('grants nothing on a failed or empty response', () => {
    expect(mapCustomerInfo(null)).toEqual({
      unlimitedLives: false,
      removedAds: false,
      dailyBoosters: 0,
    });
  });
});
