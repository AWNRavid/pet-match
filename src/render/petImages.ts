import { PetType } from '../game/types';

/**
 * Where each pet's artwork lives.
 *
 * Kept in the render layer, not in src/game/pets.ts, for two reasons the project
 * already established:
 *
 * 1. README states src/game/ imports no React at all. Bundler asset handles are
 *    a render concern.
 * 2. Metro resolves `require()` at build time, so each path must be a literal —
 *    a template string built from the pet name cannot work. The audio registry in
 *    src/audio/sounds.ts hit the same wall and solved it the same way.
 *
 * A missing file yields null rather than throwing, so the board falls back to the
 * vector shapes instead of crashing. That mirrors how the audio layer treats a
 * missing sound file.
 */

/** Bundler handle for a pet's image, or null when it cannot be loaded. */
export type PetImageSource = number | null;

export function petImageSource(pet: PetType): PetImageSource {
  try {
    switch (pet) {
      case PetType.Cat:
        return require('../../assets/images/head-cat-image.png');
      case PetType.Dog:
        return require('../../assets/images/head-dog-image.png');
      case PetType.Rabbit:
        return require('../../assets/images/head-rabbit-image.png');
      case PetType.Bird:
        return require('../../assets/images/head-bird-image.png');
      case PetType.Turtle:
        return require('../../assets/images/head-turtle-image.png');
      case PetType.Hamster:
        return require('../../assets/images/head-hamster-image.png');
      default:
        return null;
    }
  } catch {
    // Not in the bundle. Stay on the vector shape rather than crash.
    return null;
  }
}

/**
 * Every pet that has artwork, in a fixed order.
 *
 * Exported so the canvas can load images with a stable number of hook calls, and
 * so a test can assert coverage across the whole enum — adding a seventh pet
 * without artwork should fail loudly rather than render a blank tile.
 */
export const PETS_WITH_IMAGES: readonly PetType[] = [
  PetType.Cat,
  PetType.Dog,
  PetType.Rabbit,
  PetType.Bird,
  PetType.Turtle,
  PetType.Hamster,
];
