import { buildBlobShadowFan, type BlobShadowFanSpec } from "./blobShadow";
import type { VertexAlphaMeshData } from "./waterHighlights";

/** Render-time only (invariant A). */
export interface MoteFrameOut {
  x: number;
  y: number;
  z: number;
  radius: number;
}
const XYZ = 3;
const RGBA = 4;
/** Planes of the crossed mote fan: xz (as built), xy and yz. */
const CROSSED_PLANES = 3;

export function createMoteFrameOut(): MoteFrameOut {
  return { x: 0, y: 0, z: 0, radius: 0 };
}

/**
 * Soft mote shape (owner, 2026-11-25: tiny soft points, no visible edge): the blob fan (alpha 1 at the centre → 0 at the rim)
 * in three orthogonal planes (xz, xy, yz) through the origin, so it reads as a soft point from every camera yaw without
 * per-frame billboarding. Unit radius; triangles = 3 × the fan's.
 */
export function buildCrossedFanData(spec: BlobShadowFanSpec): VertexAlphaMeshData {
  const fan = buildBlobShadowFan(spec);
  const n = fan.vertexCount;
  const positions = new Float32Array(CROSSED_PLANES * n * XYZ);
  const colors = new Float32Array(CROSSED_PLANES * n * RGBA);
  const indices = new Uint16Array(CROSSED_PLANES * fan.indices.length);
  for (let p = 0; p < CROSSED_PLANES; p++) {
    for (let v = 0; v < n; v++) {
      const a = fan.positions[v * XYZ];
      const b = fan.positions[v * XYZ + 2];
      const o = (p * n + v) * XYZ;
      // plane 0: (a, 0, b) · plane 1: (a, b, 0) · plane 2: (0, a, b)
      positions[o] = p === 2 ? 0 : a;
      positions[o + 1] = p === 0 ? 0 : p === 1 ? b : a;
      positions[o + 2] = p === 1 ? 0 : b;
    }
    colors.set(fan.colors, p * n * RGBA);
    for (let i = 0; i < fan.indices.length; i++) indices[p * fan.indices.length + i] = fan.indices[i] + p * n;
  }
  return { positions, colors, indices, vertexCount: CROSSED_PLANES * n };
}
