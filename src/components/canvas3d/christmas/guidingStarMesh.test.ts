// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { Raycaster, Vector3 } from "three";
import {
  CHRISTMAS_GUIDING_STAR_NAME,
  CHRISTMAS_GUIDING_STAR_PATH,
  CHRISTMAS_GUIDING_STAR_PRESETS,
  CHRISTMAS_GUIDING_STAR_TRAIL,
} from "@/config/events/christmas.guidingStar.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { CHRISTMAS_GUIDING_STAR_RENDER_BUDGETS, CHRISTMAS_GUIDING_STAR_TIERS, QUALITY_TIERS } from "@/config/performance.config";
import { treeTopY } from "@/core/camera/treeRig";
import { createGuidingStar } from "@/core/effects/guidingStar";
import { burstGuidingTrail, createGuidingTrail } from "@/core/effects/guidingTrail";
import { slotsOfBand, treeCoordDepth, treeCoordToWorld } from "@/core/world/growingTree";
import { CHRISTMAS_TREE_BAND_METRICS } from "./christmasCamera";
import { applyGuidingStarPreset, createGuidingStarMesh, writeGuidingStar } from "./guidingStarMesh";

describe("guidingStarMesh (MFW-170)", () => {
  it.each(QUALITY_TIERS)("GM1 %s: a full pool and the star are one draw call inside the budget", (tier) => {
    const { sparkles } = CHRISTMAS_GUIDING_STAR_TIERS[tier];
    const m = createGuidingStarMesh(sparkles);
    const trail = createGuidingTrail(sparkles);
    const star = { ...createGuidingStar(), phase: "lead" as const, scale: 1, radius: 2 };
    for (let i = 0; i < 5; i++) burstGuidingTrail(trail, star, CHRISTMAS_GUIDING_STAR_TRAIL);
    writeGuidingStar(m, star, trail);
    expect(m.mesh.geometry.instanceCount).toBe(sparkles + 1);
    const triangles = (m.mesh.geometry.getIndex()!.count / 3) * m.mesh.geometry.instanceCount;
    expect(triangles).toBe(CHRISTMAS_GUIDING_STAR_RENDER_BUDGETS[tier].maxTriangles);
    expect(CHRISTMAS_GUIDING_STAR_RENDER_BUDGETS[tier].maxDrawCalls).toBe(1);
    expect(m.mesh.material).not.toBeInstanceOf(Array);
  });

  it("GM2 idle: hidden, so no draw call; never raycast; no shadow", () => {
    const m = createGuidingStarMesh(4);
    expect(m.mesh.name).toBe(CHRISTMAS_GUIDING_STAR_NAME);
    expect([m.mesh.visible, m.mesh.castShadow, m.mesh.receiveShadow, m.mesh.frustumCulled]).toEqual([false, false, false, false]);
    const star = { ...createGuidingStar(), phase: "lead" as const, scale: 5, radius: 0 };
    writeGuidingStar(m, star, createGuidingTrail(4));
    expect(m.mesh.visible).toBe(true);
    expect(new Raycaster(new Vector3(0, 0, 9), new Vector3(0, 0, -1)).intersectObject(m.mesh)).toEqual([]);
    writeGuidingStar(m, createGuidingStar(), createGuidingTrail(4));
    expect([m.mesh.visible, m.mesh.geometry.instanceCount]).toEqual([false, 0]);
  });

  it("GM3 the tree-space pose stands on the stored coord in any tree; the buffers are reused", () => {
    const coord = slotsOfBand(CHRISTMAS_TREE, 2)[5];
    const m = createGuidingStarMesh(4);
    const buffers = [m.centre.array, m.quad.array];
    for (const n of [2, 12]) {
      const p = treeCoordToWorld(CHRISTMAS_TREE, coord, n);
      const star = {
        ...createGuidingStar(),
        phase: "lead" as const,
        scale: 1,
        radius: Math.hypot(p.x, p.z),
        angleRad: (coord.angleDeg * Math.PI) / 180,
        depth: treeCoordDepth(CHRISTMAS_TREE, coord),
      };
      writeGuidingStar(m, star, createGuidingTrail(4));
      expect(m.centre.getX(0)).toBeCloseTo(p.x, 5);
      expect(m.centre.getY(0) + treeTopY(CHRISTMAS_TREE_BAND_METRICS, n)).toBeCloseTo(p.y, 5);
      expect(m.centre.getZ(0)).toBeCloseTo(p.z, 5);
    }
    expect([m.centre.array, m.quad.array]).toEqual(buffers);
    expect(m.centre.array).toBe(buffers[0]);
  });

  it("GM4 day and night are uniforms (nothing is recompiled); dispose frees the geometry and the material", () => {
    const m = createGuidingStarMesh(4);
    const { version } = m.mesh.material;
    for (const preset of ["DAY", "NIGHT"] as const) {
      applyGuidingStarPreset(m, preset);
      expect(m.mesh.material.uniforms.uGlow.value).toBe(CHRISTMAS_GUIDING_STAR_PRESETS[preset].glow);
      expect(m.mesh.material.uniforms.uGlowCover.value).toBe(CHRISTMAS_GUIDING_STAR_PRESETS[preset].glowCover);
    }
    expect(m.mesh.material.version).toBe(version);
    const disposed = vi.fn();
    m.mesh.geometry.addEventListener("dispose", disposed);
    m.mesh.material.addEventListener("dispose", disposed);
    m.dispose();
    expect(disposed).toHaveBeenCalledTimes(2);
  });

  it("GM5 the star never spins as far as the value that marks a sparkle in the shader (-9)", () => {
    expect(Math.abs(CHRISTMAS_GUIDING_STAR_PATH.rockRad)).toBeLessThan(9);
  });
});
