import { PET_IMAGE_FRACTION } from './animationConfig';
import { PETS_WITH_IMAGES } from './petImages';
import { PetType } from '../game/types';

/**
 * Targets the pure parts of the artwork swap: coverage across the pet enum, and
 * the inset that keeps booster badges readable.
 *
 * petImageSource() itself calls require() on a PNG, which ts-jest cannot resolve
 * without a transformer for image assets — so it is deliberately not called here.
 * PETS_WITH_IMAGES is the testable half: it declares which pets are expected to
 * have artwork, and that list is what a seventh pet would have to join.
 */

describe('pet artwork coverage', () => {
  it('covers every pet in the enum', () => {
    // The real guard: adding a seventh pet without artwork fails here rather
    // than rendering a silently blank tile on the board.
    const allPets = Object.values(PetType).filter((v) => typeof v === 'number') as PetType[];
    expect([...PETS_WITH_IMAGES].sort()).toEqual([...allPets].sort());
  });

  it('lists each pet exactly once', () => {
    expect(new Set(PETS_WITH_IMAGES).size).toBe(PETS_WITH_IMAGES.length);
  });

  it('still expects six pets', () => {
    // Pinned so a change to the roster is a deliberate edit, not a surprise.
    expect(PETS_WITH_IMAGES).toHaveLength(6);
  });
});

describe('PET_IMAGE_FRACTION', () => {
  /** Badge geometry from PowerBadge: a ring at 1.3 × the nominal pet radius. */
  const BADGE_RING = 1.3 * 0.3;

  it('insets the artwork, leaving tile margin', () => {
    // Filling the tile is what would break the badges.
    expect(PET_IMAGE_FRACTION).toBeLessThan(1);
  });

  it('leaves the badge ring outside the artwork', () => {
    // The bomb circle and rainbow arcs have no dark backing of their own, so the
    // ring must fall on empty margin to stay legible. Artwork half-width must
    // therefore stay inside the ring radius.
    const artworkHalfWidth = PET_IMAGE_FRACTION / 2;
    expect(artworkHalfWidth).toBeLessThan(BADGE_RING);
  });

  it('draws the pet at least as large as the vector shape it replaces', () => {
    // The vector head was 0.6 × tile across (r = size * 0.3). Smaller than that
    // and the board would look emptier than before the swap — the opposite
    // failure from covering the badges.
    expect(PET_IMAGE_FRACTION).toBeGreaterThanOrEqual(0.6);
  });

  it('leaves a margin wide enough to actually see', () => {
    // Touching the ring is not enough clearance; the gap has to be visible at
    // ~43dp tiles. 2% of a tile is under a pixel.
    const margin = BADGE_RING - PET_IMAGE_FRACTION / 2;
    expect(margin).toBeGreaterThan(0.02);
  });
});
