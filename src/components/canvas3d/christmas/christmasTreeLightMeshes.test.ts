// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { Matrix4, OrthographicCamera, Raycaster, Vector3 } from "three";
import { CHRISTMAS_TREE_LIGHT_LOOK, CHRISTMAS_TREE_LIGHT_WAVE, CHRISTMAS_TREE_WIRE } from "@/config/events/christmas.lights.config";
import { CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { CHRISTMAS_TREE_LIGHT_RENDER_BUDGETS, CHRISTMAS_TREE_LIGHT_TIERS, QUALITY_TIERS } from "@/config/performance.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { createTreeLightWave, startTreeLightWave, stepTreeLightWave } from "@/core/effects/treeLightWave";
import { growingTreeLayout } from "@/core/world/growingTreeLayout";
import { countTriangles } from "../geometry";
import {
  applyChristmasTreeLightPreset,
  applyChristmasTreeLights,
  createChristmasTreeLightAssets,
  visibleTreeLightRange,
  writeTreeLightBoost,
} from "./christmasTreeLightMeshes";

const layoutOf = (n: number, b: number) => growingTreeLayout(CHRISTMAS_TREE, { bandCount: n, band: b }, ZONE_STREAM_LOAD_RADIUS, CHRISTMAS_STAR_HEIGHT);
const create = (tier: (typeof QUALITY_TIERS)[number] = "HIGH") => createChristmasTreeLightAssets(CHRISTMAS_TREE, CHRISTMAS_TREE_LIGHT_TIERS[tier]);

describe("christmas tree light meshes (MFW-169)", () => {
  it.each(QUALITY_TIERS)("TM1 %s: every window fits the capacity and the budget; only the mounted bands have lights", (tier) => {
    const a = create(tier);
    const density = CHRISTMAS_TREE_LIGHT_TIERS[tier];
    const cap = a.bulbs.instanceMatrix.count;
    let worst = 0;
    for (let n = 1; n <= 12; n++) {
      for (let b = 1; b <= n; b++) {
        applyChristmasTreeLights(a, CHRISTMAS_TREE, layoutOf(n, b));
        expect(a.bulbs.count).toBeLessThanOrEqual(cap);
        expect(a.wire.count).toBe((a.bulbs.count / density.bulbsPerSwag) * density.wireSegmentsPerSwag);
        worst = Math.max(worst, a.bulbs.count * countTriangles(a.bulbs.geometry) + a.wire.count * countTriangles(a.wire.geometry));
      }
    }
    expect(worst).toBe({ HIGH: 3_424, MEDIUM: 3_424, LOW: 2_568 }[tier]);
    expect(worst).toBeLessThanOrEqual(CHRISTMAS_TREE_LIGHT_RENDER_BUDGETS[tier].maxTriangles);
    expect([a.bulbs, a.wire]).toHaveLength(CHRISTMAS_TREE_LIGHT_RENDER_BUDGETS[tier].maxDrawCalls);
    applyChristmasTreeLights(a, CHRISTMAS_TREE, layoutOf(250, 125));
    expect(a.bulbs.count).toBe(5 * 3 * 14 * density.bulbsPerSwag);
    a.dispose();
  });

  it("TM2 the wire is one closed ribbon per tier facing away from the trunk", () => {
    const a = create();
    applyChristmasTreeLights(a, CHRISTMAS_TREE, layoutOf(3, 3));
    const m = new Matrix4();
    const [x, y, z, end, start] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < 14 * 6; i++) {
      const at = a.wire.count - 14 * 6 + i; // the lowest tier
      a.wire.getMatrixAt(at, m);
      m.extractBasis(x, y, z);
      expect(y.length()).toBeCloseTo(CHRISTMAS_TREE_WIRE.width, 6);
      expect(m.determinant()).toBeGreaterThan(0); // front side out
      const centre = new Vector3().setFromMatrixPosition(m);
      expect(z.x * centre.x + z.z * centre.z).toBeGreaterThan(0);
      expect(z.y).toBeGreaterThan(0);
      if (i > 0) expect(start.copy(centre).addScaledVector(x, -1 / 2).distanceTo(end)).toBeLessThan(1e-5);
      end.copy(centre).addScaledVector(x, 1 / 2);
    }
    a.dispose();
  });

  it("TM8 every bulb faces out along its cone, so the surface does not cut its glow", () => {
    const a = create();
    applyChristmasTreeLights(a, CHRISTMAS_TREE, layoutOf(3, 3));
    const m = new Matrix4();
    const [x, y, z] = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < a.bulbs.count; i++) {
      a.bulbs.getMatrixAt(i, m);
      m.extractBasis(x, y, z);
      expect(m.determinant()).toBeCloseTo(1, 5);
      const at = new Vector3().setFromMatrixPosition(m).setY(0).normalize();
      expect(z.y).toBeGreaterThan(0);
      expect(z.clone().setY(0).normalize().dot(at)).toBeCloseTo(1, 5);
    }
    a.dispose();
  });

  it("TM3 neither mesh takes a tap, even straight in front of the camera", () => {
    const a = create();
    applyChristmasTreeLights(a, CHRISTMAS_TREE, layoutOf(1, 1));
    const m = new Matrix4();
    a.bulbs.getMatrixAt(0, m);
    const at = new Vector3().setFromMatrixPosition(m);
    const ray = new Raycaster(at.clone().multiplyScalar(2).setY(at.y), at.clone().setY(0).negate().normalize());
    expect(ray.intersectObjects([a.bulbs, a.wire])).toEqual([]);
    a.dispose();
  });

  it("TM4 a preset change sets uniforms only", () => {
    const a = create();
    const { material } = a.bulbs;
    const version = material.version;
    for (const preset of ["NIGHT", "DAY"] as const) {
      applyChristmasTreeLightPreset(a, preset);
      expect(material.uniforms.uLit.value).toBe(CHRISTMAS_TREE_LIGHT_LOOK[preset].lit);
      expect(material.uniforms.uGlow.value).toBe(CHRISTMAS_TREE_LIGHT_LOOK[preset].glow);
    }
    expect([CHRISTMAS_TREE_LIGHT_LOOK.DAY, CHRISTMAS_TREE_LIGHT_LOOK.NIGHT.lit]).toEqual([{ lit: 0, glow: 0 }, 1]);
    expect(material.version).toBe(version);
    a.dispose();
  });

  it("TM5 a wave rewrites the same boost buffer: brightest at the crest, zero again when idle", () => {
    const a = create();
    applyChristmasTreeLights(a, CHRISTMAS_TREE, layoutOf(3, 3));
    const buffer = a.boost.array;
    const wave = createTreeLightWave();
    startTreeLightWave(wave, 0, 8, false, CHRISTMAS_TREE_LIGHT_WAVE);
    stepTreeLightWave(wave, 0, CHRISTMAS_TREE_LIGHT_WAVE);
    stepTreeLightWave(wave, CHRISTMAS_TREE_LIGHT_WAVE.durationMs / 2, CHRISTMAS_TREE_LIGHT_WAVE);
    writeTreeLightBoost(a, wave);
    const lit = Array.from(buffer).slice(0, a.bulbs.count);
    expect(Math.max(...lit)).toBeGreaterThan(0.5);
    expect(Math.min(...lit)).toBe(0);
    writeTreeLightBoost(a, createTreeLightWave());
    expect(a.boost.array).toBe(buffer);
    expect(Array.from(buffer).every((v) => v === 0)).toBe(true);
    a.dispose();
  });

  it("TM6 the visible range follows the camera: the lights it sees on its own side, none when it looks away", () => {
    const a = create();
    applyChristmasTreeLights(a, CHRISTMAS_TREE, layoutOf(12, 6));
    const camera = new OrthographicCamera(-3, 3, 3, -3, 0.1, 100);
    const range = { low: 0, high: 0 };
    const focus = layoutOf(12, 6).focusY;
    camera.position.set(0, focus, 20);
    camera.lookAt(0, focus, 0);
    expect(visibleTreeLightRange(a, camera, range)).toBe(true);
    expect(range.low).toBeGreaterThanOrEqual(focus - 3);
    expect(range.high).toBeLessThanOrEqual(focus + 3);
    expect(range.high - range.low).toBeGreaterThan(3);
    camera.position.y += 500;
    expect(visibleTreeLightRange(a, camera, range)).toBe(false);
    a.dispose();
  });

  it("TM7 dispose frees both geometries, both materials and both meshes", () => {
    const a = create();
    const spies = [a.bulbs, a.bulbs.geometry, a.bulbs.material, a.wire, a.wire.geometry, a.wire.material].map((o) => {
      const spy = vi.fn();
      (o as unknown as { addEventListener(type: string, f: () => void): void }).addEventListener("dispose", spy);
      return spy;
    });
    a.dispose();
    for (const s of spies) expect(s).toHaveBeenCalledTimes(1);
  });
});
