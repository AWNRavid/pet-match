import React, { useMemo } from 'react';
import { Group } from '@shopify/react-native-skia';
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
}: AnimatedPetSpriteProps) {
  // Translate to the tile centre, scale about that centre, then draw the shape
  // which is authored around (0, 0).
  const transform = useDerivedValue(
    () => [{ translateX: anim.x.value }, { translateY: anim.y.value }, { scale: anim.scale.value }],
    [anim.x, anim.y, anim.scale],
  );

  // The pet drawing is a fixed tree of ~6 shapes that only depends on
  // pet/power/size. Memoising it means a cascade re-render — which fires often
  // as tiles spawn — reuses this tree instead of rebuilding every shape for
  // all 64 tiles. Pure CPU-side saving; the picture is identical.
  const body = useMemo(
    () => (
      <>
        <PetShape pet={pet} cx={0} cy={0} size={size} />
        <PowerBadge power={power} cx={0} cy={0} size={size} />
      </>
    ),
    [pet, power, size],
  );

  return (
    <Group transform={transform} opacity={anim.opacity}>
      {body}
    </Group>
  );
});
