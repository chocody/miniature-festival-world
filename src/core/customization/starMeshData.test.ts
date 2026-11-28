import { describe, expect, it } from "vitest";
import {
  STAR_LODS,
  STAR_MAX_TRIANGLES_BY_LOD,
  STAR_PROCEDURAL_DESIGN_IDS,
  STAR_PROCEDURAL_SHAPES,
  type StarLod,
  type StarShapeSpec,
} from "@/config/starModels.config";
import type { StarDesignId } from "@/config/starDesigns.config";
import { hexToLinearRgb } from "@/core/math/relativeLuminance";
import { meshSignedVolume } from "./krathongMeshData";
import { buildCometTailMeshData, buildPillowStarMeshData, buildStarDesignMeshData } from "./starMeshData";

const PILLOW = { points: 5, innerRatio: 0.5, depthRatio: 0.3, firstTipDeg: 90 };
const TAIL = { lengthRatio: 1.8, radiusRatio: 0.3, directionDeg: 270, color: "#ACC3C7" };
const EXPECTED: Record<string, Record<StarLod, number>> = {
  star_sparkle_01: { full: 1920, medium: 160, low: 48 },
  star_comet_01: { full: 1512, medium: 168, low: 84 },
};
const PAIRS = STAR_PROCEDURAL_DESIGN_IDS.flatMap((id) => STAR_LODS.map((lod) => [id, lod] as const));

function formulaTriangles(shape: StarShapeSpec, lod: StarLod): number {
  const d = shape.detail[lod];
  const head = 4 * shape.star.points * d.edgeSegments * (2 * d.rings - 1);
  if (shape.kind === "pillow") return head;
  const t = shape.tailDetail[lod];
  return head + 2 * t.segments * t.rings;
}

function linearBytes(hex: string): number[] {
  return [...hexToLinearRgb(hex).map((c) => Math.round(c * 255)), 255];
}

function extentOf(positions: Float32Array) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let maxRadius = 0;
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], positions[i + k]);
      max[k] = Math.max(max[k], positions[i + k]);
    }
    maxRadius = Math.max(maxRadius, Math.hypot(positions[i], positions[i + 1], positions[i + 2]));
  }
  return { min, max, size: max.map((v, k) => v - min[k]), maxRadius };
}

/** Every undirected edge is used by exactly two triangles. */
function isClosed(indices: ArrayLike<number>): boolean {
  const count = new Map<string, number>();
  for (let t = 0; t < indices.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = indices[t + e];
      const b = indices[t + ((e + 1) % 3)];
      const key = a < b ? `${a}/${b}` : `${b}/${a}`;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  }
  return [...count.values()].every((n) => n === 2);
}

const headVertexCount = (id: StarDesignId, lod: StarLod) => {
  const shape = STAR_PROCEDURAL_SHAPES[id] as StarShapeSpec;
  const d = shape.detail[lod];
  return 2 + 2 * shape.star.points * d.edgeSegments * (2 * d.rings - 1);
};

describe("procedural wish-star meshes (MFW-139)", () => {
  it("SM1: pillow vertex and triangle counts; a closed CCW solid", () => {
    const one = buildPillowStarMeshData(PILLOW, { edgeSegments: 1, rings: 1 });
    expect(one.triangleCount).toBe(20);
    expect(one.vertexCount).toBe(12);
    const detailed = buildPillowStarMeshData(PILLOW, { edgeSegments: 2, rings: 3 });
    expect(detailed.triangleCount).toBe(200);
    expect(detailed.vertexCount).toBe(102);
    for (const mesh of [one, detailed]) {
      expect(isClosed(mesh.indices)).toBe(true);
      expect(meshSignedVolume(mesh)).toBeGreaterThan(0);
    }
  });

  it("SM2: the pillow tip, XY radius and depth", () => {
    const { positions } = buildPillowStarMeshData(PILLOW, { edgeSegments: 2, rings: 3 });
    let tip = false;
    let maxXY = 0;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]];
      if (Math.abs(x) <= 1e-6 && Math.abs(y - 1) <= 1e-6 && Math.abs(z) <= 1e-6) tip = true;
      maxXY = Math.max(maxXY, Math.hypot(x, y));
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    expect(tip).toBe(true);
    expect(maxXY).toBeCloseTo(1, 6);
    expect(minZ).toBeCloseTo(-0.3, 6);
    expect(maxZ).toBeCloseTo(0.3, 6);
  });

  it("SM3: invalid shapes throw RangeError", () => {
    const d = { edgeSegments: 1, rings: 1 };
    expect(() => buildPillowStarMeshData({ ...PILLOW, points: 2 }, d)).toThrow(RangeError);
    expect(() => buildPillowStarMeshData({ ...PILLOW, points: 4.5 }, d)).toThrow(RangeError);
    expect(() => buildPillowStarMeshData({ ...PILLOW, innerRatio: 0 }, d)).toThrow(RangeError);
    expect(() => buildPillowStarMeshData({ ...PILLOW, innerRatio: 1 }, d)).toThrow(RangeError);
    expect(() => buildPillowStarMeshData({ ...PILLOW, depthRatio: 0 }, d)).toThrow(RangeError);
    expect(() => buildPillowStarMeshData(PILLOW, { edgeSegments: 0, rings: 1 })).toThrow(RangeError);
    expect(() => buildPillowStarMeshData(PILLOW, { edgeSegments: 1, rings: 1.5 })).toThrow(RangeError);
    expect(() => buildCometTailMeshData(TAIL, { segments: 2, rings: 2 })).toThrow(RangeError);
  });

  it.each(PAIRS)("SM4: %s.%s triangles equal the formula and fit the guard", (id, lod) => {
    const triangles = buildStarDesignMeshData(id, lod).indices.length / 3;
    expect(triangles).toBe(formulaTriangles(STAR_PROCEDURAL_SHAPES[id] as StarShapeSpec, lod));
    expect(triangles).toBe(EXPECTED[id][lod]);
    expect(triangles).toBeLessThanOrEqual(STAR_MAX_TRIANGLES_BY_LOD[lod]);
  });

  it.each(PAIRS)("SM5: %s.%s is centred, of radius 1 and flat facing +Z", (id, lod) => {
    const { min, max, size, maxRadius } = extentOf(buildStarDesignMeshData(id, lod).positions);
    for (let k = 0; k < 3; k++) expect(Math.abs((min[k] + max[k]) / 2), `axis ${k}`).toBeLessThanOrEqual(1e-6);
    expect(maxRadius).toBeGreaterThanOrEqual(1 - 1e-6);
    expect(maxRadius).toBeLessThanOrEqual(1 + 1e-6);
    expect(size[2]).toBeLessThan(size[0]);
    expect(size[2]).toBeLessThan(size[1]);
  });

  it.each(PAIRS)("SM6: %s.%s has unit normals; the front-most vertex faces +Z", (id, lod) => {
    const { positions, normals } = buildStarDesignMeshData(id, lod);
    let front = 0;
    for (let v = 0; v < positions.length / 3; v++) {
      expect(Math.abs(Math.hypot(normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]) - 1), `vertex ${v}`).toBeLessThanOrEqual(1e-5);
      if (positions[v * 3 + 2] > positions[front * 3 + 2]) front = v;
    }
    expect(normals[front * 3 + 2]).toBeGreaterThan(0.9);
  });

  it("SM7: vertex colours; the comet tail points to 270°", () => {
    for (const lod of STAR_LODS) {
      const sparkle = buildStarDesignMeshData("star_sparkle_01", lod).colors;
      const want = linearBytes("#F2D585");
      for (let i = 0; i < sparkle.length; i += 4) expect([...sparkle.subarray(i, i + 4)], `sparkle.${lod} ${i / 4}`).toEqual(want);

      const comet = buildStarDesignMeshData("star_comet_01", lod);
      const heads = headVertexCount("star_comet_01", lod);
      const keys = new Set<string>();
      const head = [0, 0];
      const tail = [0, 0];
      const vertices = comet.positions.length / 3;
      for (let v = 0; v < vertices; v++) {
        const colour = [...comet.colors.subarray(v * 4, v * 4 + 4)];
        keys.add(colour.join(","));
        const isHead = v < heads;
        expect(colour, `comet.${lod} ${v}`).toEqual(linearBytes(isHead ? "#EBDFC4" : "#ACC3C7"));
        const acc = isHead ? head : tail;
        acc[0] += comet.positions[v * 3];
        acc[1] += comet.positions[v * 3 + 1];
      }
      expect([...keys].sort()).toEqual([linearBytes("#EBDFC4").join(","), linearBytes("#ACC3C7").join(",")].sort());
      const dx = tail[0] / (vertices - heads) - head[0] / heads;
      const dy = tail[1] / (vertices - heads) - head[1] / heads;
      const deg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
      expect(Math.abs(deg - 270), `comet.${lod}`).toBeLessThanOrEqual(1);
    }
  });

  it("SM8: a glb design has no procedural shape; builds are deterministic", () => {
    expect(() => buildStarDesignMeshData("star_classic_01", "full")).toThrow(/has no procedural shape/);
    for (const [id, lod] of PAIRS) {
      const a = buildStarDesignMeshData(id, lod);
      const b = buildStarDesignMeshData(id, lod);
      expect(a.positions).toEqual(b.positions);
      expect(a.normals).toEqual(b.normals);
      expect(a.colors).toEqual(b.colors);
      expect(a.indices).toEqual(b.indices);
    }
  });

  it.each(PAIRS)("SM9: %s.%s has uint16 indices in range", (id, lod) => {
    const { positions, indices } = buildStarDesignMeshData(id, lod);
    const vertices = positions.length / 3;
    expect(indices).toBeInstanceOf(Uint16Array);
    expect(vertices).toBeLessThanOrEqual(65_535);
    for (let i = 0; i < indices.length; i++) expect(indices[i] < vertices).toBe(true);
  });
});
