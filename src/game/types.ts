/**
 * Core domain types for the match-3 engine.
 *
 * This module — and everything else in src/game/ — is pure TypeScript with no
 * React or React Native imports, so the whole engine is unit-testable without
 * rendering anything.
 */

/** The six playable pets. Each has both a unique colour and a unique silhouette. */
export enum PetType {
  Cat = 0,
  Dog = 1,
  Rabbit = 2,
  Bird = 3,
  Turtle = 4,
  Hamster = 5,
}

export const ALL_PETS: readonly PetType[] = [
  PetType.Cat,
  PetType.Dog,
  PetType.Rabbit,
  PetType.Bird,
  PetType.Turtle,
  PetType.Hamster,
];

/**
 * Special tiles created by larger matches. Kept separate from PetType so a tile
 * keeps its pet identity (and colour) while also carrying a power.
 */
export enum PowerUp {
  None = 0,
  /** From a match of 4 in a row — clears the whole row. */
  RocketH = 1,
  /** From a match of 4 in a column — clears the whole column. */
  RocketV = 2,
  /** From an L/T shaped match — clears a 3x3 area. */
  Bomb = 3,
  /** From a match of 5 in a line — clears every tile of one pet type. */
  Rainbow = 4,
}

/** A single board cell. `null` models a hole punched by a clear, before gravity runs. */
export interface Cell {
  pet: PetType;
  power: PowerUp;
  /** Stable identity so the render layer can animate a tile as it falls. */
  id: number;
}

export type Grid = (Cell | null)[][];

export interface Board {
  rows: number;
  cols: number;
  /** Indexed [row][col], row 0 is the top. */
  grid: Grid;
}

export interface Position {
  row: number;
  col: number;
}

/** A player swap between two orthogonally adjacent cells. */
export interface Move {
  from: Position;
  to: Position;
}

export type MatchShape = 'line3' | 'line4' | 'line5' | 'LT';

/** A group of >=3 connected same-pet cells found by the matcher. */
export interface MatchGroup {
  pet: PetType;
  positions: Position[];
  shape: MatchShape;
  /** Where a power-up should spawn, if this shape creates one. */
  origin: Position;
  awards: PowerUp;
}

/**
 * Ordered events emitted while resolving the board.
 *
 * The engine returns this stream instead of just a final board so the render
 * layer can replay the cascade as animation. This is what keeps game logic and
 * presentation fully decoupled.
 */
export type GameEvent =
  | { type: 'swap'; from: Position; to: Position }
  | { type: 'swapReverted'; from: Position; to: Position }
  | { type: 'match'; step: number; groups: MatchGroup[]; cleared: Position[]; scoreDelta: number }
  | { type: 'powerUpSpawn'; step: number; at: Position; power: PowerUp; pet: PetType }
  | { type: 'powerUpTrigger'; step: number; at: Position; power: PowerUp; cleared: Position[] }
  | { type: 'fall'; step: number; moves: { from: Position; to: Position; id: number }[] }
  | { type: 'spawn'; step: number; cells: { at: Position; pet: PetType; id: number }[] }
  | { type: 'reshuffle'; step: number };

export interface ResolveResult {
  board: Board;
  events: GameEvent[];
  score: number;
  /** Number of cascade iterations that produced matches. */
  cascadeSteps: number;
  totalCleared: number;
}
