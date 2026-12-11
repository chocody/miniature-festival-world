// @vitest-environment node
import { describe, expect, it } from "vitest";
import { FrontSide, MeshStandardMaterial } from "three";
import {
  NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS,
  NEW_YEAR_VILLAGE_RENDER_BUDGETS,
  QUALITY_TIERS,
  type RenderTier,
} from "@/config/performance.config";
import { countTriangles, createInstancedPartGeometry, createInstancedPartMaterial } from "../geometry";
import { newYearEnvironmentDrawCalls } from "./newYearEnvironmentMeshes";
import { NEW_YEAR_VILLAGE_OBJECT_NAMES as N, newYearVillageParts } from "./newYearVillageLayout";

/* MFW-136 (AC2): the village budget per tier. The village never depends on the zone count. */

function villageSummary(tier: RenderTier) {
  const draws = newYearVillageParts(tier);
  let triangles = 0;
  for (const d of draws) {
    const g = createInstancedPartGeometry(d.part.geometry, d.part.material.flatShading);
    triangles += countTriangles(g) * d.transforms.length;
    g.dispose();
  }
  return { drawCalls: draws.length, triangles };
}

describe("new year village budget (MFW-136)", () => {
  it.each(QUALITY_TIERS)("NVB1 %s: the village fits its budget", (tier) => {
    const s = villageSummary(tier);
    expect(s.drawCalls).toBeLessThanOrEqual(NEW_YEAR_VILLAGE_RENDER_BUDGETS[tier].maxDrawCalls);
    expect(s.triangles).toBeLessThanOrEqual(NEW_YEAR_VILLAGE_RENDER_BUDGETS[tier].maxTriangles);
  });

  it("NVB2 the pinned measurement and the frozen budget", () => {
    expect(villageSummary("HIGH")).toEqual({ drawCalls: 10, triangles: 7296 }); // MFW-165: one lamp fewer
    expect(villageSummary("MEDIUM")).toEqual({ drawCalls: 10, triangles: 7176 });
    expect(villageSummary("LOW")).toEqual({ drawCalls: 7, triangles: 4142 });
    expect(NEW_YEAR_VILLAGE_RENDER_BUDGETS).toEqual({
      HIGH: { maxDrawCalls: 10, maxTriangles: 7_400 },
      MEDIUM: { maxDrawCalls: 10, maxTriangles: 7_300 },
      LOW: { maxDrawCalls: 7, maxTriangles: 4_200 },
    });
    expect(Object.isFrozen(NEW_YEAR_VILLAGE_RENDER_BUDGETS)).toBe(true);
    for (const t of QUALITY_TIERS) expect(Object.isFrozen(NEW_YEAR_VILLAGE_RENDER_BUDGETS[t])).toBe(true);
  });

  it.each(QUALITY_TIERS)("NVB3 %s: every material is the plain standard program; only the shell is vertex-coloured", (tier) => {
    for (const d of newYearVillageParts(tier)) {
      const m = createInstancedPartMaterial(d.part.material);
      expect(m instanceof MeshStandardMaterial, d.name).toBe(true);
      expect(m.transparent, d.name).toBe(false);
      expect(m.side, d.name).toBe(FrontSide);
      expect(m.vertexColors, d.name).toBe(d.name === N.houseShells);
      m.dispose();
    }
  });

  it.each(QUALITY_TIERS)("NVB4 %s: instances per draw; one InstancedMesh per part kind", (tier) => {
    const draws = newYearVillageParts(tier);
    const count = (name: string) => draws.find((d) => d.name === name)?.transforms.length;
    const villagers = { HIGH: [6, 3], MEDIUM: [4, 2], LOW: [undefined, undefined] }[tier];
    expect(count(N.houseShells)).toBe(6);
    expect(count(N.houseRoofs)).toBe(6);
    expect(count(N.houseWindows)).toBe(30);
    expect(count(N.pineTrunks)).toBe(5);
    expect(count(N.pineClumps)).toBe(15);
    expect(count(N.lampPosts)).toBe(7);
    expect(count(N.lampHeads)).toBe(7);
    expect(count(N.villagerBodies)).toBe(villagers[0]);
    expect(count(N.villagerHeads)).toBe(villagers[0]);
    expect(count(N.villagerHats)).toBe(villagers[1]);
    expect(new Set(draws.map((d) => d.name)).size).toBe(draws.length);
  });

  it.each(QUALITY_TIERS)("NVB5 %s: the scene does not grow with zones (environment + village draw calls fit the sum)", (tier) => {
    expect(newYearEnvironmentDrawCalls() + newYearVillageParts(tier).length).toBeLessThanOrEqual(
      NEW_YEAR_ENVIRONMENT_RENDER_BUDGETS[tier].maxDrawCalls + NEW_YEAR_VILLAGE_RENDER_BUDGETS[tier].maxDrawCalls,
    );
  });
});
