import React from 'react';
/*
 * Only plain shapes are imported, deliberately.
 *
 * Blur and the gradient shaders were tried and removed: a shape whose paint
 * comes from a nested element draws nothing here, and fails silently, which cost
 * a full debugging round to find. Every particle is a flat shape with its colour
 * in its own props — the same vocabulary the rest of the render layer uses.
 */
import { Circle, Group, RoundedRect } from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

export interface ParticleAnim {
  x: SharedValue<number>;
  y: SharedValue<number>;
  opacity: SharedValue<number>;
  /** For a dot, the fixed radius. For a shockwave or sparkle, the animated one. */
  radius: number | SharedValue<number>;
  color: string;
  /**
   * The shape to draw.
   *
   * Each exists because a plain dot could not convey what it needs to:
   * - `shockwave`: a growing hollow ring — a bomb's blast front.
   * - `beam`: a bar sweeping a row or column — a rocket's path.
   * - `sparkle`: a soft glowing point — one tile caught by a rainbow.
   */
  kind?: 'dot' | 'shockwave' | 'beam' | 'sparkle';
  /** Stroke width for a shockwave. */
  strokeWidth?: number;
  /** Beam only: full length along its axis, and thickness across it. */
  length?: number;
  thickness?: number;
  /** Beam only: true for a horizontal sweep. */
  horizontal?: boolean;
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

/**
 * A rocket's beam: a bar sweeping the cleared row or column.
 *
 * Same Group-carries-the-transform structure as Dot and Shockwave, for the reason
 * documented above. The rectangle is drawn around the origin so the Group's
 * translate places it, and `scale` animates the sweep — growing from a sliver at
 * the tap point to the full span, which reads as travelling rather than appearing.
 */
const Beam = React.memo(function Beam({ anim }: { anim: ParticleAnim }) {
  const growth = anim.radius as SharedValue<number>;
  const length = anim.length ?? 0;
  const thickness = anim.thickness ?? 4;
  const horizontal = anim.horizontal ?? true;

  const transform = useDerivedValue(
    () => [
      { translateX: anim.x.value },
      { translateY: anim.y.value },
      // Only the sweep axis scales; the thickness stays constant.
      { scaleX: horizontal ? growth.value : 1 },
      { scaleY: horizontal ? 1 : growth.value },
    ],
    [anim.x, anim.y, growth],
  );

  const w = horizontal ? length : thickness;
  const h = horizontal ? thickness : length;

  /*
   * A bare RoundedRect with a colour prop and NO child elements.
   *
   * The first version nested a <Blur> inside it and drew nothing at all on
   * device — the rocket appeared to have only the small launch ring. Same class
   * of failure the Shockwave comment above records: this renderer draws the
   * plain, childless shape reliably and quietly skips shapes whose paint comes
   * from a nested element. Effects go in the shape's own props or not at all.
   */
  return (
    <Group transform={transform} opacity={anim.opacity}>
      <RoundedRect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        r={thickness / 2}
        color={anim.color}
      />
    </Group>
  );
});

/**
 * A rainbow's sparkle: a bright ring blooming on one cleared tile.
 *
 * The first version was a Circle whose colour came from a nested
 * <RadialGradient>, with no `color` prop of its own. It drew nothing — the
 * rainbow booster had no visible effect at all. Same lesson as the Beam and the
 * Shockwave before it: this renderer wants a plain shape with its paint in its
 * own props, and silently skips one whose paint is a child element.
 *
 * A stroked ring rather than a filled dot, so a sparkle cannot be mistaken for
 * the burst particles that fly at the same moment.
 */
const Sparkle = React.memo(function Sparkle({ anim }: { anim: ParticleAnim }) {
  const source = anim.radius as SharedValue<number>;
  const transform = useDerivedValue(
    () => [{ translateX: anim.x.value }, { translateY: anim.y.value }],
    [anim.x, anim.y],
  );
  const r = useDerivedValue(() => source.value, [source]);

  return (
    <Group transform={transform} opacity={anim.opacity}>
      <Circle
        cx={0}
        cy={0}
        r={r}
        color={anim.color}
        style="stroke"
        strokeWidth={anim.strokeWidth ?? 5}
      />
    </Group>
  );
});

/** Draws one particle, choosing the shape by kind. */
const Particle = React.memo(function Particle({ anim }: { anim: ParticleAnim }) {
  switch (anim.kind) {
    case 'shockwave':
      return <Shockwave anim={anim} />;
    case 'beam':
      return <Beam anim={anim} />;
    case 'sparkle':
      return <Sparkle anim={anim} />;
    default:
      return <Dot anim={anim} />;
  }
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
