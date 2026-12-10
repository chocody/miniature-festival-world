// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FrontSide, MeshLambertMaterial, MeshStandardMaterial, type Material } from "three";
import {
  countTriangles,
  createInstancedPartGeometry,
  createInstancedPartLambertMaterial,
  createInstancedPartMaterial,
} from "@/components/canvas3d/geometry";
import { CHRISTMAS_PROP_IDS } from "@/config/christmasPropModels.config";
import { CHRISTMAS_VILLAGE_TIERS } from "@/config/events/christmas.village.config";
import { CHRISTMAS_PROP_BUDGET_LINES, CHRISTMAS_VILLAGE_RENDER_BUDGETS, QUALITY_TIERS, type RenderTier } from "@/config/performance.config";
import { parseOrnamentDesignGlb } from "@/core/customization/ornamentDesignGlb";
import { createChristmasPropAssets } from "./christmasPropAssets";
import { CHRISTMAS_PROP_TRANSFORMS, christmasVillageParts } from "./christmasVillageLayout";

/* MFW-105 (AC2): the village budget per tier, both owner props included, and no new program on LOW. */

function villageSummary(tier: RenderTier) {
  const draws = christmasVillageParts(tier, "NIGHT");
  let triangles = 0;
  for (const d of draws) {
    const g = createInstancedPartGeometry(d.part.geometry, d.part.material.flatShading);
    triangles += countTriangles(g) * d.transforms.length;
    g.dispose();
  }
  return { drawCalls: draws.length, triangles };
}

const bufferOf = (path: string): ArrayBuffer => {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

describe("christmas village budget (MFW-105)", () => {
  it.each(QUALITY_TIERS)("VB1 %s: the village fits its budget", (tier) => {
    const s = villageSummary(tier);
    expect(s.drawCalls).toBeLessThanOrEqual(CHRISTMAS_VILLAGE_RENDER_BUDGETS[tier].maxDrawCalls);
    expect(s.triangles).toBeLessThanOrEqual(CHRISTMAS_VILLAGE_RENDER_BUDGETS[tier].maxTriangles);
  });

  it("VB1b the pinned measurement and the frozen budget", () => {
    // MFW-158: the outer rings add 28 houses and 36 pines; the draw calls are unchanged (instanced).
    expect(villageSummary("HIGH")).toEqual({ drawCalls: 11, triangles: 43960 });
    expect(villageSummary("MEDIUM")).toEqual({ drawCalls: 11, triangles: 43840 });
    expect(villageSummary("LOW")).toEqual({ drawCalls: 8, triangles: 24120 });
    expect(CHRISTMAS_VILLAGE_RENDER_BUDGETS).toEqual({
      HIGH: { maxDrawCalls: 11, maxTriangles: 44_000 },
      MEDIUM: { maxDrawCalls: 11, maxTriangles: 43_900 },
      LOW: { maxDrawCalls: 8, maxTriangles: 24_200 },
    });
    expect(Object.isFrozen(CHRISTMAS_VILLAGE_RENDER_BUDGETS)).toBe(true);
    for (const t of QUALITY_TIERS) expect(Object.isFrozen(CHRISTMAS_VILLAGE_RENDER_BUDGETS[t])).toBe(true);
  });

  it.each(QUALITY_TIERS)("VB2 %s: each prop at the tier's LOD fits its budget line; instances match", (tier) => {
    for (const id of CHRISTMAS_PROP_IDS) {
      const lod = CHRISTMAS_VILLAGE_TIERS[tier].propLod;
      const data = parseOrnamentDesignGlb(bufferOf(join(process.cwd(), "public/models/christmas", `${id}.${lod}.glb`)));
      const line = CHRISTMAS_PROP_BUDGET_LINES[id];
      expect(data.indices.length / 3, `${id}.${lod}`).toBeLessThanOrEqual(line.trianglesPerInstance[tier]);
      expect(CHRISTMAS_PROP_TRANSFORMS[id]).toHaveLength(line.instances);
    }
  });

  it.each(QUALITY_TIERS)("VB3 %s: every village and prop material is the plain matte program or the tier's ornament body program", (tier) => {
    const materials: Material[] = christmasVillageParts(tier, "NIGHT").map((d) =>
      d.materialKind === "lambert" ? createInstancedPartLambertMaterial(d.part.material) : createInstancedPartMaterial(d.part.material),
    );
    const assets = createChristmasPropAssets({ loadProp: () => new Promise(() => {}) });
    materials.push(CHRISTMAS_VILLAGE_TIERS[tier].vertexColorMaterial === "lambert" ? assets.lambertMaterial : assets.standardMaterial);
    for (const m of materials) {
      const plain =
        m instanceof MeshStandardMaterial &&
        m.flatShading === false &&
        m.vertexColors === false &&
        m.transparent === false &&
        m.side === FrontSide;
      const body =
        tier === "LOW"
          ? m instanceof MeshLambertMaterial && m.vertexColors === true
          : m instanceof MeshStandardMaterial && m.vertexColors === true;
      expect(plain || body, `${tier} ${m.type}`).toBe(true);
      if (tier === "LOW") expect(m instanceof MeshStandardMaterial && m.vertexColors).toBe(false);
      m.dispose();
    }
    assets.dispose();
  });
});
