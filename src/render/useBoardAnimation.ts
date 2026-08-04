import { useCallback, useRef, useState } from "react";
import {
  Easing,
  cancelAnimation,
  makeMutable,
  withDelay,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { getCell } from "../game/board";
import { petVisual } from "../game/pets";
import { Board, Cell, GameEvent, Position, PowerUp } from "../game/types";
import {
  ANIM,
  CLEAR_SCALE,
  SPAWN_SCALE,
  cascadePullback,
  fallDurationForDistance,
  stepSpeedFactor,
} from "./animationConfig";
import type { TileAnim } from "./AnimatedPetSprite";
import type { LiveParticle } from "./Particles";
import {
  BEAM_LIFE_MS,
  BOMB_REACH_MULTIPLIER,
  BOOSTER_BURST_COUNT,
  GRAVITY_FRACTION,
  HOLD_FRACTION,
  MAX_PARTICLES,
  PARTICLE_LIFE_MS,
  RAINBOW_COLORS,
  SHOCKWAVE_LIFE_MS,
  SHOCKWAVE_REACH,
  SPARKLE_LIFE_MS,
  SPARKLE_STAGGER_MS,
  beamGeometry,
  burstPattern,
  burstsAllowed,
  sparkleOrder,
} from "./particleLogic";
import { playSound } from "../audio/sounds";
import { cueForClear } from "../audio/soundLogic";
import { boosterMeta } from "../ui/boosterMeta";

export interface RenderTile {
  id: number;
  cell: Cell;
  anim: TileAnim;
}

interface Metrics {
  tileSize: number;
  padding: number;
}

/**
 * Easing curves.
 *
 * Falls default to linear in Reanimated, which is what made the drop look
 * mechanical: real objects accelerate. A gentle accelerate-then-overshoot
 * gives the tile weight and a small settle when it lands.
 */
const FALL_EASING = Easing.bezier(0.35, 0.0, 0.35, 1.15);
const SETTLE_EASING = Easing.out(Easing.quad);
/**
 * Clearing tiles: move most of the way early, then ease out.
 *
 * The clear had no easing at all, so it inherited Reanimated's default
 * inOut(quad) — which spends its first frames barely moving. Over a 200ms window
 * on a device dropping frames, the tile could still be near full size when it
 * was cut off, so the pop never registered. Front-loading the motion means the
 * shrink is unmistakable within the first frame or two.
 */
const CLEAR_EASING = Easing.out(Easing.cubic);

/** Recycled particle shared-value slots. See takeFromPool for why. */
const POOL_SIZE = MAX_PARTICLES + 24;

function centreOf(pos: Position, metrics: Metrics): { x: number; y: number } {
  return {
    x: metrics.padding + pos.col * metrics.tileSize + metrics.tileSize / 2,
    y: metrics.padding + pos.row * metrics.tileSize + metrics.tileSize / 2,
  };
}

function createAnim(x: number, y: number, opacity = 1, scale = 1): TileAnim {
  // makeMutable rather than useSharedValue: tiles are created inside callbacks
  // as the board refills, where hooks cannot be called.
  return {
    x: makeMutable(x),
    y: makeMutable(y),
    opacity: makeMutable(opacity),
    scale: makeMutable(scale),
  };
}

/**
 * Replays the engine's ordered event stream as animation.
 *
 * The engine resolves a whole move up front and returns the final board plus
 * the events that got there. This hook walks those events in order so the
 * player sees the intermediate steps, then hands the final board back to the
 * store once the animation finishes.
 *
 * Tiles are keyed by their stable engine id, so a tile keeps the same
 * SharedValues as it falls across the board.
 */
export function useBoardAnimation(metrics: Metrics) {
  const tilesRef = useRef<Map<number, RenderTile>>(new Map());
  const particlesRef = useRef<Map<number, LiveParticle>>(new Map());
  const particleIdRef = useRef(1);
  /** Pending burst-cleanup timers, so a level change can cancel them. */
  const burstTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  // Bumping this re-renders the canvas when the SET of tiles changes. Movement
  // alone never touches it — that runs entirely through SharedValues.
  const [version, setVersion] = useState(0);
  /**
   * Separate counter for particles.
   *
   * Particles come and go constantly during a cascade. Sharing one counter with
   * the tiles meant every burst re-rendered the whole sprite list, which
   * interrupted the in-flight fall animations — tiles froze mid-air and then
   * snapped into place. Keeping the two independent lets bursts appear without
   * disturbing anything else on the board.
   */
  const [particleVersion, setParticleVersion] = useState(0);
  const runningRef = useRef(false);

  const bump = useCallback(() => setVersion((value) => value + 1), []);
  const bumpParticles = useCallback(() => setParticleVersion((value) => value + 1), []);

  /**
   * Pre-allocated shared values for particles, reused instead of recreated.
   *
   * This is the main fix for clear-time jank. Measured on device with
   * `dumpsys gfxinfo`: 45.8% janky frames during play, 61 missed vsyncs, while
   * the GPU sat at 11ms in the 90th percentile — so the stall was CPU-side, not
   * drawing.
   *
   * The cause was here. Every clear allocated a fresh makeMutable per particle
   * axis: a 20-tile clear meant ~180 new JSI host objects plus ~180 animation
   * objects in ONE synchronous callback, then threw them all away 800ms later
   * for the GC to collect. Reanimated's own docs discourage makeMutable outside
   * a hook for exactly this reason.
   *
   * Sized above MAX_PARTICLES on purpose. burstsAllowed caps the DOT budget at
   * MAX_PARTICLES, but booster effects — up to 14 sparkles, two shockwave rings,
   * a beam — are spawned outside that budget. A pool of exactly MAX_PARTICLES
   * would wrap mid-clear and hand out a slot still driving a live particle,
   * which reads as a dot teleporting across the board. The headroom covers the
   * worst case (60 dots + 14 sparkles + 2 rings + 1 beam).
   */
  const poolRef = useRef<Array<{ x: SharedValue<number>; y: SharedValue<number>; opacity: SharedValue<number>; radius: SharedValue<number> }> | null>(null);
  const poolCursorRef = useRef(0);

  const takeFromPool = useCallback(() => {
    if (poolRef.current === null) {
      poolRef.current = Array.from({ length: POOL_SIZE }, () => ({
        x: makeMutable(0),
        y: makeMutable(0),
        opacity: makeMutable(0),
        radius: makeMutable(0),
      }));
    }
    const pool = poolRef.current;
    const slot = pool[poolCursorRef.current % pool.length]!;
    poolCursorRef.current += 1;
    // Cancel whatever the previous occupant was doing. Without this a recycled
    // slot inherits an in-flight animation and the new particle drifts off along
    // the old one's path.
    cancelAnimation(slot.x);
    cancelAnimation(slot.y);
    cancelAnimation(slot.opacity);
    cancelAnimation(slot.radius);
    return slot;
  }, []);

  /**
   * Sprays a short-lived burst of pet-coloured dots from a cleared tile.
   *
   * Colour comes from petVisual so a burst always matches the animal that just
   * popped — a separate palette would drift out of sync with the sprites.
   */
  const spawnBurst = useCallback(
    (centre: { x: number; y: number }, pet: number, count?: number) => {
      const visual = petVisual(pet as Parameters<typeof petVisual>[0]);
      const seeds = burstPattern(metrics.tileSize, count);
      const particles = particlesRef.current;

      // Track exactly the ids this burst created, so cleanup removes its own
      // particles rather than sweeping by opacity — a sweep would depend on
      // another burst arriving later to trigger it.
      const spawnedIds: number[] = [];

      const gravity = metrics.tileSize * GRAVITY_FRACTION;
      const holdMs = Math.round(PARTICLE_LIFE_MS * HOLD_FRACTION);
      const fadeMs = PARTICLE_LIFE_MS - holdMs;

      for (const seed of seeds) {
        const id = particleIdRef.current++;
        spawnedIds.push(id);
        // Recycled, not allocated. See takeFromPool.
        const { x, y, opacity } = takeFromPool();
        x.value = centre.x;
        y.value = centre.y;
        opacity.value = 1;

        particles.set(id, {
          id,
          anim: { x, y, opacity, radius: seed.radius, color: visual.color },
        });

        // Fly outward, then droop under a little gravity — reads as a real pop
        // rather than a mechanical ring expanding at constant speed.
        x.value = withTiming(centre.x + seed.dx, { duration: PARTICLE_LIFE_MS });
        y.value = withTiming(centre.y + seed.dy + gravity, { duration: PARTICLE_LIFE_MS });

        // Hold solid, THEN fade. The old version faded from the first frame, so
        // the dot was already half-gone by the time the eye found it.
        opacity.value = withSequence(withTiming(1, { duration: holdMs }), withTiming(0, { duration: fadeMs }));
      }

      const timer = setTimeout(() => {
        for (const id of spawnedIds) particles.delete(id);
        burstTimersRef.current.delete(timer);
        bumpParticles();
      }, PARTICLE_LIFE_MS + 60);
      burstTimersRef.current.add(timer);
    },
    [metrics.tileSize, bumpParticles, takeFromPool],
  );

  /**
   * An expanding ring at a booster's detonation point.
   *
   * This is what turns "a booster cleared some tiles" into "something exploded
   * here". A plain colour dot could never carry that; the growing hollow ring
   * does, and it costs one extra particle.
   */
  const spawnShockwave = useCallback(
    (centre: { x: number; y: number }, color: string, reachMultiplier: number = 1) => {
      const particles = particlesRef.current;
      const spawnedIds: number[] = [];

      // Two concentric rings: a bright white leading edge that reads instantly
      // against any pet colour, and a coloured trailing ring for character.
      // One ring alone was too easy to miss in a fast cascade.
      /*
       * Ring thickness.
       *
       * These were 0.14 and 0.10 of a tile — about 6dp and 4dp on a typical
       * phone. Verified on device: the rings DID draw, but at that width and
       * fading from the first frame they were simply too faint to notice, which
       * is why every booster looked like the tiles just vanished. Roughly
       * doubling them is what makes the blast read.
       */
      const rings: Array<{ color: string; startScale: number; width: number }> = [
        // { color: '#FFFFFF', startScale: 0.25, width: Math.max(7, metrics.tileSize * 0.26) },
        // { color, startScale: 0.15, width: Math.max(6, metrics.tileSize * 0.2) },
        { color: "#FFFFFF", startScale: 0.25, width: Math.max(7, metrics.tileSize * 0.4) },
        { color, startScale: 0.15, width: Math.max(6, metrics.tileSize * 0.3) },
      ];

      const reach = metrics.tileSize * SHOCKWAVE_REACH * reachMultiplier;

      for (const ring of rings) {
        const id = particleIdRef.current++;
        spawnedIds.push(id);

        const { x, y, opacity, radius } = takeFromPool();
        x.value = centre.x;
        y.value = centre.y;
        opacity.value = 1;
        radius.value = metrics.tileSize * ring.startScale;

        particles.set(id, {
          id,
          anim: { x, y, opacity, radius, color: ring.color, kind: "shockwave", strokeWidth: ring.width },
        });

        radius.value = withTiming(reach, { duration: SHOCKWAVE_LIFE_MS });
        // Hold solid, THEN fade — the same fix the dot particles already carry
        // (see HOLD_FRACTION). Fading linearly from the first frame left the ring
        // half-transparent before the eye could find it.
        opacity.value = withSequence(
          withTiming(1, { duration: Math.round(SHOCKWAVE_LIFE_MS * 0.35) }),
          withTiming(0, { duration: Math.round(SHOCKWAVE_LIFE_MS * 0.65) }),
        );
      }

      // Every spawn function bumps for itself. This one used to rely on its
      // caller doing it, which worked only because the one caller happened to.
      // spawnBeam now calls it too, and a spawn that silently fails to render is
      // the hardest kind of bug to see.
      bumpParticles();

      const timer = setTimeout(() => {
        for (const id of spawnedIds) particles.delete(id);
        burstTimersRef.current.delete(timer);
        bumpParticles();
      }, SHOCKWAVE_LIFE_MS + 60);
      burstTimersRef.current.add(timer);
    },
    [metrics.tileSize, bumpParticles, takeFromPool],
  );

  /**
   * A rocket's beam, sweeping the cleared row or column.
   *
   * Built from the extreme cleared tiles rather than the board edges, so a rocket
   * fired near an edge stops where the clear actually stopped.
   *
   * The `radius` SharedValue is reused as the sweep scale — the particle record
   * has no dedicated field for it, and adding one would touch every kind. It
   * grows 0.05 → 1 so the bar unfurls from the tap point instead of appearing
   * whole.
   */
  const spawnBeam = useCallback(
    (cleared: readonly Position[], origin: Position, color: string, horizontal: boolean) => {
      if (cleared.length === 0) return;
      const particles = particlesRef.current;

      // Extremes along the sweep axis define the span.
      let lo = cleared[0]!;
      let hi = cleared[0]!;
      for (const pos of cleared) {
        const v = horizontal ? pos.col : pos.row;
        if (v < (horizontal ? lo.col : lo.row)) lo = pos;
        if (v > (horizontal ? hi.col : hi.row)) hi = pos;
      }

      const geo = beamGeometry(centreOf(lo, metrics), centreOf(hi, metrics), metrics.tileSize, horizontal);

      const id = particleIdRef.current++;
      const { x, y, opacity, radius: growth } = takeFromPool();
      x.value = geo.cx;
      y.value = geo.cy;
      opacity.value = 1;
      growth.value = 0.05;

      particles.set(id, {
        id,
        anim: {
          x,
          y,
          opacity,
          radius: growth,
          color,
          kind: "beam",
          length: geo.length,
          thickness: geo.thickness,
          horizontal,
        },
      });

      // Unfurl fast, then fade: the sweep is the gesture, the fade is the exhaust.
      growth.value = withTiming(1, { duration: Math.round(BEAM_LIFE_MS * 0.35) });
      opacity.value = withSequence(
        withTiming(1, { duration: Math.round(BEAM_LIFE_MS * 0.35) }),
        withTiming(0, { duration: Math.round(BEAM_LIFE_MS * 0.65) }),
      );

      // A short ring at the launch point, so the rocket has a source.
      spawnShockwave(centreOf(origin, metrics), color, 0.5);

      // Without this the beam is added to the Map but never drawn: Particles
      // memoises its node list on [particles, version], and `particles` is a
      // mutated Map whose identity never changes — so `version` is the only
      // thing that can trigger the render.
      bumpParticles();

      const timer = setTimeout(() => {
        particles.delete(id);
        burstTimersRef.current.delete(timer);
        bumpParticles();
      }, BEAM_LIFE_MS + 60);
      burstTimersRef.current.add(timer);
    },
    [metrics, bumpParticles, spawnShockwave, takeFromPool],
  );

  /**
   * A rainbow's sparkles, spreading outward from the tapped tile.
   *
   * A rainbow clears every tile of one pet type, scattered anywhere on the board.
   * Lighting them all at once reads as a flat flash; ordering them by distance
   * makes it read as something travelling out from the tap.
   *
   * Colours cycle through the rainbow so the effect names itself.
   */
  const spawnSparkles = useCallback(
    (cleared: readonly Position[], origin: Position) => {
      if (cleared.length === 0) return;
      const particles = particlesRef.current;
      const spawnedIds: number[] = [];

      const ordered = sparkleOrder(cleared, origin);
      // Bounded so a big rainbow cannot flood the particle budget.
      const budget = Math.min(ordered.length, 14);
      let lastDelay = 0;

      for (let i = 0; i < budget; i++) {
        const pos = ordered[i]!;
        const centre = centreOf(pos, metrics);
        const delay = i * SPARKLE_STAGGER_MS;
        lastDelay = delay;

        const id = particleIdRef.current++;
        spawnedIds.push(id);

        const { x, y, opacity, radius } = takeFromPool();
        x.value = centre.x;
        y.value = centre.y;
        opacity.value = 0;
        radius.value = metrics.tileSize * 0.15;

        particles.set(id, {
          id,
          anim: {
            x,
            y,
            opacity,
            radius,
            color: RAINBOW_COLORS[i % RAINBOW_COLORS.length]!,
            kind: 'sparkle',
            strokeWidth: Math.max(4, metrics.tileSize * 0.13),
          },
        });

        radius.value = withDelay(delay, withTiming(metrics.tileSize * 0.7, { duration: SPARKLE_LIFE_MS }));
        opacity.value = withDelay(
          delay,
          withSequence(
            withTiming(1, { duration: Math.round(SPARKLE_LIFE_MS * 0.25) }),
            withTiming(0, { duration: Math.round(SPARKLE_LIFE_MS * 0.75) }),
          ),
        );
      }

      // Same reason as spawnBeam: the Map is mutated in place, so only a version
      // bump makes the new particles render.
      bumpParticles();

      const timer = setTimeout(
        () => {
          for (const id of spawnedIds) particles.delete(id);
          burstTimersRef.current.delete(timer);
          bumpParticles();
        },
        lastDelay + SPARKLE_LIFE_MS + 60,
      );
      burstTimersRef.current.add(timer);
    },
    [metrics, bumpParticles, takeFromPool],
  );

  /** Rebuilds every tile at its resting position, with no animation. */
  const resetToBoard = useCallback(
    (board: Board) => {
      const next = new Map<number, RenderTile>();
      for (let row = 0; row < board.rows; row++) {
        for (let col = 0; col < board.cols; col++) {
          const cell = getCell(board, { row, col });
          if (!cell) continue;
          const { x, y } = centreOf({ row, col }, metrics);
          next.set(cell.id, { id: cell.id, cell, anim: createAnim(x, y) });
        }
      }
      tilesRef.current = next;
      // A new board means any in-flight burst belongs to the old one. Cancel
      // their pending cleanups too, or a stale timer would fire into the new
      // level and delete nothing while still forcing a render.
      for (const timer of burstTimersRef.current) clearTimeout(timer);
      burstTimersRef.current.clear();
      particlesRef.current.clear();
      bumpParticles();
      bump();
    },
    [metrics, bump, bumpParticles],
  );

  /**
   * Drops tiles that are no longer on the board.
   *
   * Without this the map grows for the whole session — a long level would
   * accumulate thousands of orphaned SharedValues.
   */
  const pruneToBoard = useCallback(
    (board: Board) => {
      const live = new Set<number>();
      for (let row = 0; row < board.rows; row++) {
        for (let col = 0; col < board.cols; col++) {
          const cell = getCell(board, { row, col });
          if (cell) live.add(cell.id);
        }
      }

      const tiles = tilesRef.current;
      let changed = false;
      for (const id of [...tiles.keys()]) {
        if (!live.has(id)) {
          tiles.delete(id);
          changed = true;
        }
      }

      // Snap survivors to their final resting places and refresh their cell
      // data, so power-ups gained during the cascade render correctly.
      for (let row = 0; row < board.rows; row++) {
        for (let col = 0; col < board.cols; col++) {
          const cell = getCell(board, { row, col });
          if (!cell) continue;
          const { x, y } = centreOf({ row, col }, metrics);
          const existing = tiles.get(cell.id);
          if (existing) {
            existing.anim.x.value = x;
            existing.anim.y.value = y;
            existing.anim.opacity.value = 1;
            existing.anim.scale.value = 1;
            if (existing.cell !== cell) {
              existing.cell = cell;
              changed = true;
            }
          } else {
            tiles.set(cell.id, { id: cell.id, cell, anim: createAnim(x, y) });
            changed = true;
          }
        }
      }

      if (changed) bump();
    },
    [metrics, bump],
  );

  /**
   * Plays one move's events, then calls onComplete.
   *
   * Steps are sequenced with plain timers rather than chained animation
   * callbacks: the durations are known up front, and this keeps the ordering
   * logic on the JS thread where it is far easier to follow. The animations
   * themselves still run on the UI thread.
   */
  const playEvents = useCallback(
    (events: GameEvent[], startBoard: Board, finalBoard: Board, onComplete: () => void) => {
      if (runningRef.current) return;
      runningRef.current = true;

      const tiles = tilesRef.current;
      const timers: ReturnType<typeof setTimeout>[] = [];
      let cursor = 0;
      /**
       * Cascade step of the last event seen, so the gap between steps is added
       * once rather than once per event. Null until the first stepped event.
       */
      let lastStep: number | null = null;
      /** Where the current cascade step began, so its length can be measured. */
      let stepStartCursor = 0;
      /**
       * How long the fall in the current step lasts, so the refill that follows
       * can be pulled back to overlap it.
       */
      let lastFallDuration = 0;

      const at = (delay: number, fn: () => void) => {
        timers.push(setTimeout(fn, delay));
      };

      /**
       * Which tile id occupies each grid cell, simulated forward as events are
       * scheduled.
       *
       * Seeded from `startBoard` — the board the engine actually operated on —
       * rather than from on-screen coordinates. Animated positions are mid-
       * flight during a cascade, so reading them back would resolve the wrong
       * tile and paint stale pets and power-ups.
       */
      const occupancy = new Map<string, number>();
      const cellKey = (pos: Position) => `${pos.row},${pos.col}`;
      for (let row = 0; row < startBoard.rows; row++) {
        for (let col = 0; col < startBoard.cols; col++) {
          const cell = getCell(startBoard, { row, col });
          if (cell) occupancy.set(cellKey({ row, col }), cell.id);
        }
      }

      const tileAt = (pos: Position): RenderTile | undefined => {
        const id = occupancy.get(cellKey(pos));
        return id === undefined ? undefined : tiles.get(id);
      };

      // One cascade can award several power-ups; each must bind to a different
      // engine tile rather than all matching the first one found.
      const claimedPowerUps = new Set<number>();

      /*
       * Which cascade steps contain a real match.
       *
       * A trigger that shares its step with a match needs no dwell of its own —
       * the match's clear duration already holds the board. A trigger standing
       * alone (a tapped booster) does, or the fall scheduled after it starts
       * before the blast has been seen.
       */
      const stepsWithMatch = new Set<number>();
      for (const event of events) {
        if (event.type === "match") stepsWithMatch.add(event.step);
      }

      for (const event of events) {
        switch (event.type) {
          case "swap": {
            const fromCentre = centreOf(event.from, metrics);
            const toCentre = centreOf(event.to, metrics);
            const a = tileAt(event.from);
            const b = tileAt(event.to);

            if (a) {
              a.anim.x.value = withTiming(toCentre.x, { duration: ANIM.swap });
              a.anim.y.value = withTiming(toCentre.y, { duration: ANIM.swap });
            }
            if (b) {
              b.anim.x.value = withTiming(fromCentre.x, { duration: ANIM.swap });
              b.anim.y.value = withTiming(fromCentre.y, { duration: ANIM.swap });
            }

            // Reflect the swap so later events resolve the right tiles.
            if (a) occupancy.set(cellKey(event.to), a.id);
            else occupancy.delete(cellKey(event.to));
            if (b) occupancy.set(cellKey(event.from), b.id);
            else occupancy.delete(cellKey(event.from));

            cursor += ANIM.swap;
            break;
          }

          case "swapReverted": {
            // Slide out and back: tells a child "not that move" without words.
            const fromCentre = centreOf(event.from, metrics);
            const toCentre = centreOf(event.to, metrics);
            const a = tileAt(event.from);
            const b = tileAt(event.to);

            const bounce = (
              tile: RenderTile | undefined,
              target: { x: number; y: number },
              home: { x: number; y: number },
            ) => {
              if (!tile) return;
              // Out then back as ONE sequence. Two separate assignments to the
              // same shared value would not queue — the second overwrites the
              // first synchronously, so the outbound leg never renders and the
              // tile looks completely still.
              tile.anim.x.value = withSequence(
                withTiming(target.x, { duration: ANIM.swap }),
                withTiming(home.x, { duration: ANIM.swapBack }),
              );
              tile.anim.y.value = withSequence(
                withTiming(target.y, { duration: ANIM.swap }),
                withTiming(home.y, { duration: ANIM.swapBack }),
              );
            };
            bounce(a, toCentre, fromCentre);
            bounce(b, fromCentre, toCentre);
            // Occupancy is unchanged: both tiles end where they started.
            cursor += ANIM.swap + ANIM.swapBack;
            break;
          }

          case "match":
          case "powerUpTrigger": {
            const factor = stepSpeedFactor(event.step);
            const duration = Math.round(ANIM.clear * factor);
            const doomed: RenderTile[] = [];
            for (const pos of event.cleared) {
              const tile = tileAt(pos);
              if (tile) doomed.push(tile);
              occupancy.delete(cellKey(pos));
            }

            const isTrigger = event.type === "powerUpTrigger";
            const step = event.step;

            // A powerUpTrigger carries the detonation point; a shockwave there
            // makes a booster read as an explosion rather than a normal clear.
            const blastAt = event.type === "powerUpTrigger" ? centreOf(event.at, metrics) : null;

            at(cursor, () => {
              for (const tile of doomed) {
                // CLEAR_EASING, not the default. This was the one motion in the
                // file with no authored curve, and Reanimated's default
                // inOut(quad) starts slow — so on a frame that arrives late the
                // tile had barely moved before it vanished, which reads as a
                // teleport rather than a pop.
                tile.anim.scale.value = withTiming(CLEAR_SCALE, { duration, easing: CLEAR_EASING });
                tile.anim.opacity.value = withTiming(0, { duration, easing: CLEAR_EASING });
              }

              // A booster blast gets its own cue; ordinary clears rise in pitch
              // with cascade depth so a long chain feels like it is building.
              playSound(isTrigger ? "booster" : cueForClear(step), { step });

              /*
               * The blast, shaped by which booster fired.
               *
               * All four used to draw the same ring in the colour of the first
               * cleared pet — so a bomb over cats was orange and a bomb over
               * turtles was green, and nothing tied the effect to the booster.
               * `event.power` was already on the wire and simply discarded.
               *
               * Colour now comes from BOOSTER_META, which had the per-booster
               * colours authored all along but rendered nowhere.
               */
              if (blastAt && event.type === "powerUpTrigger") {
                const power = event.power;
                const color = boosterMeta(power)?.color ?? "#FFFFFF";
                switch (power) {
                  case PowerUp.RocketH:
                  case PowerUp.RocketV:
                    // Direction comes from the enum, not guessed from `cleared`:
                    // a single-tile clear would be ambiguous otherwise.
                    spawnBeam(event.cleared, event.at, color, power === PowerUp.RocketH);
                    break;
                  case PowerUp.Bomb:
                    spawnShockwave(blastAt, color, BOMB_REACH_MULTIPLIER);
                    break;
                  case PowerUp.Rainbow:
                    spawnSparkles(event.cleared, event.at);
                    break;
                  default:
                    spawnShockwave(blastAt, color);
                }
              }

              // Bursts are budgeted: a huge cascade would otherwise spawn
              // hundreds of particles exactly when the board is busiest. The
              // per-burst size must match what spawnBurst will actually spend.
              const allowed = burstsAllowed(
                particlesRef.current.size,
                doomed.length,
                isTrigger ? BOOSTER_BURST_COUNT : undefined,
              );
              for (let i = 0; i < allowed; i++) {
                const tile = doomed[i];
                if (!tile) continue;
                // Booster clears throw a fuller burst than an ordinary match.
                spawnBurst(
                  { x: tile.anim.x.value, y: tile.anim.y.value },
                  tile.cell.pet,
                  isTrigger ? BOOSTER_BURST_COUNT : undefined,
                );
              }
              // Particle-only render: the tiles keep animating undisturbed.
              if (allowed > 0 || blastAt) bumpParticles();
            });

            /*
             * Advance the clock.
             *
             * A trigger used to advance it by nothing, on the reasoning that a
             * trigger arriving alongside a match should play with it rather than
             * after. True for that case — but a TAPPED booster emits its trigger
             * first with no match beside it, so the following `fall` was
             * scheduled at the same instant and the tiles dropped through the
             * explosion. Nothing was visible.
             *
             * So: a trigger sharing a step with a match still costs nothing (the
             * match's own duration covers it), but a trigger standing alone buys
             * a short dwell for its blast to be seen.
             */
            if (event.type === "match") {
              cursor += duration;
            } else if (!stepsWithMatch.has(event.step)) {
              cursor += ANIM.boosterDwell;
            }
            break;
          }

          case "fall": {
            const moves = event.moves;

            for (const move of moves) {
              occupancy.delete(cellKey(move.from));
            }
            for (const move of moves) {
              occupancy.set(cellKey(move.to), move.id);
            }

            /*
             * The clock must cover the LATEST-FINISHING tile, not an average.
             *
             * Durations now vary per tile (see fallDurationForDistance), so the
             * worst case is start + duration for each move, maximised. Advancing
             * by anything less commits the board while a tile is still in the
             * air, and pruneToBoard hard-assigns positions — the freeze-then-snap
             * bug this comment has guarded since a fixed two-column guess caused
             * it.
             */
            let latestEnd = 0;
            for (const move of moves) {
              const stagger = move.to.col * ANIM.fallStaggerPerCol;
              const rows = Math.abs(move.to.row - move.from.row);
              latestEnd = Math.max(latestEnd, stagger + fallDurationForDistance(event.step, rows));
            }
            // Remembered so the refill after this fall can start before it ends.
            lastFallDuration = latestEnd;

            at(cursor, () => {
              for (const move of moves) {
                const tile = tiles.get(move.id);
                if (!tile) continue;
                const target = centreOf(move.to, metrics);
                const stagger = move.to.col * ANIM.fallStaggerPerCol;
                const rows = Math.abs(move.to.row - move.from.row);
                // Scaled by drop distance: a one-row nudge no longer hangs in the
                // air as long as a full-board drop.
                const duration = fallDurationForDistance(event.step, rows);
                // Accelerate downward with a tiny settle, so the tile has weight
                // instead of sliding at constant speed. Horizontal shifts (rare,
                // from diagonal gravity) just ease out.
                tile.anim.x.value = withDelay(stagger, withTiming(target.x, { duration, easing: SETTLE_EASING }));
                tile.anim.y.value = withDelay(stagger, withTiming(target.y, { duration, easing: FALL_EASING }));
              }
            });
            cursor += latestEnd;
            break;
          }

          case "spawn": {
            const factor = stepSpeedFactor(event.step);
            const duration = Math.round(ANIM.spawn * factor);
            const cells = event.cells;

            for (const spawned of cells) {
              occupancy.set(cellKey(spawned.at), spawned.id);
            }

            /*
             * Start the refill BEFORE the fall above it has finished.
             *
             * Waiting for the fall to complete left the board motionless between
             * the two, which is most of what made a cascade read as a sequence of
             * separate jerks. Real match-3 boards drop the new tiles while the
             * survivors are still moving.
             *
             * Clamped to the fall's own length, so a refill can never be scheduled
             * before the fall it overlaps has started — and never before zero.
             */
            const pullback = Math.min(
              lastFallDuration,
              Math.round(lastFallDuration * (1 - ANIM.fallSpawnOverlap)),
            );
            const spawnAt = Math.max(0, cursor - pullback);

            at(spawnAt, () => {
              // One quiet rustle for the whole refill, not one per tile.
              playSound("fall", { minGapMs: 140 });

              for (const spawned of cells) {
                const target = centreOf(spawned.at, metrics);
                // Enter from above the canvas so refills read as falling in.
                const anim = createAnim(target.x, -metrics.tileSize, 1, SPAWN_SCALE);
                // A refilled tile is always a plain pet. Reading the cell from
                // finalBoard would be wrong: by the end of the cascade that
                // position may hold a different tile, and inheriting its
                // power-up drew phantom rocket lines on ordinary pets.
                tiles.set(spawned.id, {
                  id: spawned.id,
                  cell: { pet: spawned.pet, power: PowerUp.None, id: spawned.id },
                  anim,
                });
                // Same weighted fall as any other dropping tile.
                anim.y.value = withTiming(target.y, { duration, easing: FALL_EASING });
                anim.scale.value = withTiming(1, { duration });
              }
              bump();
            });
            /*
             * The clock must reach where the refill ENDS, not merely advance by
             * its duration.
             *
             * Because the refill started `pullback` ms early, adding the full
             * duration would over-count by exactly that much — and under-counting
             * is the dangerous direction: pruneToBoard hard-assigns positions, so
             * a tile still in the air when the board commits freezes and snaps.
             * Computing the absolute end and taking the later of the two keeps
             * the guarantee the fall case documents.
             */
            cursor = Math.max(cursor, spawnAt + duration);
            // Consumed; a later step recomputes it from its own fall.
            lastFallDuration = 0;
            break;
          }

          case "powerUpSpawn": {
            /**
             * The engine replaces the match origin with a brand-new cell that
             * carries the power-up, then gravity may carry it elsewhere before
             * the cascade ends.
             *
             * Synthesising a tile here was the source of the phantom badges:
             * the invented tile sat at the origin while the engine's real one
             * fell away, so both were on screen and only one got reconciled.
             * Instead, find the engine's actual tile — matching by id — and
             * simply pop it into view where it currently is.
             */
            const spawnAt = event.at;
            const centre = centreOf(spawnAt, metrics);
            const spawnedPower = event.power;

            // Locate the engine's power-up tile on the final board.
            let realId: number | undefined;
            for (let row = 0; row < finalBoard.rows && realId === undefined; row++) {
              for (let col = 0; col < finalBoard.cols; col++) {
                const cell = getCell(finalBoard, { row, col });
                if (cell && cell.power === spawnedPower && !claimedPowerUps.has(cell.id)) {
                  realId = cell.id;
                  claimedPowerUps.add(cell.id);
                  break;
                }
              }
            }

            if (realId === undefined) {
              // The power-up was consumed by a later cascade step, so there is
              // nothing left to show. Skipping is correct — inventing a tile
              // here is exactly what drew badges on innocent pets.
              break;
            }

            const popId = realId;
            occupancy.set(cellKey(spawnAt), popId);

            at(cursor, () => {
              const tile = tiles.get(popId);
              if (!tile) return;
              tile.cell = { ...tile.cell, power: spawnedPower };
              // withSequence, not a nested withTiming in a callback: assigning
              // to the same shared value from its own completion callback
              // re-enters the setter on the UI thread and recurses forever.
              tile.anim.scale.value = withSequence(
                withTiming(1.25, { duration: 120 }),
                withTiming(1, { duration: 120 }),
              );
              bump();
            });
            void centre;
            break;
          }

          case "reshuffle":
          default:
            break;
        }

        /*
         * One gap per cascade STEP, not per event.
         *
         * This used to fire for match, fall AND spawn — three times per step,
         * 180ms instead of 60. The constant's own comment says "pause between
         * cascade steps", so that was never the intent, and it was the single
         * biggest contributor to a measured 1097ms of motionless board between a
         * clear and the next movement.
         *
         * Tracking the step number handles the shapes the engine actually emits:
         * a step with no refill, or a booster trigger that arrives alone.
         */
        // swap/swapReverted carry no step — they precede the cascade entirely.
        if ('step' in event && event.step !== lastStep) {
          if (lastStep !== null) {
            cursor += ANIM.stepGap;
            /*
             * Start the next cascade step BEFORE this one has finished settling.
             *
             * Steps used to run strictly back to back, which made a 4-step
             * cascade block input for ~2.5 seconds. Nothing in the data demands
             * that: the engine resolves the whole board up front, and fall moves
             * address tiles by id, so the next step is fully known while this one
             * is still animating.
             *
             * A tile caught by both steps is not a problem — the new withTiming
             * interpolates from wherever it currently is, so it curves mid-air
             * rather than landing and dropping again. That is what continuous
             * gravity looks like.
             *
             * cascadePullback clamps to the fall duration, so the next clear can
             * never fire before the tiles it is about to destroy have started
             * falling.
             */
            cursor = Math.max(0, cursor - cascadePullback(cursor - stepStartCursor, lastFallDuration));
          }
          lastStep = event.step;
          stepStartCursor = cursor;
        }
      }

      // Settle onto the authoritative board once the last animation lands.
      // pruneToBoard hard-assigns positions, so committing even slightly early
      // visibly snaps a tile mid-flight.
      at(cursor + ANIM.commitMargin, () => {
        pruneToBoard(finalBoard);
        runningRef.current = false;
        onComplete();
      });

      return () => {
        for (const timer of timers) clearTimeout(timer);
        runningRef.current = false;
      };
    },
    [metrics, pruneToBoard, bump, bumpParticles, spawnBurst, spawnShockwave, spawnBeam, spawnSparkles],
  );

  return {
    tiles: tilesRef.current,
    particles: particlesRef.current,
    version,
    particleVersion,
    resetToBoard,
    playEvents,
    isAnimating: () => runningRef.current,
  };
}

export type { SharedValue };
