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

  // Cue ball → ghost: the line to point the cue down.
  polylines.push({
    points: [cue.position.x, cue.position.y, plan.ghost.x, plan.ghost.y],
    color: theme.plan,
    width: theme.planWidth,
    dash: 18,
  });
  // Object ball → pocket: what this shot is for.
  polylines.push({
    points: [target.position.x, target.position.y, pocket.center.x, pocket.center.y],
    color: theme.plan,
    width: theme.planWidth,
    dash: 12,
  });

  circles.push({
    x: target.position.x,
    y: target.position.y,
    radius: r * 1.18,
    color: theme.plan,
    width: theme.planWidth,
  });
  circles.push({
    x: plan.ghost.x,
    y: plan.ghost.y,
    radius: r * 1.08,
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
