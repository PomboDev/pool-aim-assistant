/**
 * Best-shot solver.
 *
 * Enumerates every (object ball, pocket) pair, derives the ghost-ball position
 * from the line between them, and keeps the pairs whose cue-ball and object-ball
 * paths are both clear. Pure geometry: no pixels, no React, no simulation.
 */

import {
  DEFAULT_CUE_POWER,
  TABLE_WIDTH_CM,
  freeRunDistance,
  launchSpeed,
} from '../physics/gamePhysics';
import type { Ball, Pocket, World } from '../physics/types';
import {
  add,
  dist,
  dot,
  len,
  normalize,
  scale,
  sub,
  type Vec2,
} from '../physics/vec2';

export interface ShotPlan {
  targetId: string;
  pocketId: string;
  pocketLabel: string;
  targetKind: Ball['kind'];
  /** Where the cue-ball centre must be at the instant of impact. */
  ghost: Vec2;
  /** Screen-space direction (radians) from the cue ball to the ghost. */
  aimAngle: number;
  /** Angle between cue travel and object travel, radians. */
  cutAngle: number;
  cueDistance: number;
  objectDistance: number;
  /** Larger is better. Only meaningful for comparing plans on one table. */
  score: number;
  /** Suggested power on the game's 0..1 meter. */
  power: number;
}

export interface ShotPlanOptions {
  /** Only offer balls of this group. Omit to consider either group. */
  group?: 'solid' | 'stripe' | null;
  /** Largest cut angle worth offering, in radians. Default 72°. */
  maxCutAngle?: number;
  /**
   * How clear a path has to be, in ball radii. Slightly under 2 so a round
   * number of pixels does not rule out a shot the game itself would let pass.
   */
  minClearanceRadii?: number;
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

/** Shortest distance from p to the segment a→b. */
export function pointSegmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 < 1e-12) return dist(p, a);
  const t = clamp(dot(sub(p, a), ab) / l2, 0, 1);
  return dist(p, add(a, scale(ab, t)));
}

/**
 * Is the straight run from a to b free of every ball except the named ones?
 *
 * The moving ball has radius r, so an obstacle's centre has to stay at least
 * 2r off the line. Ball centres are the only thing that matters — the table's
 * own rails are handled by the caller requiring both ends inside the playfield.
 */
function isClear(
  a: Vec2,
  b: Vec2,
  balls: readonly Ball[],
  radius: number,
  ignoreIds: readonly string[],
  clearanceRadii: number
): boolean {
  const limit = radius * clearanceRadii;
  for (const ball of balls) {
    if (ignoreIds.includes(ball.id)) continue;
    if (pointSegmentDistance(ball.position, a, b) < limit) return false;
  }
  return true;
}

/** Turn a pocket's position into a short label: TL, TR, BL, BR, T, B. */
export function pocketLabel(pocket: Pocket, world: World): string {
  const pf = world.table.playfield;
  const cx = (pf.left + pf.right) / 2;
  const cy = (pf.top + pf.bottom) / 2;
  const p = pocket.center;
  if (pocket.kind === 'side') {
    return Math.abs(p.x - cx) > Math.abs(p.y - cy)
      ? p.x < cx
        ? 'L'
        : 'R'
      : p.y < cy
        ? 'T'
        : 'B';
  }
  return `${p.y < cy ? 'T' : 'B'}${p.x < cx ? 'L' : 'R'}`;
}

/**
 * Smallest power on the game's meter that gets the cue ball to the ghost and
 * the object ball to the pocket, with the shot's cut angle taken into account.
 *
 * This is the free-run model, not the tick simulator: the cue's speed falls
 * with distance, the struck ball leaves with the normal component of what is
 * left, and both have to cover their leg. The pocket's suction is ignored, so
 * the number reads a touch high — which is the side to err on when the player
 * still has to pick a power.
 */
export function powerForPlan(
  world: World,
  plan: Pick<ShotPlan, 'cueDistance' | 'objectDistance' | 'cutAngle'>,
  cuePower: number = DEFAULT_CUE_POWER
): number {
  const widthPx = world.table.playfield.right - world.table.playfield.left;
  const pxPerCm = widthPx / TABLE_WIDTH_CM;
  const cueCm = plan.cueDistance / pxPerCm;
  const objectCm = plan.objectDistance / pxPerCm;
  const cosCut = Math.max(0.0001, Math.cos(plan.cutAngle));

  const afterDistance = (speed: number, d: number): number => {
    const total = freeRunDistance(speed);
    if (total <= d) return 0;
    return speed * Math.sqrt(1 - d / total);
  };

  const pots = (power: number): boolean => {
    const v = launchSpeed(power, cuePower);
    const vImpact = afterDistance(v, cueCm);
    if (vImpact <= 0) return false;
    return freeRunDistance(vImpact * cosCut) >= objectCm;
  };

  if (!pots(1)) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (pots(mid)) hi = mid;
    else lo = mid;
  }
  return clamp(hi, 0.05, 1);
}

/**
 * Pick the most makeable pot on the table.
 *
 * The eight is left out while any other ball is there: a solver that tells you
 * to shoot the eight on the first shot of the rack is worse than one that says
 * nothing. `kind === 'unknown'` is allowed — the detector sometimes cannot tell
 * solid from stripe and the geometry is still worth having.
 */
export function planShot(
  world: World,
  options: ShotPlanOptions = {}
): ShotPlan | null {
  const cue = world.balls.find((b) => b.kind === 'cue');
  if (!cue) return null;

  const others = world.balls.filter(
    (b) => b.id !== cue.id && b.kind !== 'cue' && b.id !== cue.id
  );
  if (others.length === 0) return null;

  let targets: Ball[];
  if (options.group) {
    // Once a group is known, only its balls are legal targets; the eight only
    // becomes available after the last one of them has gone.
    targets = others.filter((b) => b.kind === options.group);
    if (targets.length === 0) targets = others.filter((b) => b.kind === 'eight');
  } else {
    const nonEight = others.filter((b) => b.kind !== 'eight');
    targets = nonEight.length > 0 ? nonEight : others;
  }

  const radius = world.table.ballRadius;
  const pf = world.table.playfield;
  const width = pf.right - pf.left;
  const maxCut = options.maxCutAngle ?? (72 * Math.PI) / 180;
  const minCos = Math.cos(maxCut);
  const clearanceRadii = options.minClearanceRadii ?? 1.95;

  let best: ShotPlan | null = null;

  for (const target of targets) {
    for (const pocket of world.table.pockets) {
      const toPocket = sub(pocket.center, target.position);
      const objectDistance = len(toPocket);
      if (objectDistance < radius) continue;
      const objectDir = scale(toPocket, 1 / objectDistance);

      // The ghost ball sits behind the object ball on the pocket line.
      const ghost = sub(target.position, scale(objectDir, 2 * radius));
      const toGhost = sub(ghost, cue.position);
      const cueDistance = len(toGhost);
      if (cueDistance < radius) continue;
      const aimDir = scale(toGhost, 1 / cueDistance);

      const cosCut = dot(aimDir, objectDir);
      if (cosCut <= minCos) continue;

      // Ghost has to fit inside the cushions at all.
      if (
        ghost.x < pf.left + radius ||
        ghost.x > pf.right - radius ||
        ghost.y < pf.top + radius ||
        ghost.y > pf.bottom - radius
      ) {
        continue;
      }

      if (
        !isClear(cue.position, ghost, world.balls, radius, [cue.id, target.id], clearanceRadii)
      ) {
        continue;
      }
      if (
        !isClear(target.position, pocket.center, world.balls, radius, [target.id], clearanceRadii)
      ) {
        continue;
      }

      const cutAngle = Math.acos(clamp(cosCut, -1, 1));
      // Lower difficulty wins: a fat cut costs much more than a few inches,
      // a long object-ball roll costs more than moving the cue ball, side
      // pockets are a little less forgiving than corners.
      const cueFrac = cueDistance / width;
      const objectFrac = objectDistance / width;
      const difficulty =
        (1 - cosCut) * 2.4 +
        cueFrac * 0.7 +
        objectFrac * 1.1 +
        (pocket.kind === 'side' ? 0.12 : 0);
      const score = 1 / (0.05 + difficulty);

      const candidate: ShotPlan = {
        targetId: target.id,
        pocketId: pocket.id,
        pocketLabel: pocketLabel(pocket, world),
        targetKind: target.kind,
        ghost,
        aimAngle: Math.atan2(toGhost.y, toGhost.x),
        cutAngle,
        cueDistance,
        objectDistance,
        score,
        power: 0.5,
      };
      candidate.power = powerForPlan(world, candidate);
      if (!best || candidate.score > best.score) best = candidate;
    }
  }

  return best;
}

/** Fold a signed angle difference into (-π, π]. */
export function wrapAngle(a: number): number {
  let x = a;
  while (x <= -Math.PI) x += Math.PI * 2;
  while (x > Math.PI) x -= Math.PI * 2;
  return x;
}

/**
 * How far the player has to turn the cue from its current aim to the plan.
 *
 * Positive = clockwise on screen (+x right, +y down): "turn right".
 */
export function aimCorrection(plan: ShotPlan, aimAngle: number): number {
  return wrapAngle(plan.aimAngle - aimAngle);
}

/** One line for the panel: which ball, which pocket, how hard, which way to turn. */
export function planSummary(
  plan: ShotPlan,
  aimAngle: number | null = null
): string {
  const cut = Math.round((plan.cutAngle * 180) / Math.PI);
  const power = Math.round(plan.power * 100);
  const base = `${plan.targetKind} → ${plan.pocketLabel} · cut ${cut}° · power ${power}%`;
  if (aimAngle === null) return base;
  const delta = (aimCorrection(plan, aimAngle) * 180) / Math.PI;
  if (Math.abs(delta) < 1.2) return `${base} · on line`;
  return `${base} · turn ${delta > 0 ? 'R' : 'L'} ${Math.abs(delta).toFixed(0)}°`;
}
