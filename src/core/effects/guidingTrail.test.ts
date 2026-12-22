import { describe, expect, it } from "vitest";
import { CHRISTMAS_GUIDING_STAR_TRAIL as SPEC } from "@/config/events/christmas.guidingStar.config";
import { CHRISTMAS_GUIDING_STAR_TIERS, QUALITY_TIERS } from "@/config/performance.config";
import { createGuidingStar, type GuidingStarView } from "./guidingStar";
import {
  burstGuidingTrail,
  clearGuidingTrail,
  createGuidingTrail,
  stepGuidingTrail,
  writeGuidingSparkAt,
  type GuidingSparkFrame,
} from "./guidingTrail";

const makeView = (): GuidingStarView => ({ yawRad: 0, depth: 10, yawLeftRad: 0, elevationRad: 0.35, halfWidth: 2, halfHeight: 5, flying: false });

function run(capacity: number, dtMs: number, forMs: number) {
  const trail = createGuidingTrail(capacity);
  const star = { ...createGuidingStar(), phase: "lead" as const, radius: 2, drop: 1 };
  const view = makeView();
  let most = 0;
  stepGuidingTrail(trail, star, 0, view, SPEC);
  for (let t = 0; t < forMs; t += dtMs) {
    star.clockMs += dtMs;
    star.leadRad += dtMs / 2_000;
    stepGuidingTrail(trail, star, dtMs, view, SPEC);
    most = Math.max(most, trail.pool.activeCount);
  }
  return { trail, star, view, most };
}

describe("guiding star trail (MFW-170)", () => {
  it.each(QUALITY_TIERS)("GT1 %s: the trail leaves room for the burst; together they fill the pool and never more", (tier) => {
    const { sparkles } = CHRISTMAS_GUIDING_STAR_TIERS[tier];
    const { trail, star, most } = run(sparkles, 16, 3_000);
    expect(most).toBeGreaterThan(sparkles * 0.45);
    expect(most).toBeLessThanOrEqual(Math.ceil(sparkles * SPEC.trailShare) + 1);
    burstGuidingTrail(trail, star, SPEC);
    expect(trail.pool.activeCount).toBeGreaterThan(sparkles * 0.85);
    expect(trail.pool.activeCount).toBeLessThanOrEqual(sparkles);
  });

  it("GT2 the same number of sparkles at any frame rate, spread along the way", () => {
    const fine = run(40, 8, 640);
    const rough = run(40, 64, 640);
    expect(Math.abs(fine.trail.made - rough.trail.made)).toBeLessThanOrEqual(1);
    const angles = Array.from({ length: 40 }, (_, i) => rough.trail.pool.entryAt(i))
      .filter((e) => e.active)
      .map((e) => e.state.angleRad)
      .sort((a, b) => a - b);
    for (let i = 1; i < angles.length; i++) expect(angles[i] - angles[i - 1]).toBeGreaterThan(0.005);
  });

  it("GT3 the camera's travel carries the sparkles along, less than all of it", () => {
    const { trail, star, view } = run(20, 16, 200);
    const e = Array.from({ length: 20 }, (_, i) => trail.pool.entryAt(i)).find((x) => x.active)!;
    const { angleRad, depth } = e.state;
    view.yawRad += 1;
    view.depth -= 20;
    stepGuidingTrail(trail, star, 0, view, SPEC);
    expect(e.state.angleRad - angleRad).toBeCloseTo(SPEC.carry, 9);
    expect(e.state.depth - depth).toBeCloseTo(-20 * SPEC.carry, 9);
  });

  it("GT4 it ends by itself once the star is gone; a clear ends it at once; the pool states are reused", () => {
    const { trail, star, view } = run(20, 16, 500);
    const states = Array.from({ length: 20 }, (_, i) => trail.pool.entryAt(i).state);
    burstGuidingTrail(trail, star, SPEC);
    const ended = { ...star, phase: "idle" as const, clockMs: star.clockMs + Math.max(SPEC.lifeMs, SPEC.burstLifeMs) };
    stepGuidingTrail(trail, ended, 16, view, SPEC);
    expect(trail.pool.activeCount).toBe(0);
    burstGuidingTrail(trail, star, SPEC);
    clearGuidingTrail(trail);
    expect(trail.pool.activeCount).toBe(0);
    expect(Array.from({ length: 20 }, (_, i) => trail.pool.entryAt(i).state)).toEqual(states);
    states.forEach((s, i) => expect(trail.pool.entryAt(i).state).toBe(s));
  });

  it("GT5 a sparkle drifts out to its end and shrinks to nothing", () => {
    const out: GuidingSparkFrame = { right: 0, up: 0, size: 0 };
    const spark = { angleRad: 0, depth: 0, radius: 0, right: 0.5, up: -0.2, size: 1, lifeMs: 600, phase: 0 };
    writeGuidingSparkAt(spark, 0, SPEC, out);
    expect([out.right, out.up]).toEqual([0, -0]);
    expect(out.size).toBeCloseTo(SPEC.size, 9);
    writeGuidingSparkAt(spark, 300, SPEC, out);
    expect(out.right).toBeGreaterThan(0.25);
    expect(out.size).toBeGreaterThan(0);
    writeGuidingSparkAt(spark, 600, SPEC, out);
    expect(out).toEqual({ right: 0.5, up: -0.2, size: 0 });
  });
});
