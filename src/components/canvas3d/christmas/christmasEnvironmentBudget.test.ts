// @vitest-environment node
import { describe, expect, it } from "vitest";
import { FrontSide, InstancedMesh, MeshStandardMaterial } from "three";
import { CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import {
  CHRISTMAS_ENVIRONMENT_RENDER_BUDGETS,
  CHRISTMAS_PROP_BUDGET_LINES,
  CHRISTMAS_PROP_IDS,
  CHRISTMAS_SNOW_TIERS,
  QUALITY_TIERS,
  type RenderTier,
} from "@/config/performance.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { growingTreeLayout, type GrowingTreeLayout } from "@/core/world/growingTreeLayout";
import { countTriangles } from "../geometry";
import { createChristmasSnowGeometry } from "./christmasSnowMeshes";
import { christmasTreeDrawCalls, createChristmasTreeAssets } from "./christmasTreeMeshes";

const ASSETS = createChristmasTreeAssets(CHRISTMAS_TREE);
const TRI = {
  skirt: countTriangles(ASSETS.skirt.geometry),
  crown: countTriangles(ASSETS.crown.geometry),
  trunk: countTriangles(ASSETS.trunk.geometry),
  star: countTriangles(ASSETS.star.geometry),
  ground: countTriangles(ASSETS.ground.geometry),
  ringPath: countTriangles(ASSETS.ringPath.geometry),
};

const TRI_FLAKE = countTriangles(createChristmasSnowGeometry());

const layoutOf = (n: number, b: number): GrowingTreeLayout =>
  growingTreeLayout(CHRISTMAS_TREE, { bandCount: n, band: b }, ZONE_STREAM_LOAD_RADIUS, CHRISTMAS_STAR_HEIGHT);

/** Main pass of the mounted window plus the prop lines (16.19 places the props). */
function summary(layout: GrowingTreeLayout, tier: RenderTier) {
  let drawCalls = christmasTreeDrawCalls(layout);
  let triangles =
    (layout.baseMounted ? TRI.trunk + TRI.ground + TRI.ringPath : 0) +
    (layout.crownMounted ? TRI.crown + TRI.star : 0) +
    layout.skirtTierBaseYs.length * TRI.skirt;
  if (layout.baseMounted && CHRISTMAS_SNOW_TIERS[tier].flakeCount > 0) {
    drawCalls += 1; // MFW-123: the snowfall InstancedMesh
    triangles += CHRISTMAS_SNOW_TIERS[tier].flakeCount * TRI_FLAKE;
  }
  for (const id of CHRISTMAS_PROP_IDS) {
    const line = CHRISTMAS_PROP_BUDGET_LINES[id];
    drawCalls += line.drawCalls;
    triangles += line.instances * line.trianglesPerInstance[tier];
  }
  return { drawCalls, triangles };
}

function worst(tier: RenderTier) {
  let out = { drawCalls: 0, triangles: 0 };
  for (let n = 1; n <= 12; n++) {
    for (let b = 1; b <= n; b++) {
      const s = summary(layoutOf(n, b), tier);
      out = { drawCalls: Math.max(out.drawCalls, s.drawCalls), triangles: Math.max(out.triangles, s.triangles) };
    }
  }
  return out;
}

describe("Christmas environment budget (MFW-100)", () => {
  it.each(QUALITY_TIERS)("EB1 %s: every window of 1..12 bands fits the budget", (tier) => {
    const w = worst(tier);
    expect(w.drawCalls).toBeLessThanOrEqual(CHRISTMAS_ENVIRONMENT_RENDER_BUDGETS[tier].maxDrawCalls);
    expect(w.triangles).toBeLessThanOrEqual(CHRISTMAS_ENVIRONMENT_RENDER_BUDGETS[tier].maxTriangles);
  });

  it("EB2 the pinned worst case", () => {
    expect(worst("HIGH")).toEqual({ drawCalls: 9, triangles: 7824 });
    expect(worst("MEDIUM")).toEqual({ drawCalls: 9, triangles: 6672 });
    expect(worst("LOW")).toEqual({ drawCalls: 8, triangles: 2820 });
  });

  it("EB3 tree draw calls do not depend on the band count", () => {
    for (const n of [12, 50, 250]) {
      expect(christmasTreeDrawCalls(layoutOf(n, n)), `N${n} b=N`).toBe(4);
      expect(christmasTreeDrawCalls(layoutOf(n, 1)), `N${n} b=1`).toBe(3);
      expect(christmasTreeDrawCalls(layoutOf(n, Math.ceil(n / 2))), `N${n} b=N/2`).toBe(1);
    }
    for (let n = 1; n <= CHRISTMAS_TREE.maxBands; n++) {
      for (const b of [1, Math.ceil(n / 2), n]) {
        expect(christmasTreeDrawCalls(layoutOf(n, b))).toBeLessThanOrEqual(CHRISTMAS_ENVIRONMENT_RENDER_BUDGETS.LOW.maxDrawCalls - 2);
      }
    }
  });

  it("EB4 prop lines", () => {
    expect(CHRISTMAS_PROP_IDS).toEqual(["gift_pile_01", "snowman_01"]);
    expect(Object.isFrozen(CHRISTMAS_PROP_IDS)).toBe(true);
    expect(CHRISTMAS_PROP_BUDGET_LINES).toEqual({
      gift_pile_01: { instances: 1, drawCalls: 1, trianglesPerInstance: { HIGH: 1500, MEDIUM: 1500, LOW: 600 } },
      snowman_01: { instances: 2, drawCalls: 1, trianglesPerInstance: { HIGH: 1500, MEDIUM: 1500, LOW: 600 } },
    });
    for (const id of CHRISTMAS_PROP_IDS) {
      expect(Object.isFrozen(CHRISTMAS_PROP_BUDGET_LINES[id])).toBe(true);
      expect(Object.isFrozen(CHRISTMAS_PROP_BUDGET_LINES[id].trianglesPerInstance)).toBe(true);
    }
    expect(Object.isFrozen(CHRISTMAS_PROP_BUDGET_LINES)).toBe(true);
    expect(Object.isFrozen(CHRISTMAS_ENVIRONMENT_RENDER_BUDGETS)).toBe(true);
  });

  it("EB5 triangles per mesh", () => {
    expect(TRI).toEqual({ skirt: 48, crown: 240, trunk: 24, star: 36, ground: 48, ringPath: 96 });
  });

  it("EB6 every material is the one lit matte program", () => {
    expect(ASSETS.materials).toHaveLength(5);
    for (const m of ASSETS.materials) {
      expect(m).toBeInstanceOf(MeshStandardMaterial);
      expect([m.flatShading, m.vertexColors, m.toneMapped, m.transparent, m.side]).toEqual([false, false, true, false, FrontSide]);
    }
    expect(ASSETS.skirt.material).toBe(ASSETS.crown.material);
  });

  it("EB7 the plaza adds no program: the ring path is a plain mesh with the snow ground's material kind and flags", () => {
    const ring = ASSETS.ringPath;
    expect(ring).not.toBeInstanceOf(InstancedMesh);
    const rm = ring.material as MeshStandardMaterial;
    const gm = ASSETS.ground.material as MeshStandardMaterial;
    expect(rm.constructor).toBe(gm.constructor);
    const flags = (m: MeshStandardMaterial) => [m.flatShading, m.vertexColors, m.toneMapped, m.transparent, m.side, m.fog];
    expect(flags(rm)).toEqual(flags(gm));
    expect(ring.geometry.getAttribute("color")).toBeUndefined();
  });

  it("EB8 the snowfall: 24 triangles per flake, nothing on LOW", () => {
    expect(TRI_FLAKE).toBe(24);
    expect(CHRISTMAS_SNOW_TIERS.LOW.flakeCount).toBe(0);
    const base = layoutOf(12, 12);
    expect(base.baseMounted).toBe(true);
    const s = summary(base, "LOW");
    let drawCalls = christmasTreeDrawCalls(base);
    let triangles = TRI.trunk + TRI.ground + TRI.ringPath + base.skirtTierBaseYs.length * TRI.skirt + (base.crownMounted ? TRI.crown + TRI.star : 0);
    for (const id of CHRISTMAS_PROP_IDS) {
      drawCalls += CHRISTMAS_PROP_BUDGET_LINES[id].drawCalls;
      triangles += CHRISTMAS_PROP_BUDGET_LINES[id].instances * CHRISTMAS_PROP_BUDGET_LINES[id].trianglesPerInstance.LOW;
    }
    expect(s).toEqual({ drawCalls, triangles });
  });
});
