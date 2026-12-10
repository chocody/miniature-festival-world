import { Color, Matrix4, Quaternion, Vector3, type InstancedMesh } from "three";
import { describe, expect, it } from "vitest";
import { FIREWORK_LOOK, FIREWORK_SNOW_LOOK, FIREWORK_STARS_LOOK } from "@/config/gimmicks.config";
import { EFFECT_POOL_CAPS } from "@/config/performance.config";
import { createObjectPoolManager, fireworkDurationMs } from "@/core/effects";
import { createEffectFrameScratch, createFireworkMesh, fireworkInstancesPerBurst, writeFireworkInstances } from "./effectMeshes";

/* MFW-164: the per-event firework styles — Christmas snow and New Year rising stars — on the one pooled firework mesh. */

const caps = EFFECT_POOL_CAPS.HIGH;
const position = (mesh: InstancedMesh, i: number) => {
  const m = new Matrix4();
  mesh.getMatrixAt(i, m);
  const p = new Vector3();
  m.decompose(p, new Quaternion(), new Vector3());
  return p;
};
const colorAt = (mesh: InstancedMesh, i: number) => {
  const c = new Color();
  mesh.getColorAt(i, c);
  return c;
};

describe("firework styles (MFW-164)", () => {
  it("FS1 classic is the default and unchanged; stars add one instance per rising star; the others ignore risingStars", () => {
    const classic = createFireworkMesh(2, 8);
    expect(classic.style).toBe("classic");
    expect(classic.risingStars).toBe(0);
    expect(classic.capacity).toBe(2 * fireworkInstancesPerBurst(8));
    const stars = createFireworkMesh(2, 8, "stars", 5);
    expect(stars.capacity).toBe(2 * (fireworkInstancesPerBurst(8) + 5));
    expect(fireworkInstancesPerBurst(8, 5)).toBe(fireworkInstancesPerBurst(8) + 5);
    const snow = createFireworkMesh(2, 8, "snow", 5);
    expect(snow.risingStars).toBe(0);
    expect(snow.capacity).toBe(2 * fireworkInstancesPerBurst(8));
    expect(() => createFireworkMesh(1, 8, "stars", -1)).toThrow(RangeError);
    expect(() => createFireworkMesh(1, 8, "stars", 1.5)).toThrow(RangeError);
  });

  it("FS2 snow: white / ice-blue flakes that fall below the classic sparks at the same age", () => {
    const age = FIREWORK_LOOK.shellRiseMs + FIREWORK_LOOK.burstMs * 0.75;
    const run = (style: "classic" | "snow") => {
      const e = createFireworkMesh(1, 8, style);
      const pool = createObjectPoolManager(caps).firework;
      Object.assign(pool.acquire(0).state, { x: 0, y: 0, z: 0, paletteIndex: 0 });
      writeFireworkInstances(e, pool, age, false, createEffectFrameScratch());
      return e;
    };
    const classic = run("classic");
    const snow = run("snow");
    const meanY = (m: InstancedMesh) => {
      let s = 0;
      for (let i = 0; i < m.count; i++) s += position(m, i).y;
      return s / m.count;
    };
    expect(snow.mesh.count).toBeGreaterThan(0);
    expect(meanY(snow.mesh)).toBeLessThan(meanY(classic.mesh) - FIREWORK_SNOW_LOOK.fallDistance * 0.5);
    const allowed = FIREWORK_SNOW_LOOK.palette.map((hex) => new Color(hex));
    for (let i = 0; i < snow.mesh.count; i++) {
      const c = colorAt(snow.mesh, i);
      expect(allowed.some((a) => Math.abs(a.r - c.r) + Math.abs(a.g - c.g) + Math.abs(a.b - c.b) < 1e-5)).toBe(true);
    }
  });

  it("FS3 stars: during the shell rise the stars fly beside it, in the gold palette, within riseHeight and spread", () => {
    const e = createFireworkMesh(1, 8, "stars", 4);
    const pool = createObjectPoolManager(caps).firework;
    Object.assign(pool.acquire(0).state, { x: 1, y: 0.5, z: -2, paletteIndex: 0 });
    const scratch = createEffectFrameScratch();
    // after the last star left (staggerMs), still in the shell phase
    const age = Math.min(FIREWORK_STARS_LOOK.staggerMs + 50, FIREWORK_LOOK.shellRiseMs - 1);
    expect(writeFireworkInstances(e, pool, age, false, scratch)).toBe(1);
    const stars = 4;
    expect(e.mesh.count).toBe(stars + 1 + FIREWORK_LOOK.shellTrailCount);
    const gold = FIREWORK_STARS_LOOK.palette.map((hex) => new Color(hex));
    for (let i = 0; i < stars; i++) {
      const p = position(e.mesh, i);
      expect(p.y).toBeGreaterThan(0.5);
      expect(p.y).toBeLessThanOrEqual(0.5 + FIREWORK_STARS_LOOK.riseHeight);
      expect(Math.hypot(p.x - 1, p.z + 2)).toBeLessThanOrEqual(FIREWORK_STARS_LOOK.spread + 1e-9);
      const c = colorAt(e.mesh, i);
      expect(gold.some((a) => Math.abs(a.r - c.r) + Math.abs(a.g - c.g) + Math.abs(a.b - c.b) < 1e-5)).toBe(true);
    }
    expect(writeFireworkInstances(e, pool, fireworkDurationMs(false), false, scratch)).toBe(0);
    expect(e.mesh.count).toBe(0);
  });

  it("FS4 reduced motion: no rising stars, the snow burst is the static starburst", () => {
    const stars = createFireworkMesh(1, 8, "stars", 4);
    const pool = createObjectPoolManager(caps).firework;
    pool.acquire(0);
    writeFireworkInstances(stars, pool, 0, true, createEffectFrameScratch());
    expect(stars.mesh.count).toBe(16); // the static sparks only (head + tail × 8), no star
    const snow = createFireworkMesh(1, 8, "snow");
    const pool2 = createObjectPoolManager(caps).firework;
    pool2.acquire(0);
    const scratch = createEffectFrameScratch();
    writeFireworkInstances(snow, pool2, 0, true, scratch);
    const first = position(snow.mesh, 0);
    writeFireworkInstances(snow, pool2, FIREWORK_LOOK.reducedMotionHoldMs / 2, true, scratch);
    expect(position(snow.mesh, 0).distanceTo(first)).toBe(0);
  });

  it("FS5 no allocation per launch: the same mesh and the same instance arrays across launches", () => {
    const e = createFireworkMesh(caps.firework, 8, "stars", 4);
    const matrices = e.mesh.instanceMatrix.array;
    const pool = createObjectPoolManager(caps).firework;
    const scratch = createEffectFrameScratch();
    for (let k = 0; k < 10; k++) {
      pool.acquire(k * 400);
      writeFireworkInstances(e, pool, k * 400 + 100, false, scratch);
    }
    expect(e.mesh.instanceMatrix.array).toBe(matrices);
    expect(e.mesh.count).toBeLessThanOrEqual(e.capacity);
  });
});
