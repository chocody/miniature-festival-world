// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_OVERVIEW, CHRISTMAS_OVERVIEW_BAND_RADIUS } from "@/config/events/christmas.overview.config";
import { CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { MY_CREATIONS_MAX_ENTRIES } from "@/config/myCreations.config";
import {
  CHRISTMAS_ENVIRONMENT_RENDER_BUDGETS,
  CHRISTMAS_OVERVIEW_TIERS,
  CHRISTMAS_OWN_POINTS_RENDER_BUDGET,
  CHRISTMAS_PROP_BUDGET_LINES,
  CHRISTMAS_PROP_IDS,
  CHRISTMAS_SNOW_TIERS,
  CHRISTMAS_TREE_LIGHT_RENDER_BUDGETS,
  CHRISTMAS_TREE_LIGHT_TIERS,
  QUALITY_TIERS,
  type RenderTier,
} from "@/config/performance.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { growingTreeLayout } from "@/core/world/growingTreeLayout";
import { countTriangles } from "../geometry";
import { createChristmasSnowGeometry } from "./christmasSnowMeshes";
import { applyChristmasTreeLayout, applyChristmasTreeShadows, christmasTreeDrawCalls, createChristmasTreeAssets } from "./christmasTreeMeshes";
import { applyChristmasTreeLights, createChristmasTreeLightAssets, setChristmasTreeLightsFar } from "./christmasTreeLightMeshes";
import { createOwnPointsMesh, showOwnPoints, writeOwnPoints } from "./ownPointsMesh";

const TREE = createChristmasTreeAssets(CHRISTMAS_TREE);
const FLAKE = countTriangles(createChristmasSnowGeometry());
const layoutOf = (n: number, band: number, middle: number, open = true) =>
  growingTreeLayout(CHRISTMAS_TREE, { bandCount: n, band }, ZONE_STREAM_LOAD_RADIUS, CHRISTMAS_STAR_HEIGHT, {
    band: middle,
    radius: CHRISTMAS_OVERVIEW_BAND_RADIUS,
    open,
  });

/** Environment and lights together, over every visitor band and overview middle, on both halves of the way out and back. */
function worst(tier: RenderTier) {
  const lights = createChristmasTreeLightAssets(CHRISTMAS_TREE, CHRISTMAS_TREE_LIGHT_TIERS[tier]);
  const out = { drawCalls: 0, triangles: 0, far: { drawCalls: 0, triangles: 0 } };
  for (const n of [1, 3, 5, 9, 14, 40]) {
    const step = Math.ceil(n / 7); // tall trees are sampled, ends included
    const places = [...new Set([...Array.from({ length: n }, (_, i) => i + 1).filter((b) => b % step === 0), 1, 4, n - 2, n])].filter((b) => b >= 1 && b <= n);
    for (const band of places) {
      for (const middle of places) {
        for (const open of [true, false]) {
          const layout = layoutOf(n, band, middle, open);
          let calls = christmasTreeDrawCalls(layout) - (layout.plainTierBaseYs.length > 0 ? 1 : 0);
          let triangles =
            (layout.baseMounted ? countTriangles(TREE.trunk.geometry) + countTriangles(TREE.ground.geometry) + countTriangles(TREE.ringPath.geometry) : 0) +
            (layout.crownMounted ? countTriangles(TREE.crown.geometry) + countTriangles(TREE.star.geometry) : 0) +
            layout.skirtTierBaseYs.length * countTriangles(TREE.skirt.geometry);
          if (layout.baseMounted && layout.plainBands.length === 0 && CHRISTMAS_SNOW_TIERS[tier].flakeCount > 0) {
            calls += 1;
            triangles += CHRISTMAS_SNOW_TIERS[tier].flakeCount * FLAKE;
          }
          for (const id of CHRISTMAS_PROP_IDS) {
            calls += CHRISTMAS_PROP_BUDGET_LINES[id].drawCalls;
            triangles += CHRISTMAS_PROP_BUDGET_LINES[id].instances * CHRISTMAS_PROP_BUDGET_LINES[id].trianglesPerInstance[tier];
          }
          applyChristmasTreeLights(lights, CHRISTMAS_TREE, layout, CHRISTMAS_OVERVIEW_TIERS[tier].plainBulbStep);
          expect(lights.allBulbs).toBeLessThanOrEqual(lights.bulbs.instanceMatrix.count);
          for (const far of [false, true]) {
            setChristmasTreeLightsFar(lights, far);
            const plain = far ? layout.plainTierBaseYs.length : 0; // the viewport shows them only when far
            const wire = lights.wire.visible ? lights.wire.count * countTriangles(lights.wire.geometry) : 0;
            const bulbs = lights.bulbs.count * countTriangles(lights.bulbs.geometry);
            const cost = triangles + plain * countTriangles(TREE.plainSkirt.geometry) + wire + bulbs;
            const drawn = calls + 1 + (plain > 0 ? 1 : 0) + (lights.wire.visible ? 1 : 0);
            for (const o of far && open ? [out, out.far] : [out]) {
              o.triangles = Math.max(o.triangles, cost);
              o.drawCalls = Math.max(o.drawCalls, drawn);
            }
          }
        }
      }
    }
  }
  lights.dispose();
  return out;
}

const FAR_WORST: Readonly<Record<RenderTier, { drawCalls: number; triangles: number }>> = {
  HIGH: { drawCalls: 10, triangles: 8724 },
  MEDIUM: { drawCalls: 10, triangles: 8724 },
  LOW: { drawCalls: 10, triangles: 5352 },
};

describe("the overview's render cost (MFW-173)", () => {
  it.each(QUALITY_TIERS)("OB1 %s: tree, props, snow and lights stay inside the budgets of the ordinary view", (tier) => {
    const w = worst(tier);
    const [env, lights] = [CHRISTMAS_ENVIRONMENT_RENDER_BUDGETS[tier], CHRISTMAS_TREE_LIGHT_RENDER_BUDGETS[tier]];
    expect(w.triangles).toBeLessThanOrEqual(env.maxTriangles + lights.maxTriangles);
    expect(w.drawCalls).toBeLessThanOrEqual(env.maxDrawCalls + lights.maxDrawCalls);
    // The pinned cost of the overview itself (far out); the transitions are inside the limits above.
    expect(w.far).toEqual(FAR_WORST[tier]);
  });

  it("OB2 the plain bands cover the tallest tree that fits, and the tiers fit the mesh", () => {
    expect(layoutOf(10, 10, 5).plainBands.length + layoutOf(10, 10, 5).drawnBands.length).toBe(10);
    expect(layoutOf(1, 1, 1).plainBands).toEqual([]);
    const layout = layoutOf(40, 1, 20);
    expect(layout.plainBands).toHaveLength(2 * CHRISTMAS_OVERVIEW_BAND_RADIUS + 1);
    expect(layout.drawnBands).toEqual([]); // the visitor's own window is out of sight
    expect(layout.mountedBands).toEqual([1, 2, 3]);
    applyChristmasTreeLayout(TREE, layout);
    expect(TREE.plainSkirt.count).toBe((2 * CHRISTMAS_OVERVIEW_BAND_RADIUS + 1) * 3);
    expect(TREE.plainSkirt.count).toBeLessThanOrEqual(TREE.plainSkirt.instanceMatrix.count);
    expect((2 * CHRISTMAS_OVERVIEW_BAND_RADIUS + 1) * 4.125).toBeGreaterThan(CHRISTMAS_OVERVIEW.maxTreeHeight);
  });

  it("OB3 on the way back the visitor's bands are all drawn again", () => {
    const back = layoutOf(40, 1, 20, false);
    expect(back.drawnBands).toEqual([1, 2, 3]);
    expect(back.plainBands).toEqual([14, 15, 16, 17, 18, 19, 20, 21, 22, 23]); // the furthest three make room
  });

  it("OB4 the skirts cast no shadow in the overview; the rest of the tier's shadows stay", () => {
    applyChristmasTreeShadows(TREE, true, false);
    expect([TREE.skirt.castShadow, TREE.plainSkirt.castShadow, TREE.crown.castShadow, TREE.ground.receiveShadow]).toEqual([false, false, true, true]);
    applyChristmasTreeShadows(TREE, true);
    expect(TREE.skirt.castShadow).toBe(true);
    applyChristmasTreeShadows(TREE, false);
    expect(TREE.skirt.castShadow).toBe(false);
  });

  it("OB5 the own points: one mesh, capped, hidden at the ordinary zoom, untouched by rays", () => {
    const m = createOwnPointsMesh();
    const points = Array.from({ length: MY_CREATIONS_MAX_ENTRIES + 5 }, (_, i) => ({ depth: i, radius: 1, angleRad: i % 2 ? null : 0 }));
    writeOwnPoints(m, points);
    expect(m.mesh.geometry.instanceCount).toBe(MY_CREATIONS_MAX_ENTRIES);
    expect(m.mesh.geometry.instanceCount * countTriangles(m.mesh.geometry)).toBeLessThanOrEqual(CHRISTMAS_OWN_POINTS_RENDER_BUDGET.maxTriangles);
    expect([m.centre.getZ(0), m.centre.getZ(1), m.centre.getY(1)]).toEqual([1, 0, -1]);
    showOwnPoints(m, 20, 1);
    expect(m.mesh.visible).toBe(true);
    showOwnPoints(m, 80, 0);
    expect(m.mesh.visible).toBe(false);
    writeOwnPoints(m, []);
    showOwnPoints(m, 20, 1);
    expect(m.mesh.visible).toBe(false);
    m.dispose();
  });
});
