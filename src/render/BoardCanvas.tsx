import React, { useMemo } from 'react';
import { Canvas, Group, RoundedRect, useImage } from '@shopify/react-native-skia';
import { Board, PetType, Position } from '../game/types';
import { AnimatedPetSprite } from './AnimatedPetSprite';
import { Particles, type LiveParticle } from './Particles';
import { petImageSource } from './petImages';
import type { RenderTile } from './useBoardAnimation';

interface BoardCanvasProps {
  board: Board;
  /** Canvas edge length in px; the board is always square. */
  size: number;
  selected: Position | null;
  /** Live tiles keyed by engine tile id, positioned by SharedValues. */
  tiles: Map<number, RenderTile>;
  /** Burst particles from cleared tiles. */
  particles: Map<number, LiveParticle>;
  /** Changes only when the SET of tiles changes, never on movement. */
  version: number;
  /**
   * Changes when particles are added or removed.
   *
   * Kept separate from `version` so a burst never re-renders the sprite list —
   * doing so interrupted the falling tiles' animations mid-flight.
   */
  particleVersion: number;
}

const BOARD_PADDING = 6;

export interface BoardMetrics {
  tileSize: number;
  padding: number;
}

export function boardMetrics(board: Board, size: number): BoardMetrics {
  const usable = size - BOARD_PADDING * 2;
  return { tileSize: usable / Math.max(board.rows, board.cols), padding: BOARD_PADDING };
}

/** Maps a touch point to a grid position, or null when outside the board. */
export function pointToPosition(board: Board, size: number, x: number, y: number): Position | null {
  const { tileSize, padding } = boardMetrics(board, size);
  const col = Math.floor((x - padding) / tileSize);
  const row = Math.floor((y - padding) / tileSize);
  if (row < 0 || row >= board.rows || col < 0 || col >= board.cols) return null;
  return { row, col };
}

/**
 * Renders the whole grid inside a single Skia Canvas.
 *
 * One canvas rather than 64 Views is the main performance decision here: the
 * target hardware includes cheap Android phones, where a per-tile View tree
 * drops frames during a big cascade.
 *
 * Tiles are drawn from the animation map rather than the board grid. That
 * inversion matters: a falling tile sits between two grid cells, so during an
 * animation the grid is no longer the source of truth for position.
 */
export const BoardCanvas = React.memo(function BoardCanvas({
  board,
  size,
  selected,
  tiles,
  particles,
  version,
  particleVersion,
}: BoardCanvasProps) {
  const { tileSize, padding } = useMemo(() => boardMetrics(board, size), [board, size]);

  /*
   * Pet artwork, loaded once for the whole board.
   *
   * Six calls, spelled out one per pet, because useImage is a hook: the call
   * count has to be identical on every render, so it cannot be looped. That also
   * rules out loading inside AnimatedPetSprite — there is one of those per tile,
   * which would mean 64 hooks fetching and decoding the same six images on
   * hardware the README already flags as a constraint (3GB Android phones).
   *
   * Each returns null until its asset finishes decoding; PetShape falls back to
   * the vector silhouette for that window.
   */
  const catImage = useImage(petImageSource(PetType.Cat));
  const dogImage = useImage(petImageSource(PetType.Dog));
  const rabbitImage = useImage(petImageSource(PetType.Rabbit));
  const birdImage = useImage(petImageSource(PetType.Bird));
  const turtleImage = useImage(petImageSource(PetType.Turtle));
  const hamsterImage = useImage(petImageSource(PetType.Hamster));

  const petImages = useMemo(
    () => ({
      [PetType.Cat]: catImage,
      [PetType.Dog]: dogImage,
      [PetType.Rabbit]: rabbitImage,
      [PetType.Bird]: birdImage,
      [PetType.Turtle]: turtleImage,
      [PetType.Hamster]: hamsterImage,
    }),
    [catImage, dogImage, rabbitImage, birdImage, turtleImage, hamsterImage],
  );

  const cells = useMemo(() => {
    const nodes: React.ReactNode[] = [];
    for (let row = 0; row < board.rows; row++) {
      for (let col = 0; col < board.cols; col++) {
        // Subtle checkerboard so the grid reads even where tiles are missing.
        const shade = (row + col) % 2 === 0 ? '#FFFFFF22' : '#FFFFFF11';
        nodes.push(
          <RoundedRect
            key={`bg-${row}-${col}`}
            x={padding + col * tileSize + 2}
            y={padding + row * tileSize + 2}
            width={tileSize - 4}
            height={tileSize - 4}
            r={8}
            color={shade}
          />,
        );
      }
    }
    return nodes;
  }, [board.rows, board.cols, tileSize, padding]);

  const sprites = useMemo(() => {
    const nodes: React.ReactNode[] = [];
    for (const tile of tiles.values()) {
      nodes.push(
        <AnimatedPetSprite
          key={tile.id}
          pet={tile.cell.pet}
          power={tile.cell.power}
          size={tileSize}
          anim={tile.anim}
          image={petImages[tile.cell.pet]}
        />,
      );
    }
    return nodes;
    // `version` is the intentional trigger: it changes when tiles are added or
    // removed. Movement never re-renders — it flows through SharedValues.
    //
    // `petImages` belongs here too: its identity changes once when the artwork
    // finishes decoding, and that one rebuild is what swaps every tile from the
    // vector fallback to the image.
  }, [tiles, tileSize, version, petImages]);

  return (
    <Canvas style={{ width: size, height: size }}>
      <Group>{cells}</Group>
      {selected ? (
        <RoundedRect
          x={padding + selected.col * tileSize + 1}
          y={padding + selected.row * tileSize + 1}
          width={tileSize - 2}
          height={tileSize - 2}
          r={10}
          color="#FFFFFF"
          style="stroke"
          strokeWidth={3}
        />
      ) : null}
      <Group>{sprites}</Group>
      {/* Drawn last so bursts sit above the pets, and inside this same Canvas
          rather than a second one — an extra surface would cost a composite
          every frame. */}
      <Particles particles={particles} version={particleVersion} />
    </Canvas>
  );
});
