import React from 'react';
import { Circle, Group, Path, RoundedRect } from '@shopify/react-native-skia';
import { petVisual } from '../game/pets';
import { PetType, PowerUp } from '../game/types';

interface PetSpriteProps {
  pet: PetType;
  power: PowerUp;
  /** Centre of the tile, in canvas coordinates. */
  cx: number;
  cy: number;
  /** Full tile size; the pet is drawn inset within it. */
  size: number;
  opacity?: number;
  scale?: number;
}

/**
 * Draws one pet as vector shapes.
 *
 * Each pet has a distinct silhouette on top of its distinct colour. That
 * redundancy is deliberate: around 8% of boys have a colour vision deficiency,
 * and the players are young children, so the board must stay readable when
 * colour alone cannot be relied on.
 */
export function PetShape({ pet, cx, cy, size }: { pet: PetType; cx: number; cy: number; size: number }) {
  const visual = petVisual(pet);
  const r = size * 0.3;
  const { color, accent } = visual;

  switch (visual.silhouette) {
    case 'pointyEars': {
      // Cat: triangular ears sitting on a round head.
      const ear = size * 0.2;
      const earY = cy - r * 0.72;
      const left = `M ${cx - r * 0.82} ${earY} L ${cx - r * 0.34} ${earY - ear} L ${cx - r * 0.05} ${earY + ear * 0.3} Z`;
      const right = `M ${cx + r * 0.82} ${earY} L ${cx + r * 0.34} ${earY - ear} L ${cx + r * 0.05} ${earY + ear * 0.3} Z`;
      return (
        <Group>
          <Path path={left} color={accent} />
          <Path path={right} color={accent} />
          <Circle cx={cx} cy={cy} r={r} color={color} />
          <Circle cx={cx - r * 0.36} cy={cy - r * 0.1} r={r * 0.13} color="#20140A" />
          <Circle cx={cx + r * 0.36} cy={cy - r * 0.1} r={r * 0.13} color="#20140A" />
        </Group>
      );
    }
    case 'floppyEars': {
      // Dog: long ears hanging down either side.
      const earW = r * 0.42;
      const earH = r * 1.05;
      return (
        <Group>
          <RoundedRect
            x={cx - r - earW * 0.55}
            y={cy - r * 0.45}
            width={earW}
            height={earH}
            r={earW * 0.5}
            color={accent}
          />
          <RoundedRect
            x={cx + r - earW * 0.45}
            y={cy - r * 0.45}
            width={earW}
            height={earH}
            r={earW * 0.5}
            color={accent}
          />
          <Circle cx={cx} cy={cy} r={r} color={color} />
          <Circle cx={cx} cy={cy + r * 0.34} r={r * 0.2} color={accent} />
          <Circle cx={cx - r * 0.34} cy={cy - r * 0.14} r={r * 0.12} color="#20140A" />
          <Circle cx={cx + r * 0.34} cy={cy - r * 0.14} r={r * 0.12} color="#20140A" />
        </Group>
      );
    }
    case 'longEars': {
      // Rabbit: two tall upright ears — the tallest silhouette on the board.
      const earW = r * 0.32;
      const earH = r * 1.15;
      return (
        <Group>
          <RoundedRect
            x={cx - r * 0.52}
            y={cy - r - earH * 0.72}
            width={earW}
            height={earH}
            r={earW * 0.5}
            color={accent}
          />
          <RoundedRect
            x={cx + r * 0.2}
            y={cy - r - earH * 0.72}
            width={earW}
            height={earH}
            r={earW * 0.5}
            color={accent}
          />
          <Circle cx={cx} cy={cy} r={r} color={color} />
          <Circle cx={cx - r * 0.32} cy={cy - r * 0.08} r={r * 0.12} color="#20140A" />
          <Circle cx={cx + r * 0.32} cy={cy - r * 0.08} r={r * 0.12} color="#20140A" />
        </Group>
      );
    }
    case 'beak': {
      // Bird: a wing and a pointed beak break the circular outline.
      const beak = `M ${cx + r * 0.78} ${cy} L ${cx + r * 1.5} ${cy + r * 0.2} L ${cx + r * 0.78} ${cy + r * 0.42} Z`;
      return (
        <Group>
          <Circle cx={cx} cy={cy} r={r} color={color} />
          <Path path={beak} color="#FFB300" />
          <Path
            path={`M ${cx - r * 0.1} ${cy - r * 0.1} Q ${cx - r * 0.95} ${cy + r * 0.15} ${cx - r * 0.12} ${cy + r * 0.62} Z`}
            color={accent}
          />
          <Circle cx={cx + r * 0.3} cy={cy - r * 0.24} r={r * 0.13} color="#20140A" />
        </Group>
      );
    }
    case 'shell': {
      // Turtle: hexagonal shell — the only angular silhouette.
      const hex: string[] = [];
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 2;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        hex.push(`${i === 0 ? 'M' : 'L'} ${x} ${y}`);
      }
      const inner: string[] = [];
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 2;
        const x = cx + Math.cos(angle) * r * 0.5;
        const y = cy + Math.sin(angle) * r * 0.5;
        inner.push(`${i === 0 ? 'M' : 'L'} ${x} ${y}`);
      }
      return (
        <Group>
          <Circle cx={cx} cy={cy + r * 0.62} r={r * 0.3} color={accent} />
          <Path path={`${hex.join(' ')} Z`} color={color} />
          <Path path={`${inner.join(' ')} Z`} color={accent} />
        </Group>
      );
    }
    case 'round':
    default: {
      // Hamster: wide cheeks make a squat, bottom-heavy shape.
      return (
        <Group>
          <Circle cx={cx} cy={cy} r={r} color={color} />
          <Circle cx={cx - r * 0.72} cy={cy + r * 0.22} r={r * 0.36} color={accent} />
          <Circle cx={cx + r * 0.72} cy={cy + r * 0.22} r={r * 0.36} color={accent} />
          <Circle cx={cx - r * 0.55} cy={cy - r * 0.66} r={r * 0.22} color={accent} />
          <Circle cx={cx + r * 0.55} cy={cy - r * 0.66} r={r * 0.22} color={accent} />
          <Circle cx={cx - r * 0.28} cy={cy - r * 0.06} r={r * 0.12} color="#20140A" />
          <Circle cx={cx + r * 0.28} cy={cy - r * 0.06} r={r * 0.12} color="#20140A" />
        </Group>
      );
    }
  }
}

/** Overlay marking a tile that carries a power-up. */
export function PowerBadge({ power, cx, cy, size }: { power: PowerUp; cx: number; cy: number; size: number }) {
  if (power === PowerUp.None) return null;
  const r = size * 0.3;

  if (power === PowerUp.Rainbow) {
    // A ring of colour arcs, readable as "all colours" without any text.
    const colors = ['#FF5252', '#FFB300', '#FFEB3B', '#4CAF50', '#2196F3', '#9C27B0'];
    return (
      <Group>
        {colors.map((color, index) => {
          const start = (Math.PI / 3) * index - Math.PI / 2;
          const end = start + Math.PI / 3;
          const x0 = cx + Math.cos(start) * r * 1.28;
          const y0 = cy + Math.sin(start) * r * 1.28;
          const x1 = cx + Math.cos(end) * r * 1.28;
          const y1 = cy + Math.sin(end) * r * 1.28;
          return (
            <Path
              key={color}
              path={`M ${x0} ${y0} A ${r * 1.28} ${r * 1.28} 0 0 1 ${x1} ${y1}`}
              color={color}
              style="stroke"
              strokeWidth={size * 0.09}
            />
          );
        })}
      </Group>
    );
  }

  if (power === PowerUp.Bomb) {
    return (
      <Circle
        cx={cx}
        cy={cy}
        r={r * 1.3}
        color="#37474F"
        style="stroke"
        strokeWidth={size * 0.08}
      />
    );
  }

  /**
   * Rockets: a double-headed arrow along the axis the rocket clears.
   *
   * A plain line did not communicate anything — players read it as a glitch
   * rather than a reward. Arrowheads make the direction of the blast explicit,
   * and the dark backing stripe keeps it legible over any pet colour.
   */
  const horizontal = power === PowerUp.RocketH;
  const len = r * 1.45;
  const head = r * 0.42;
  const shaft = horizontal
    ? `M ${cx - len} ${cy} L ${cx + len} ${cy}`
    : `M ${cx} ${cy - len} L ${cx} ${cy + len}`;

  // Arrowheads at both ends, pointing outward.
  const arrows = horizontal
    ? [
        `M ${cx - len} ${cy} L ${cx - len + head} ${cy - head * 0.8} L ${cx - len + head} ${cy + head * 0.8} Z`,
        `M ${cx + len} ${cy} L ${cx + len - head} ${cy - head * 0.8} L ${cx + len - head} ${cy + head * 0.8} Z`,
      ]
    : [
        `M ${cx} ${cy - len} L ${cx - head * 0.8} ${cy - len + head} L ${cx + head * 0.8} ${cy - len + head} Z`,
        `M ${cx} ${cy + len} L ${cx - head * 0.8} ${cy + len - head} L ${cx + head * 0.8} ${cy + len - head} Z`,
      ];

  return (
    <Group>
      {/* Dark backing so the white arrow reads on light pets too. */}
      <Path path={shaft} color="#20140A" style="stroke" strokeWidth={size * 0.17} />
      <Path path={shaft} color="#FFFFFF" style="stroke" strokeWidth={size * 0.09} />
      {arrows.map((path, index) => (
        <Group key={index}>
          <Path path={path} color="#20140A" style="stroke" strokeWidth={size * 0.08} />
          <Path path={path} color="#FFFFFF" />
        </Group>
      ))}
    </Group>
  );
}

export const PetSprite = React.memo(function PetSprite({
  pet,
  power,
  cx,
  cy,
  size,
  opacity = 1,
  scale = 1,
}: PetSpriteProps) {
  const body = (
    <Group>
      <PetShape pet={pet} cx={cx} cy={cy} size={size} />
      <PowerBadge power={power} cx={cx} cy={cy} size={size} />
    </Group>
  );

  if (scale === 1 && opacity === 1) return body;

  return (
    <Group opacity={opacity} transform={[{ translateX: cx }, { translateY: cy }, { scale }, { translateX: -cx }, { translateY: -cy }]}>
      {body}
    </Group>
  );
});
