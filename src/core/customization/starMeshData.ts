import {
  STAR_MODEL_RADIUS,
  STAR_PROCEDURAL_SHAPES,
  type CometTailDetail,
  type CometTailShape,
  type PillowStarDetail,
  type PillowStarShape,
  type StarLod,
} from "@/config/starModels.config";
import type { StarDesignId } from "@/config/starDesigns.config";
import { hexToLinearRgb } from "@/core/math/relativeLuminance";
import type { DesignMeshData } from "./designGlb";
import { applyMeshTransform, buildLatheMeshData, mergeMeshData, type KrathongMeshData } from "./krathongMeshData";

/**
 * Pure (three-free, React-free, no randomness) builders of the procedural New Year wish stars (MFW-139, backlog 17.14;
 * docs/design/models.md §14). The output follows the design-body contract (DesignMeshData): +Y up, +Z outward, bbox centre
 * at the origin, bounding radius STAR_MODEL_RADIUS, smooth normals and linear RGBA vertex colours.
 */

const XYZ = 3;
const RGBA = 4;
const TRI = 3;
const DEG = Math.PI / 180;
const HALF_TURN_DEG = 180;
const MAX_VERTICES = 65_535;
const MIN_POINTS = 3;
const MIN_DETAIL = 1;
const MIN_TAIL_SEGMENTS = 3;
const CENTRES = 2; // front and back centre vertices
const BYTE_MAX = 255;
const QUARTER_TURN = Math.PI / 2;

const isInt = (n: number, min: number) => Number.isInteger(n) && n >= min;

function freezeMesh(positions: readonly number[], indices: readonly number[]): KrathongMeshData {
  const vertexCount = positions.length / XYZ;
  if (vertexCount > MAX_VERTICES) throw new RangeError(`star mesh has ${vertexCount} vertices (max ${MAX_VERTICES})`);
  return Object.freeze({
    positions: Float32Array.from(positions),
    indices: Uint16Array.from(indices),
    vertexCount,
    triangleCount: indices.length / TRI,
  });
}

/**
 * Closed rounded star, CCW seen from outside, tip radius 1 (not normalised). Outline: 2·points·edgeSegments vertices at z = 0
 * (tips at radius 1, valleys at innerRatio, straight edges split into edgeSegments parts). Rings j = 1…rings are the outline
 * scaled by s = j/rings at z = ±depthRatio·√(1 − s²); the outer ring is shared by the front and the back.
 * Vertices 2 + n(2·rings − 1), triangles 4·points·edgeSegments·(2·rings − 1).
 */
export function buildPillowStarMeshData(shape: PillowStarShape, detail: PillowStarDetail): KrathongMeshData {
  const { points, innerRatio, depthRatio, firstTipDeg } = shape;
  const { edgeSegments, rings } = detail;
  if (!isInt(points, MIN_POINTS)) throw new RangeError(`star points must be an integer ≥ ${MIN_POINTS}`);
  if (!(innerRatio > 0 && innerRatio < 1)) throw new RangeError("star innerRatio must be in (0, 1)");
  if (!Number.isFinite(depthRatio) || !(depthRatio > 0)) throw new RangeError("star depthRatio must be finite and > 0");
  if (!isInt(edgeSegments, MIN_DETAIL)) throw new RangeError(`star edgeSegments must be an integer ≥ ${MIN_DETAIL}`);
  if (!isInt(rings, MIN_DETAIL)) throw new RangeError(`star rings must be an integer ≥ ${MIN_DETAIL}`);

  const corners = 2 * points;
  const corner = (k: number): [number, number] => {
    const a = (firstTipDeg + (k * HALF_TURN_DEG) / points) * DEG;
    const r = k % 2 === 0 ? 1 : innerRatio;
    return [r * Math.cos(a), r * Math.sin(a)];
  };
  const outline: [number, number][] = [];
  for (let k = 0; k < corners; k++) {
    const [ax, ay] = corner(k);
    const [bx, by] = corner((k + 1) % corners);
    for (let m = 0; m < edgeSegments; m++) {
      const t = m / edgeSegments;
      outline.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
  }
  const n = outline.length;
  const positions: number[] = [0, 0, depthRatio, 0, 0, -depthRatio];
  // Front rings 1…rings (ring `rings` = the shared outer ring at z = 0), then back rings 1…rings − 1.
  const ringAt = (j: number, sign: number) => {
    const s = j / rings;
    const z = j === rings ? 0 : sign * depthRatio * Math.sqrt(1 - s * s);
    for (const [x, y] of outline) positions.push(x * s, y * s, z);
  };
  for (let j = 1; j <= rings; j++) ringAt(j, 1);
  for (let j = 1; j < rings; j++) ringAt(j, -1);
  const front = (j: number, k: number) => CENTRES + (j - 1) * n + (k % n);
  const back = (j: number, k: number) => (j === rings ? front(j, k) : CENTRES + rings * n + (j - 1) * n + (k % n));
  const indices: number[] = [];
  for (let k = 0; k < n; k++) {
    indices.push(0, front(1, k), front(1, k + 1));
    indices.push(1, back(1, k + 1), back(1, k));
    for (let j = 1; j < rings; j++) {
      indices.push(front(j, k), front(j + 1, k), front(j + 1, k + 1), front(j, k), front(j + 1, k + 1), front(j, k + 1));
      indices.push(back(j, k), back(j + 1, k + 1), back(j + 1, k), back(j, k), back(j, k + 1), back(j + 1, k + 1));
    }
  }
  return freezeMesh(positions, indices);
}

/**
 * Comet tail: a lathe cone from the head centre, radius radiusRatio·(1 − t)² along lengthRatio, turned so that the lathe
 * axis +Y points to (cos φ, sin φ, 0), φ = directionDeg. Triangles 2·segments·rings.
 */
export function buildCometTailMeshData(tail: CometTailShape, detail: CometTailDetail): KrathongMeshData {
  const { lengthRatio, radiusRatio, directionDeg } = tail;
  const { segments, rings } = detail;
  if (!isInt(segments, MIN_TAIL_SEGMENTS)) throw new RangeError(`comet tail segments must be an integer ≥ ${MIN_TAIL_SEGMENTS}`);
  if (!isInt(rings, MIN_DETAIL)) throw new RangeError(`comet tail rings must be an integer ≥ ${MIN_DETAIL}`);
  if (!(lengthRatio > 0) || !(radiusRatio > 0) || !Number.isFinite(lengthRatio) || !Number.isFinite(radiusRatio))
    throw new RangeError("comet tail ratios must be finite and > 0");
  const profile: [number, number][] = [[0, 0]];
  for (let j = 1; j <= rings; j++) {
    const t = (j - 1) / rings;
    profile.push([radiusRatio * (1 - t) ** 2, lengthRatio * t]);
  }
  profile.push([0, lengthRatio]);
  const phi = directionDeg * DEG;
  return applyMeshTransform(buildLatheMeshData(profile, segments), { rotateXRad: QUARTER_TURN - phi, rotateYRad: QUARTER_TURN });
}

/** p′ = (p − c)·radius / max |p − c| with c the bbox centre (TS twin of normaliseToBoundingRadius in the model scripts). */
export function normaliseToModelRadius(positions: Float32Array, radius: number): Float32Array {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += XYZ) {
    minX = Math.min(minX, positions[i]); maxX = Math.max(maxX, positions[i]);
    minY = Math.min(minY, positions[i + 1]); maxY = Math.max(maxY, positions[i + 1]);
    minZ = Math.min(minZ, positions[i + 2]); maxZ = Math.max(maxZ, positions[i + 2]);
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
  let maxR = 0;
  for (let i = 0; i < positions.length; i += XYZ) maxR = Math.max(maxR, Math.hypot(positions[i] - cx, positions[i + 1] - cy, positions[i + 2] - cz));
  if (!(maxR > 0)) throw new Error("mesh has no extent");
  const s = radius / maxR;
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += XYZ) {
    out[i] = (positions[i] - cx) * s;
    out[i + 1] = (positions[i + 1] - cy) * s;
    out[i + 2] = (positions[i + 2] - cz) * s;
  }
  return out;
}

/** Area-weighted smooth vertex normals (unit length); a vertex whose sum is zero gets (0, 0, 1). */
export function computeSmoothNormals(positions: Float32Array, indices: ArrayLike<number>): Float32Array {
  const sum = new Float64Array(positions.length);
  for (let t = 0; t < indices.length; t += TRI) {
    const a = indices[t] * XYZ, b = indices[t + 1] * XYZ, c = indices[t + 2] * XYZ;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) {
      sum[v] += nx;
      sum[v + 1] += ny;
      sum[v + 2] += nz;
    }
  }
  const out = new Float32Array(positions.length);
  for (let i = 0; i < sum.length; i += XYZ) {
    const len = Math.hypot(sum[i], sum[i + 1], sum[i + 2]);
    if (len > 0) {
      out[i] = sum[i] / len;
      out[i + 1] = sum[i + 1] / len;
      out[i + 2] = sum[i + 2] / len;
    } else {
      out[i + 2] = 1;
    }
  }
  return out;
}

function linearBytes(hex: string): [number, number, number] {
  const [r, g, b] = hexToLinearRgb(hex);
  return [Math.round(r * BYTE_MAX), Math.round(g * BYTE_MAX), Math.round(b * BYTE_MAX)];
}

/** The procedural design body of a star design at one LOD. Throws for a design without a procedural shape. */
export function buildStarDesignMeshData(design: StarDesignId, lod: StarLod): DesignMeshData {
  const shape = STAR_PROCEDURAL_SHAPES[design];
  if (shape === undefined) throw new Error(`star design ${design} has no procedural shape`);
  const head = buildPillowStarMeshData(shape.star, shape.detail[lod]);
  const mesh = shape.kind === "comet" ? mergeMeshData([head, buildCometTailMeshData(shape.tail, shape.tailDetail[lod])]) : head;
  const positions = normaliseToModelRadius(mesh.positions, STAR_MODEL_RADIUS);
  const normals = computeSmoothNormals(positions, mesh.indices);
  const headRgb = linearBytes(shape.color);
  const tailRgb = shape.kind === "comet" ? linearBytes(shape.tail.color) : headRgb;
  const colors = new Uint8Array(mesh.vertexCount * RGBA);
  for (let v = 0; v < mesh.vertexCount; v++) {
    const rgb = v < head.vertexCount ? headRgb : tailRgb;
    colors.set([rgb[0], rgb[1], rgb[2], BYTE_MAX], v * RGBA);
  }
  return Object.freeze({ positions, normals, colors, indices: Uint16Array.from(mesh.indices) });
}
