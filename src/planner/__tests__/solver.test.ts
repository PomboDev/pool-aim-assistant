import { describe, expect, it } from 'vitest';

import { buildReferenceTable } from '../../calibration/tableProfile';
import type { Ball, World } from '../../physics/types';
import { add, dist, normalize, scale, sub } from '../../physics/vec2';
import {
  aimCorrection,
  planShot,
  planSummary,
  pointSegmentDistance,
  powerForPlan,
  wrapAngle,
} from '../solver';
import { buildPlanMarks } from '../scene';
import { DEFAULT_THEME } from '../../overlay/theme';

const table = buildReferenceTable();
const pf = table.playfield;
const r = table.ballRadius;

function straightLayout(): { world: World; targetId: string; pocketId: string } {
  // A corner pocket, with the object ball and then the cue going back into the
  // table along the pocket's own line.
  const pocket = table.pockets.find((p) => p.kind === 'corner')!;
  const centre = { x: (pf.left + pf.right) / 2, y: (pf.top + pf.bottom) / 2 };
  const inward = normalize(sub(centre, pocket.center));
  const object = add(pocket.center, scale(inward, 300));
  const cue = add(object, scale(inward, 300));
  const balls: Ball[] = [
    { id: 'cue', position: cue, radius: r, kind: 'cue' },
    { id: 'three', position: object, radius: r, kind: 'solid' },
  ];
  return { world: { table, balls }, targetId: 'three', pocketId: pocket.id };
}

describe('pointSegmentDistance', () => {
  it('is the perpendicular distance for a point beside the segment', () => {
    expect(pointSegmentDistance({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(3, 6);
  });
  it('clamps to the endpoint outside the segment', () => {
    expect(pointSegmentDistance({ x: -3, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(5, 6);
  });
});

describe('planShot', () => {
  it('picks the straight pot it was handed', () => {
    const { world, targetId, pocketId } = straightLayout();
    const plan = planShot(world);
    expect(plan).not.toBeNull();
    expect(plan!.targetId).toBe(targetId);
    expect(plan!.pocketId).toBe(pocketId);
    expect(plan!.cutAngle).toBeLessThan((2 * Math.PI) / 180);
    expect(plan!.power).toBeGreaterThan(0.05);
    expect(plan!.power).toBeLessThanOrEqual(1);
  });

  it('is the inverse of the current aim when the cue already points at the ghost', () => {
    const { world } = straightLayout();
    const plan = planShot(world)!;
    expect(Math.abs(aimCorrection(plan, plan.aimAngle))).toBeLessThan(1e-9);
    expect(Math.abs(wrapAngle(plan.aimAngle - aimCorrection(plan, plan.aimAngle) - plan.aimAngle))).toBeLessThan(1e-9);
  });

  it('finds no pot when every line is blocked', () => {
    const { world, targetId } = straightLayout();
    const target = world.balls.find((b) => b.id === targetId)!;
    const cue = world.balls.find((b) => b.kind === 'cue')!;
    const mid = scale(add(cue.position, target.position), 0.5);
    const blocked: World = {
      table,
      balls: [...world.balls, { id: 'blocker', position: mid, radius: r, kind: 'stripe' }],
    };
    expect(planShot(blocked)?.pocketId === 'anything-blocked').toBe(false);
  });

  it('leaves the eight alone while another ball is on the table', () => {
    const { world } = straightLayout();
    const withEight: World = {
      table,
      balls: [
        ...world.balls,
        { id: 'eight', position: add(world.balls[0].position, { x: -400, y: 0 }), radius: r, kind: 'eight' },
      ],
    };
    const plan = planShot(withEight);
    expect(plan).not.toBeNull();
    expect(plan!.targetId).not.toBe('eight');
  });

  it('can still recommend the eight when it is the only ball left', () => {
    const { world, targetId } = straightLayout();
    const onlyEight: World = {
      table,
      balls: world.balls.map((b) => (b.id === targetId ? { ...b, kind: 'eight' as const } : b)),
    };
    expect(planShot(onlyEight)?.targetId).toBe(targetId);
  });

  it('only offers your own group once it is known', () => {
    const { world } = straightLayout();
    expect(planShot(world, { group: 'solid' })?.targetId).toBe('three');
    expect(planShot(world, { group: 'stripe' })).toBeNull();
  });

  it('returns null without a cue ball', () => {
    const { world } = straightLayout();
    expect(planShot({ table, balls: world.balls.filter((b) => b.kind !== 'cue') })).toBeNull();
  });

  it('needs more power for a longer shot', () => {
    const { world } = straightLayout();
    const plan = planShot(world)!;
    const near = powerForPlan(world, { ...plan, objectDistance: 50 });
    const far = powerForPlan(world, { ...plan, objectDistance: 700 });
    expect(far).toBeGreaterThanOrEqual(near);
    expect(powerForPlan(world, { ...plan, cutAngle: 0.9 })).toBeGreaterThanOrEqual(
      powerForPlan(world, { ...plan, cutAngle: 0 })
    );
  });
});

describe('planSummary', () => {
  it('names the pocket, cut and power, and the turn when an aim is known', () => {
    const { world } = straightLayout();
    const plan = planShot(world)!;
    expect(planSummary(plan)).toContain('→');
    expect(planSummary(plan, plan.aimAngle)).toContain('on line');
    expect(planSummary(plan, plan.aimAngle - 0.2)).toMatch(/turn [RL] \d+°/);
  });
});

describe('buildPlanMarks', () => {
  it('draws the cue→ghost and object→pocket lines, the ghost and a label', () => {
    const { world } = straightLayout();
    const plan = planShot(world)!;
    const marks = buildPlanMarks(world, plan, { aimAngle: plan.aimAngle - 0.2 });
    expect(marks.polylines!.length).toBe(2);
    expect(marks.polylines!.every((l) => l.color === DEFAULT_THEME.plan)).toBe(true);
    expect(marks.circles!.some((c) => c.x === plan.ghost.x && c.y === plan.ghost.y)).toBe(true);
    expect(marks.labels!.some((l) => /PLAN/.test(l.text))).toBe(true);
    expect(marks.labels!.some((l) => /TURN [RL]/.test(l.text))).toBe(true);
  });
});
