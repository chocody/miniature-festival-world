// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_CONFETTI_PALETTE, NEW_YEAR_LAUNCHPAD_PART } from "@/config/events/newYear.fx.config";
import {
  CONFETTI_PIECES_PER_BURST,
  EFFECT_POOL_CAPS,
  FIREWORK_RISING_STARS_PER_LAUNCH,
  FIREWORK_SPARKS_PER_BURST,
  NEW_YEAR_PLAZA_FX_RENDER_BUDGETS,
  QUALITY_TIERS,
  type RenderTier,
} from "@/config/performance.config";
import { createConfettiMesh, createFireworkMesh, disposeEffectMesh } from "../effects/effectMeshes";
import { countTriangles, createInstancedPartGeometry } from "../geometry";
import { NEW_YEAR_LAUNCHPAD_TRANSFORMS } from "./newYearPlazaFx";

/*
 * MFW-149: the plaza effects budget per tier (main pass). Idle = the launchpad InstancedMesh (the effect meshes are invisible while
 * idle: no draw call). Peak = the firework and confetti meshes at full capacity.
 */

function idle() {
  const g = createInstancedPartGeometry(NEW_YEAR_LAUNCHPAD_PART.geometry, false);
  const out = { instances: NEW_YEAR_LAUNCHPAD_TRANSFORMS.length, drawCalls: 1, triangles: countTriangles(g) * NEW_YEAR_LAUNCHPAD_TRANSFORMS.length };
  g.dispose();
  return out;
}

function peak(tier: RenderTier) {
  const caps = EFFECT_POOL_CAPS[tier];
  const meshes = [
    createFireworkMesh(caps.firework, FIREWORK_SPARKS_PER_BURST[tier], "stars", FIREWORK_RISING_STARS_PER_LAUNCH[tier]), // MFW-164
    createConfettiMesh(caps.confetti, CONFETTI_PIECES_PER_BURST[tier], NEW_YEAR_CONFETTI_PALETTE),
  ];
  let triangles = 0;
  for (const m of meshes) triangles += m.capacity * countTriangles(m.mesh.geometry);
  for (const m of meshes) disposeEffectMesh(m);
  return { drawCalls: meshes.length, triangles };
}

describe("new year plaza fx budget (MFW-149)", () => {
  it.each(QUALITY_TIERS)("PFB1 %s: the idle launchpads fit the idle budget", (tier) => {
    const s = idle();
    expect(s.instances).toBe(4);
    expect(s.drawCalls).toBeLessThanOrEqual(NEW_YEAR_PLAZA_FX_RENDER_BUDGETS[tier].idleDrawCalls);
    expect(s.triangles).toBeLessThanOrEqual(NEW_YEAR_PLAZA_FX_RENDER_BUDGETS[tier].idleTriangles);
  });

  it.each(QUALITY_TIERS)("PFB2 %s: fireworks + confetti at full capacity fit the peak budget", (tier) => {
    const s = peak(tier);
    expect(s.drawCalls).toBeLessThanOrEqual(NEW_YEAR_PLAZA_FX_RENDER_BUDGETS[tier].peakDrawCalls);
    expect(s.triangles).toBeLessThanOrEqual(NEW_YEAR_PLAZA_FX_RENDER_BUDGETS[tier].peakTriangles);
  });

  it("PFB3 the pinned measurement and the frozen budget", () => {
    expect(idle()).toEqual({ instances: 4, drawCalls: 1, triangles: 192 });
    expect(peak("HIGH")).toEqual({ drawCalls: 2, triangles: 5_772 });
    expect(peak("MEDIUM")).toEqual({ drawCalls: 2, triangles: 3_048 });
    expect(peak("LOW")).toEqual({ drawCalls: 2, triangles: 792 });
    expect(NEW_YEAR_PLAZA_FX_RENDER_BUDGETS).toEqual({
      HIGH: { idleDrawCalls: 1, idleTriangles: 200, peakDrawCalls: 2, peakTriangles: 5_800 },
      MEDIUM: { idleDrawCalls: 1, idleTriangles: 200, peakDrawCalls: 2, peakTriangles: 3_100 },
      LOW: { idleDrawCalls: 1, idleTriangles: 200, peakDrawCalls: 2, peakTriangles: 800 },
    });
  });
});
