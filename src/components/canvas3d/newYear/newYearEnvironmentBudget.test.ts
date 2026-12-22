// @vitest-environment node
import { describe, expect, it } from "vitest";
import { FrontSide, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, type BufferAttribute } from "three";
import { NEW_YEAR_SKY_BACKDROP } from "@/config/events/newYear.scene.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS, QUALITY_TIERS, type RenderTier } from "@/config/performance.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { skyBackdropLayout } from "@/core/world/skyBackdrop";
import { countTriangles } from "../geometry";
import {
  applyNewYearSkyBackdrop,
  createNewYearEnvironmentAssets,
  newYearEnvironmentDrawCalls,
  type NewYearEnvironmentAssets,
} from "./newYearEnvironmentMeshes";

const ASSETS: Readonly<Record<RenderTier, NewYearEnvironmentAssets>> = {
  HIGH: createNewYearEnvironmentAssets("HIGH"),
  MEDIUM: createNewYearEnvironmentAssets("MEDIUM"),
  LOW: createNewYearEnvironmentAssets("LOW"),
};
const layoutOf = (n: number, focus: number) => skyBackdropLayout(NEW_YEAR_SKY, NEW_YEAR_SKY_BACKDROP, n, focus, ZONE_STREAM_LOAD_RADIUS);
const drawables = (a: NewYearEnvironmentAssets) => [a.ground, a.plinth, a.sculpture, a.skyGradient, a.backgroundStars, a.lampPools];
const instances = (o: Mesh) => (o instanceof InstancedMesh ? o.count : 1);

/** Main pass after applying the window: draw calls (objects with instances) and triangles × instances. */
function summary(tier: RenderTier, n: number, focus: number) {
  const a = ASSETS[tier];
  applyNewYearSkyBackdrop(a, layoutOf(n, focus), tier);
  a.lampPools.count = a.lampPools.instanceMatrix.count; // MFW-172: the worst case is the lit sign
  const objects = drawables(a).filter((o) => instances(o) > 0);
  return {
    drawCalls: objects.length,
    triangles: objects.reduce((sum, o) => sum + countTriangles(o.geometry) * instances(o), 0),
  };
}

function worst(tier: RenderTier) {
  let out = { drawCalls: 0, triangles: 0 };
  for (let n = 1; n <= 12; n++) {
    for (let focus = 1; focus <= n; focus++) {
      const s = summary(tier, n, focus);
      out = { drawCalls: Math.max(out.drawCalls, s.drawCalls), triangles: Math.max(out.triangles, s.triangles) };
    }
  }
  return out;
}

describe("New Year environment budget (MFW-135)", () => {
  it.each(QUALITY_TIERS)("NEB1 %s: every window of 1..12 zones fits the budget", (tier) => {
    const w = worst(tier);
    expect(w.drawCalls).toBeLessThanOrEqual(NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS[tier].maxDrawCalls);
    expect(w.triangles).toBeLessThanOrEqual(NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS[tier].maxTriangles);
  });

  it("NEB2 the pinned worst case (the full 5-zone window)", () => {
    expect(worst("HIGH")).toEqual({ drawCalls: 6, triangles: 7586 });
    expect(worst("MEDIUM")).toEqual({ drawCalls: 6, triangles: 7182 });
    expect(worst("LOW")).toEqual({ drawCalls: 6, triangles: 2782 });
  });

  it("NEB3 one asset set, 6 draw calls for any zone count and focus; stars stay within capacity", () => {
    for (const tier of QUALITY_TIERS) {
      const a = ASSETS[tier];
      for (const n of [1, 2, 3, 12, 50, 300]) {
        for (const focus of [1, Math.ceil(n / 2), n]) {
          applyNewYearSkyBackdrop(a, layoutOf(n, focus), tier);
          const tag = `${tier} N${n} focus ${focus}`;
          expect(drawables(a).filter((o) => instances(o) > 0), tag).toHaveLength(6);
          expect(summary(tier, n, focus).drawCalls, tag).toBe(newYearEnvironmentDrawCalls());
          expect(a.backgroundStars.count, tag).toBeLessThanOrEqual(a.starCapacity);
        }
      }
    }
    expect(newYearEnvironmentDrawCalls()).toBe(6);
  });

  it("NEB4 triangles per part", () => {
    for (const tier of QUALITY_TIERS) {
      const a = ASSETS[tier];
      const rounded = tier === "LOW" ? 108 : 300;
      const want = { HIGH: [240, 202, 48], MEDIUM: [240, 154, 36], LOW: [120, 122, 10] }[tier];
      // MFW-172: ground = disc + ring path + outer ground; sky = gradient, glow and two hills; pool = one lamp's light.
      expect([a.ground, a.skyGradient, a.lampPools].map((o) => countTriangles(o.geometry)), tier).toEqual(want);
      expect(countTriangles(a.plinth.geometry), tier).toBe(rounded);
      expect(countTriangles(a.sculpture.geometry), tier).toBe(rounded);
      expect(countTriangles(a.backgroundStars.geometry), tier).toBe(1);
      expect(a.sculpture.count, tier).toBe(19);
    }
  });

  it("NEB5 the lit matte programs plus two unlit ones (MFW-172: the sky, and the shared fan of the lamp pools); LOW adds none", () => {
    const keys = (tier: RenderTier) => {
      const a = ASSETS[tier];
      const set = new Set<string>();
      for (const o of drawables(a)) {
        const m = o.material as MeshStandardMaterial | MeshBasicMaterial;
        const unlit = o === a.skyGradient || o === a.lampPools;
        expect(m, o.name).toBeInstanceOf(unlit ? MeshBasicMaterial : MeshStandardMaterial);
        if (m instanceof MeshStandardMaterial) expect(m.flatShading, o.name).toBe(false);
        expect([m.toneMapped, m.transparent, m.side], o.name).toEqual([o !== a.skyGradient, o === a.lampPools, FrontSide]);
        expect(m.vertexColors, o.name).toBe(unlit || o === a.ground);
        if (o instanceof InstancedMesh) expect(o.instanceColor, o.name).toBeNull();
        set.add(`${m.type}|${m.vertexColors}|${o instanceof InstancedMesh}`);
      }
      const color = a.ground.geometry.getAttribute("color") as BufferAttribute;
      expect(color.array).toBeInstanceOf(Uint8Array);
      expect([color.itemSize, color.normalized]).toEqual([4, true]);
      return set;
    };
    const want = new Set([
      "MeshStandardMaterial|false|false",
      "MeshStandardMaterial|false|true",
      "MeshStandardMaterial|true|false",
      "MeshBasicMaterial|true|false",
      "MeshBasicMaterial|true|true",
    ]);
    expect(keys("HIGH")).toEqual(want);
    expect(keys("LOW")).toEqual(want);
  });
});
