/**
 * Draws the planner's chosen shot.
 *
 * A different colour and a dashed stroke separates this from the prediction
 * that follows the cue the player is actually aiming. The planner's cue→ghost
 * line is the only line to copy; the ghost ring says where the cue must be at
 * impact, and the line from the object ball to the pocket says where it goes.
 */

import type { OverlayScene } from '../../modules/overlay-native/src/OverlayNative.types';
import { resolveTheme, type OverlayTheme } from '../overlay/theme';
import type { World } from '../physics/types';
import { add, normalize, scale, sub } from '../physics/vec2';
import { aimCorrection, type ShotPlan } from './solver';

export interface PlanSceneOptions {
  /** The game's current aim, if it is known. Adds the turn hint. */
  aimAngle?: number | null;
  theme?: Partial<OverlayTheme>;
}

export function buildPlanMarks(
  world: World,
  plan: ShotPlan,
  options: PlanSceneOptions = {}
): OverlayScene {
  const theme = resolveTheme(options.theme);
  const cue = world.balls.find((b) => b.kind === 'cue');
  const target = world.balls.find((b) => b.id === plan.targetId);
  const pocket = world.table.pockets.find((p) => p.id === plan.pocketId);
  if (!cue || !target || !pocket) return { polylines: [], circles: [], labels: [] };

  const r = world.table.ballRadius;
  const polylines = [];
  const circles = [];
  const labels = [];

  // Screen capture sees our own overlay too. The ball detector works on a
  // distance transform of the non-cloth mask, so a line drawn across a ball
  // splits it in two and the ball disappears. Start both lines at the ball's
  // rim (not its centre) and keep the rings outside the ball's face.
  const aimDir = normalize(sub(plan.ghost, cue.position));
  const cueRim = add(cue.position, scale(aimDir, r * 1.4));
  const objectDir = normalize(sub(pocket.center, target.position));
  const targetRim = add(target.position, scale(objectDir, r * 1.4));

  // Cue ball → ghost: the line to point the cue down.
  polylines.push({
    points: [cueRim.x, cueRim.y, plan.ghost.x, plan.ghost.y],
    color: theme.plan,
    width: theme.planWidth,
    dash: 18,
  });
  // Object ball → pocket: what this shot is for.
  polylines.push({
    points: [targetRim.x, targetRim.y, pocket.center.x, pocket.center.y],
    color: theme.plan,
    width: theme.planWidth,
    dash: 12,
  });

  circles.push({
    x: target.position.x,
    y: target.position.y,
    radius: r * 1.35,
    color: theme.plan,
    width: theme.planWidth,
  });
  circles.push({
    x: plan.ghost.x,
    y: plan.ghost.y,
    radius: r * 1.3,
    color: theme.plan,
    width: theme.planWidth,
  });
  circles.push({
    x: pocket.center.x,
    y: pocket.center.y,
    radius: pocket.captureRadius,
    color: theme.plan,
    width: theme.planWidth,
  });

  const cut = Math.round((plan.cutAngle * 180) / Math.PI);
  const power = Math.round(plan.power * 100);
  labels.push({
    x: plan.ghost.x + r * 1.5,
    y: plan.ghost.y - r * 1.5,
    text: `PLAN ${cut}° · ${power}%`,
    color: theme.plan,
    size: theme.textSize,
  });

  if (options.aimAngle !== null && options.aimAngle !== undefined) {
    const delta = aimCorrection(plan, options.aimAngle);
    const deg = Math.abs((delta * 180) / Math.PI);
    const text =
      deg < 1.2 ? 'ON LINE' : `TURN ${delta > 0 ? 'R' : 'L'} ${deg.toFixed(0)}°`;
    labels.push({
      x: cue.position.x - r * 3,
      y: cue.position.y - r * 2.2,
      text,
      color: theme.plan,
      size: theme.textSize,
    });
  }

  return { polylines, circles, labels };
}
