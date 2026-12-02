import { describe, expect, it } from "vitest";
import { ORNAMENT_MAX_TRIANGLES_BY_LOD } from "./ornamentModels.config";
import { STAR_DESIGN_IDS } from "./starDesigns.config";
import {
  STAR_DESIGN_SOURCES,
  STAR_DESIGN_THUMBNAIL_PX,
  STAR_GLB_DESIGN_IDS,
  STAR_LODS,
  STAR_MAX_TRIANGLES_BY_LOD,
  STAR_MODEL_RADIUS,
  STAR_PROCEDURAL_DESIGN_IDS,
  STAR_PROCEDURAL_SHAPES,
  starDesignThumbnailUrl,
  starDesignUrl,
  type StarLod,
  type StarShapeSpec,
} from "./starModels.config";

const HEX = /^#[0-9A-F]{6}$/i;

/** Plan 2 triangle formulas: pillow 4·points·edgeSegments·(2·rings − 1), comet tail 2·segments·rings. */
function formulaTriangles(shape: StarShapeSpec, lod: StarLod): number {
  const d = shape.detail[lod];
  const head = 4 * shape.star.points * d.edgeSegments * (2 * d.rings - 1);
  if (shape.kind === "pillow") return head;
  const t = shape.tailDetail[lod];
  return head + 2 * t.segments * t.rings;
}

const shapes = () => STAR_PROCEDURAL_DESIGN_IDS.map((id) => [id, STAR_PROCEDURAL_SHAPES[id] as StarShapeSpec] as const);

describe("star model config (MFW-139)", () => {
  it("SR1: the registry covers every star design, glb or procedural, frozen", () => {
    expect(Object.keys(STAR_DESIGN_SOURCES).sort()).toEqual([...STAR_DESIGN_IDS].sort());
    expect(STAR_DESIGN_SOURCES.star_classic_01.kind).toBe("glb");
    expect(STAR_DESIGN_SOURCES.star_sparkle_01.kind).toBe("procedural");
    expect(STAR_DESIGN_SOURCES.star_comet_01.kind).toBe("procedural");
    expect(Object.isFrozen(STAR_DESIGN_SOURCES)).toBe(true);
    for (const id of STAR_DESIGN_IDS) expect(Object.isFrozen(STAR_DESIGN_SOURCES[id]), id).toBe(true);
  });

  it("SR2: glb and procedural ids partition STAR_DESIGN_IDS in order", () => {
    expect([...STAR_GLB_DESIGN_IDS]).toEqual(["star_classic_01"]);
    expect([...STAR_PROCEDURAL_DESIGN_IDS]).toEqual(["star_sparkle_01", "star_comet_01"]);
    expect([...STAR_GLB_DESIGN_IDS, ...STAR_PROCEDURAL_DESIGN_IDS].sort()).toEqual([...STAR_DESIGN_IDS].sort());
    for (const id of STAR_GLB_DESIGN_IDS) expect(STAR_PROCEDURAL_DESIGN_IDS).not.toContain(id);
  });

  it("SR3: URLs: a glb design has one per LOD, a procedural design none", () => {
    expect(starDesignUrl("star_classic_01", "medium")).toBe("/models/new-year/star_classic_01.medium.glb");
    expect(starDesignUrl("star_sparkle_01", "full")).toBeNull();
    expect(starDesignUrl("star_comet_01", "low")).toBeNull();
  });

  it("SR4: every procedural design has a shape whose colour is its fallback colour", () => {
    expect(Object.keys(STAR_PROCEDURAL_SHAPES).sort()).toEqual([...STAR_PROCEDURAL_DESIGN_IDS].sort());
    for (const [id, shape] of shapes()) {
      expect(STAR_DESIGN_SOURCES[id].fallbackColor, id).toBe(shape.color);
      expect(shape.color, id).toMatch(HEX);
      if (shape.kind === "comet") expect(shape.tail.color, id).toMatch(HEX);
      expect(Object.isFrozen(shape), id).toBe(true);
    }
    for (const id of STAR_DESIGN_IDS) expect(STAR_DESIGN_SOURCES[id].fallbackColor, id).toMatch(HEX);
  });

  it("SR5: LODs, guards and radius; formula triangles fit the guards and decrease", () => {
    expect([...STAR_LODS]).toEqual(["full", "medium", "low"]);
    expect(STAR_MAX_TRIANGLES_BY_LOD).toBe(ORNAMENT_MAX_TRIANGLES_BY_LOD);
    expect(STAR_MAX_TRIANGLES_BY_LOD).toEqual({ full: 4000, medium: 400, low: 100 });
    expect(STAR_MODEL_RADIUS).toBe(1);
    for (const [id, shape] of shapes()) {
      const counts = STAR_LODS.map((lod) => formulaTriangles(shape, lod));
      STAR_LODS.forEach((lod, i) => expect(counts[i], `${id}.${lod}`).toBeLessThanOrEqual(STAR_MAX_TRIANGLES_BY_LOD[lod]));
      expect(counts[0], id).toBeGreaterThan(counts[1]);
      expect(counts[1], id).toBeGreaterThan(counts[2]);
    }
  });

  it("SR6: detail values are integers ≥ 1 (tail segments ≥ 3); ratios > 0, innerRatio < 1", () => {
    for (const [id, shape] of shapes()) {
      for (const lod of STAR_LODS) {
        const d = shape.detail[lod];
        for (const v of [d.edgeSegments, d.rings]) {
          expect(Number.isInteger(v), `${id}.${lod}`).toBe(true);
          expect(v, `${id}.${lod}`).toBeGreaterThanOrEqual(1);
        }
        if (shape.kind === "comet") {
          const t = shape.tailDetail[lod];
          expect(Number.isInteger(t.segments) && Number.isInteger(t.rings), `${id}.${lod} tail`).toBe(true);
          expect(t.segments, `${id}.${lod} tail`).toBeGreaterThanOrEqual(3);
          expect(t.rings, `${id}.${lod} tail`).toBeGreaterThanOrEqual(1);
        }
      }
      expect(Number.isInteger(shape.star.points) && shape.star.points >= 3, id).toBe(true);
      expect(shape.star.innerRatio, id).toBeGreaterThan(0);
      expect(shape.star.innerRatio, id).toBeLessThan(1);
      expect(shape.star.depthRatio, id).toBeGreaterThan(0);
      if (shape.kind === "comet") {
        expect(shape.tail.lengthRatio, id).toBeGreaterThan(0);
        expect(shape.tail.radiusRatio, id).toBeGreaterThan(0);
      }
    }
  });

  it("SR7: thumbnails", () => {
    expect(starDesignThumbnailUrl("star_comet_01")).toBe("/ui/star-designs/star_comet_01.png");
    expect(STAR_DESIGN_THUMBNAIL_PX).toBe(112);
  });
});
