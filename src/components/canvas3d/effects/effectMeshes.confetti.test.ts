// @vitest-environment node
import { Matrix4, Raycaster, Vector3, type Intersection, type Material } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_CONFETTI_LOOK as LOOK, NEW_YEAR_CONFETTI_PALETTE as PALETTE } from "@/config/events/newYear.fx.config";
import { createObjectPool, type ConfettiState } from "@/core/effects";
import { SCENE_OBJECT_NAMES } from "../sceneObjectNames";
import {
  createConfettiMesh,
  createEffectFrameScratch,
  createFireworkMesh,
  disposeEffectMesh,
  writeConfettiInstances,
} from "./effectMeshes";

afterEach(() => vi.restoreAllMocks());

const MATERIAL_KEYS = ["type", "blending", "transparent", "depthWrite", "toneMapped"] as const;
const materialKeys = (m: Material) => MATERIAL_KEYS.map((k) => (m as unknown as Record<string, unknown>)[k]);

function poolWithBurst(x: number, y: number, z: number, startedAtMs: number) {
  const pool = createObjectPool<ConfettiState>(1, () => ({ x: 0, y: 0, z: 0, paletteIndex: 0 }));
  const e = pool.acquire(startedAtMs);
  e.state.x = x;
  e.state.y = y;
  e.state.z = z;
  e.state.paletteIndex = 1;
  return { pool, entry: e };
}

describe("confetti mesh (MFW-149)", () => {
  it("EC1 capacity = bursts × pieces; named; idle = count 0 and invisible; instanceColor set; no raycast; the firework's material", () => {
    const c = createConfettiMesh(2, 8, PALETTE);
    expect(c.capacity).toBe(16);
    expect(c.piecesPerBurst).toBe(8);
    expect(c.mesh.name).toBe(SCENE_OBJECT_NAMES.confetti);
    expect(c.mesh.count).toBe(0);
    expect(c.mesh.visible).toBe(false);
    expect(c.mesh.instanceColor).not.toBeNull();
    const hits: Intersection[] = [];
    c.mesh.raycast(new Raycaster(new Vector3(0, 10, 0), new Vector3(0, -1, 0)), hits);
    expect(hits).toHaveLength(0);
    const fw = createFireworkMesh(1, 4);
    expect(materialKeys(c.mesh.material as Material)).toEqual(materialKeys(fw.mesh.material as Material));
    expect(c.palette).toHaveLength(PALETTE.length);
    disposeEffectMesh(c);
    disposeEffectMesh(fw);
  });

  it("EC2 mid-life: one burst drawn near its origin; at durationMs the entry is released and the mesh hides", () => {
    const c = createConfettiMesh(1, 8, PALETTE);
    const scratch = createEffectFrameScratch();
    const { pool, entry } = poolWithBurst(1, 2, 3, 10_000);
    expect(writeConfettiInstances(c, pool, 11_500, false, LOOK, scratch)).toBe(1);
    expect(c.mesh.visible).toBe(true);
    expect(c.mesh.count).toBeGreaterThan(0);
    expect(c.mesh.count).toBeLessThanOrEqual(8);
    const m = new Matrix4();
    const p = new Vector3();
    for (let i = 0; i < c.mesh.count; i++) {
      c.mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      expect(Math.abs(p.x - 1)).toBeLessThanOrEqual(LOOK.spreadX + LOOK.swayAmplitude + 1e-6);
      expect(Math.abs(p.z - 3)).toBeLessThanOrEqual(LOOK.spreadZ + 1e-6);
    }
    expect(writeConfettiInstances(c, pool, 10_000 + LOOK.durationMs, false, LOOK, scratch)).toBe(0);
    expect(entry.active).toBe(false);
    expect(c.mesh.count).toBe(0);
    expect(c.mesh.visible).toBe(false);
    disposeEffectMesh(c);
  });

  it("EC3 reduced motion: writes at ages 100 and 600 give identical instance matrices", () => {
    const c = createConfettiMesh(1, 8, PALETTE);
    const scratch = createEffectFrameScratch();
    const { pool } = poolWithBurst(0, 1.8, 0, 0);
    expect(writeConfettiInstances(c, pool, 100, true, LOOK, scratch)).toBe(1);
    const n = c.mesh.count;
    expect(n).toBe(8);
    const first = Array.from(c.mesh.instanceMatrix.array.slice(0, 16 * n));
    expect(writeConfettiInstances(c, pool, 600, true, LOOK, scratch)).toBe(1);
    expect(c.mesh.count).toBe(n);
    expect(Array.from(c.mesh.instanceMatrix.array.slice(0, 16 * n))).toEqual(first);
    expect(writeConfettiInstances(c, pool, LOOK.reducedMotionHoldMs, true, LOOK, scratch)).toBe(0);
    expect(c.mesh.visible).toBe(false);
    disposeEffectMesh(c);
  });

  it("EC4 bad counts and an empty palette throw RangeError", () => {
    expect(() => createConfettiMesh(0, 8, PALETTE)).toThrow(RangeError);
    expect(() => createConfettiMesh(1, 0, PALETTE)).toThrow(RangeError);
    expect(() => createConfettiMesh(1, 8, [])).toThrow(RangeError);
  });

  it("EC5 disposeEffectMesh disposes its geometry and material", () => {
    const c = createConfettiMesh(1, 8, PALETTE);
    const g = vi.spyOn(c.mesh.geometry, "dispose");
    const mat = vi.spyOn(c.mesh.material as Material, "dispose");
    disposeEffectMesh(c);
    expect(g).toHaveBeenCalledTimes(1);
    expect(mat).toHaveBeenCalledTimes(1);
  });
});
