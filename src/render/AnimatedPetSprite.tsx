import React, { useMemo } from 'react';
import { Group, type SkImage } from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { PetShape, PowerBadge } from './PetSprite';
import { PetType, PowerUp } from '../game/types';

export interface TileAnim {
  /** Centre position in canvas coordinates. */
  x: SharedValue<number>;
  y: SharedValue<number>;
  opacity: SharedValue<number>;
  scale: SharedValue<number>;
}

interface AnimatedPetSpriteProps {
  pet: PetType;
  power: PowerUp;
  size: number;
  anim: TileAnim;
  /**
   * Artwork for this pet, or null while it decodes.
   *
   * Passed in rather than loaded here on purpose. useImage is a hook, and there
   * is one instance of this component per tile — loading here would mean 64 hooks
   * fetching the same six images. BoardCanvas loads them once instead.
   */
  image?: SkImage | null;
}

/**
 * A pet whose position, opacity and scale come from Reanimated SharedValues.
 *
 * The shape itself is drawn once around the origin; a Group transform then
 * places and scales it. Because Skia accepts SharedValues directly as props
 * (SkiaProps wraps every prop in AnimatedProp), moving a tile costs no React
 * render at all — the whole animation stays on the UI thread. That matters on
 * the target hardware, which includes 3GB-RAM Android phones.
 */
export const AnimatedPetSprite = React.memo(function AnimatedPetSprite({
  pet,
  power,
  size,
  anim,
  image,
}: AnimatedPetSpriteProps) {
  // Translate to the tile centre, scale about that centre, then draw the shape
  // which is authored around (0, 0).
  const transform = useDerivedValue(
    () => [{ translateX: anim.x.value }, { translateY: anim.y.value }, { scale: anim.scale.value }],
    [anim.x, anim.y, anim.scale],
  );

  // The pet drawing depends only on pet/power/size/image. Memoising it means a
  // cascade re-render — which fires often as tiles spawn — reuses this tree
  // instead of rebuilding every shape for all 64 tiles. Pure CPU-side saving;
  // the picture is identical.
  //
  // `image` MUST stay in the deps. It arrives as null and becomes an SkImage once
  // decoding finishes, so omitting it would freeze every tile on the vector
  // fallback forever — the same silent-stale-render bug the particle layer hit
  // when a spawn did not bump its version.
  const body = useMemo(
    () => (
      <>
        <PetShape pet={pet} cx={0} cy={0} size={size} image={image} />
        <PowerBadge power={power} cx={0} cy={0} size={size} />
      </>
    ),
    [pet, power, size, image],
  );

  return (
    <Group transform={transform} opacity={anim.opacity}>
      {body}
    </Group>
  );
});
