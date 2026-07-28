import React from 'react';
import { Circle, Group } from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

export interface ParticleAnim {
  x: SharedValue<number>;
  y: SharedValue<number>;
  opacity: SharedValue<number>;
  /** For a dot, the fixed radius. For a shockwave, the animated radius. */
  radius: number | SharedValue<number>;
  color: string;
  /**
   * A shockwave is a growing hollow ring rather than a filled dot — the burst
   * of energy at a booster's detonation point that a plain dot cannot convey.
   */
  kind?: 'dot' | 'shockwave';
  /** Stroke width for a shockwave. */
  strokeWidth?: number;
}

export interface LiveParticle {
  id: number;
  anim: ParticleAnim;
}

/**
 * A flying dot from a clear burst. Radius is a constant; position and fade are
 * SharedValues, so the dot costs no React render while it plays.
 */
const Dot = React.memo(function Dot({ anim }: { anim: ParticleAnim }) {
  const transform = useDerivedValue(
    () => [{ translateX: anim.x.value }, { translateY: anim.y.value }],
    [anim.x, anim.y],
  );
  return (
    <Group transform={transform} opacity={anim.opacity}>
      <Circle cx={0} cy={0} r={typeof anim.radius === 'number' ? anim.radius : 0} color={anim.color} />
    </Group>
  );
});

/**
 * An expanding hollow ring — the shockwave at a booster's detonation point.
 *
 * Mirrors the Dot exactly: a Group carries the transform and opacity, and the
 * Circle sits at the origin. The one difference is that its radius animates, so
 * it comes through a useDerivedValue. Earlier attempts that passed cx/cy/r/
 * opacity straight to a bare stroked Circle never drew — matching the proven
 * Dot structure is what makes it appear.
 */
const Shockwave = React.memo(function Shockwave({ anim }: { anim: ParticleAnim }) {
  const source = anim.radius as SharedValue<number>;
  const transform = useDerivedValue(
    () => [{ translateX: anim.x.value }, { translateY: anim.y.value }],
    [anim.x, anim.y],
  );
  const r = useDerivedValue(() => source.value, [source]);

  return (
    <Group transform={transform} opacity={anim.opacity}>
      <Circle cx={0} cy={0} r={r} color={anim.color} style="stroke" strokeWidth={anim.strokeWidth ?? 4} />
    </Group>
  );
});

/** Draws one particle, choosing the shape by kind. */
const Particle = React.memo(function Particle({ anim }: { anim: ParticleAnim }) {
  return anim.kind === 'shockwave' ? <Shockwave anim={anim} /> : <Dot anim={anim} />;
});

/**
 * Draws every live particle.
 *
 * Rendered inside the board's existing Canvas rather than a second one: a
 * separate canvas would mean another GPU surface to composite every frame.
 */
export const Particles = React.memo(function Particles({
  particles,
  version,
}: {
  particles: Map<number, LiveParticle>;
  version: number;
}) {
  // `version` changes only when particles are added or removed; movement flows
  // through SharedValues and never re-renders this list.
  const nodes = React.useMemo(
    () => [...particles.values()].map((p) => <Particle key={p.id} anim={p.anim} />),
    [particles, version],
  );

  return <Group>{nodes}</Group>;
});
