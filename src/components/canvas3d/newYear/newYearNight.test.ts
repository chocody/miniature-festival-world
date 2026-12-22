// @vitest-environment node
import { describe, expect, it } from "vitest";
import { InstancedMesh, Matrix4, Raycaster, Vector3, type BufferAttribute, type Mesh } from "three";
import { NEW_YEAR_PLAZA } from "@/config/events/newYear.look.config";
import { NEW_YEAR_LAMP_POOL, NEW_YEAR_NIGHT_SKY } from "@/config/events/newYear.night.config";
import { NEW_YEAR_SCULPTURE_SIGN, NEW_YEAR_SHELL_VIEW, NEW_YEAR_SKY_BACKDROP } from "@/config/events/newYear.scene.config";
import { NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE, SKY_PLANE_Z, SKY_ZONE_WIDTH } from "@/config/events/newYear.sky.config";
import { LAMP_GROUND_LIGHT_LOOK } from "@/config/gimmicks.config";
import { QUALITY_TIERS } from "@/config/performance.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { skyBackdropLayout } from "@/core/world/skyBackdrop";
import { createInstancedPartGeometry } from "../geometry";
import { applyNewYearSkyBackdrop, createNewYearEnvironmentAssets } from "./newYearEnvironmentMeshes";
import { createSignLightState, stepSignLight, writeSignPool } from "./newYearPlazaFx";
import { NEW_YEAR_VILLAGE_LAYOUT, newYearVillageParts } from "./newYearVillageLayout";

const layoutOf = (n: number, focus: number) => skyBackdropLayout(NEW_YEAR_SKY, NEW_YEAR_SKY_BACKDROP, n, focus, ZONE_STREAM_LOAD_RADIUS);
const positionsOf = (m: Mesh) => {
  const p = m.geometry.getAttribute("position") as BufferAttribute;
  return Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i));
};

describe("New Year night scene (MFW-172)", () => {
  it.each(QUALITY_TIERS)("NYN1 %s: the horizon, its glow and the hills stay at the ground for every window; only the sky's top moves", (tier) => {
    const a = createNewYearEnvironmentAssets(tier);
    const at = (n: number, focus: number) => {
      applyNewYearSkyBackdrop(a, layoutOf(n, focus), tier);
      return positionsOf(a.skyGradient).map((p) => p.toArray());
    };
    const tops = a.skyGradient.geometry.userData.topVertices as readonly number[];
    const first = at(1, 1);
    for (const [n, focus] of [[2, 1], [6, 6], [6, 3], [300, 1], [300, 300]] as const) {
      const p = at(n, focus);
      p.forEach((v, i) => {
        if (tops.includes(i)) expect(v[1]).toBeCloseTo(layoutOf(n, focus).topY, 3);
        else expect(v).toEqual(first[i]);
      });
      expect(Math.min(...p.map((v) => v[1]))).toBe(NEW_YEAR_PLAZA.groundY);
    }
    a.dispose();
  });

  it("NYN2 the hills stand behind the village at every turn, and the ground reaches them in the whole view at the ends of the pan", () => {
    const near = SKY_PLANE_Z - NEW_YEAR_NIGHT_SKY.hills[1].depthOffset;
    const matrix = new Matrix4();
    for (const { part, transforms } of newYearVillageParts("HIGH")) {
      const geometry = createInstancedPartGeometry(part.geometry, false);
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      const reach = Math.hypot(Math.max(-min.x, max.x), Math.max(-min.z, max.z));
      for (const t of transforms) {
        matrix.makeRotationY(t.yawRad);
        expect(Math.hypot(t.position.x, t.position.z) + reach * t.scale, part.geometry.kind).toBeLessThan(-near);
      }
      geometry.dispose();
    }
    // A 16:10 desktop frames the view height; the pan stops where a phone sees the side of the zone (skyRigBounds).
    const halfWidth = (NEW_YEAR_SHELL_VIEW.frameViewSize.height * 16) / 10 / 2;
    expect(Math.hypot(halfWidth + (SKY_ZONE_WIDTH - NEW_YEAR_SKY_FRAME_VIEW_SIZE.width) / 2, near)).toBeLessThanOrEqual(NEW_YEAR_PLAZA.drawnRadius);
  });

  it("NYN3 one light pool under each lamp, close above the ground and below a tapped lamp's light", () => {
    for (const tier of QUALITY_TIERS) {
      const { lampPools } = createNewYearEnvironmentAssets(tier);
      const lamps = NEW_YEAR_VILLAGE_LAYOUT.lamps;
      expect(lampPools.count).toBe(lamps.length);
      const m = new Matrix4();
      lamps.forEach((lamp, i) => {
        lampPools.getMatrixAt(i, m);
        const p = new Vector3().setFromMatrixPosition(m);
        expect([p.x, p.z]).toEqual([Math.fround(lamp.position.x), Math.fround(lamp.position.z)]);
        expect(p.y).toBeCloseTo(NEW_YEAR_PLAZA.groundY + NEW_YEAR_LAMP_POOL.liftY, 6);
        expect(new Vector3().setFromMatrixScale(m).x).toBeCloseTo(NEW_YEAR_LAMP_POOL.radius * lamp.scale, 5);
      });
    }
    expect(NEW_YEAR_LAMP_POOL.liftY).toBeGreaterThan(0);
    expect(NEW_YEAR_LAMP_POOL.liftY).toBeLessThan(LAMP_GROUND_LIGHT_LOOK.liftY);
  });

  it("NYN4 the new meshes never take a tap", () => {
    const a = createNewYearEnvironmentAssets("HIGH");
    applyNewYearSkyBackdrop(a, layoutOf(1, 1), "HIGH");
    for (const o of [a.skyGradient, a.backgroundStars, a.lampPools]) o.updateMatrixWorld(true);
    const down = new Raycaster(new Vector3(NEW_YEAR_VILLAGE_LAYOUT.lamps[0].position.x, 5, NEW_YEAR_VILLAGE_LAYOUT.lamps[0].position.z), new Vector3(0, -1, 0));
    const forward = new Raycaster(new Vector3(0, 2, 5), new Vector3(0, 0, -1));
    for (const ray of [down, forward]) expect(ray.intersectObjects([a.skyGradient, a.backgroundStars, a.lampPools])).toEqual([]);
  });

  it("NYN5 the lit sign adds the last pool in front of it, growing with the fade; a new pool mesh (tier change) gets it at once", () => {
    const pools = createNewYearEnvironmentAssets("HIGH").lampPools;
    const lamps = pools.count;
    const state = createSignLightState();
    stepSignLight(state, false, 0, false);
    writeSignPool(pools, state);
    expect(pools.count).toBe(lamps);
    stepSignLight(state, true, 1_000, false);
    stepSignLight(state, true, 1_300, false);
    writeSignPool(pools, state);
    expect(pools.count).toBe(lamps + 1);
    const m = new Matrix4();
    const scaleOf = (mesh: InstancedMesh) => {
      mesh.getMatrixAt(lamps, m);
      return new Vector3().setFromMatrixScale(m);
    };
    expect(scaleOf(pools).x).toBeCloseTo(NEW_YEAR_LAMP_POOL.sign.radiusX * state.level, 5);
    expect(new Vector3().setFromMatrixPosition(m).z).toBeCloseTo(NEW_YEAR_SCULPTURE_SIGN.z + NEW_YEAR_LAMP_POOL.sign.offsetZ, 5);
    stepSignLight(state, true, 9_000, false);
    const next = createNewYearEnvironmentAssets("LOW").lampPools;
    writeSignPool(next, state);
    expect(next.count).toBe(lamps + 1);
    expect(scaleOf(next).x).toBeCloseTo(NEW_YEAR_LAMP_POOL.sign.radiusX, 5);
    stepSignLight(state, false, 10_000, true);
    writeSignPool(next, state);
    expect(next.count).toBe(lamps);
    expect(() => writeSignPool(null, state)).not.toThrow();
  });
});
