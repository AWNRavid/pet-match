import { createBoard } from './board';
import { createRng } from './rng';
import { applyMove, ensurePlayableBoard, findValidMoves } from './resolver';
import { LEVELS } from './levels';

/**
 * Guards level balance against the failure that hand-written thresholds hid:
 * scores DROP in later levels (a six-pet board cascades far less than a
 * four-pet one), so thresholds that rise with level number make the last
 * levels impossible to complete.
 *
 * The simulated player is deliberately mediocre — it always takes a middling
 * legal move rather than hunting for the best one. If even this player can
 * reach one star, a real child can.
 */
function simulate(level: (typeof LEVELS)[number]): { total: number; played: number } {
  const generated = createBoard(level.rows, level.cols, createRng(level.seed), level.petPool);
  let { board } = ensurePlayableBoard(generated, createRng(level.seed + 1), level.petPool);

  let total = 0;
  let played = 0;
  for (let move = 0; move < level.moves; move++) {
    const options = findValidMoves(board, level.petPool);
    if (options.length === 0) break;
    const chosen = options[Math.floor(options.length / 2)];
    if (!chosen) break;

    const result = applyMove(board, chosen, createRng(level.seed * 7919 + move), level.petPool);
    if (!result.accepted) break;
    total += result.score;
    board = result.board;
    played++;
  }
  return { total, played };
}

describe('level balance', () => {
  it.each(LEVELS.map((level) => [level.id, level]))(
    'level %i is completable without buying anything',
    (_id, level) => {
      const { total } = simulate(level as (typeof LEVELS)[number]);
      const oneStar = (level as (typeof LEVELS)[number]).starThresholds[0];
      // The core promise of the design: every level clears with no purchase.
      expect(total).toBeGreaterThanOrEqual(oneStar);
    },
  );

  it.each(LEVELS.map((level) => [level.id, level]))(
    'level %i can reach three stars',
    (_id, level) => {
      const { total } = simulate(level as (typeof LEVELS)[number]);
      const threeStar = (level as (typeof LEVELS)[number]).starThresholds[2];
      expect(total).toBeGreaterThanOrEqual(threeStar);
    },
  );

  it('requires more moves to reach three stars than to merely pass', () => {
    /**
     * Regression guard for a real bug: the level used to end the instant the
     * one-star target was hit, which made two and three stars unreachable —
     * every level scored exactly one star no matter how well it was played.
     *
     * If passing and three-starring happened on the same move, the higher
     * stars would be decorative. This asserts there is genuine room to climb.
     */
    const level = LEVELS[0];
    if (!level) throw new Error('no levels defined');

    const generated = createBoard(level.rows, level.cols, createRng(level.seed), level.petPool);
    let { board } = ensurePlayableBoard(generated, createRng(level.seed + 1), level.petPool);

    let score = 0;
    let movesToPass: number | null = null;
    let movesToThreeStar: number | null = null;

    for (let move = 0; move < level.moves; move++) {
      const options = findValidMoves(board, level.petPool);
      const chosen = options[Math.floor(options.length / 2)];
      if (!chosen) break;

      const result = applyMove(board, chosen, createRng(level.seed * 7919 + move), level.petPool);
      if (!result.accepted) break;
      score += result.score;
      board = result.board;

      if (movesToPass === null && score >= level.starThresholds[0]) movesToPass = move + 1;
      if (movesToThreeStar === null && score >= level.starThresholds[2]) {
        movesToThreeStar = move + 1;
        break;
      }
    }

    expect(movesToPass).not.toBeNull();
    expect(movesToThreeStar).not.toBeNull();
    expect(movesToThreeStar as number).toBeGreaterThan(movesToPass as number);
  });

  it('keeps thresholds strictly increasing within each level', () => {
    for (const level of LEVELS) {
      const [one, two, three] = level.starThresholds;
      expect(two).toBeGreaterThan(one);
      expect(three).toBeGreaterThan(two);
    }
  });

  it('lets every level be played to its move limit or a natural end', () => {
    for (const level of LEVELS) {
      const { played } = simulate(level);
      // A level that deadlocks immediately would be unplayable.
      expect(played).toBeGreaterThan(0);
    }
  });
});
