import type { LeafShellSpec } from "@/config/krathongModel.config";

/*
 * MFW-114: the leaf-shell builder and the mesh-data helpers it needs, moved out of krathongMeshData.ts so the effect layer reaches
 * them without the krathong assembler (krathongMeshData.ts re-exports them). Three-free, React-free.
 */

/**
 * Pure (three-free, React-free) builders of the krathong meshes (v2 MFW-48, v3 leaf / petal shells MFW-69). Every mesh is an indexed closed solid with
 * counter-clockwise triangles seen from outside, so it renders FrontSide only with smooth normals.
 */
export interface KrathongMeshData {
  readonly positions: Float32Array; // xyz per vertex
  readonly indices: Uint16Array; // CCW seen from outside; every mesh is a closed solid
  readonly vertexCount: number;
  readonly triangleCount: number;
}

export const XYZ = 3;
export const TRI = 3;
export const MAX_VERTICES = 65_535;
export const SPINE_MIDPOINT = 0.5;
export const HALF = 0.5;
export const MIN_SHELL_ROWS = 2;
export const MIN_SHELL_COLUMNS = 3;

export function finishMeshData(positions: readonly number[], indices: readonly number[]): KrathongMeshData {
  const vertexCount = positions.length / XYZ;
  if (vertexCount > MAX_VERTICES) throw new RangeError(`krathong mesh has ${vertexCount} vertices (max ${MAX_VERTICES})`);
  return Object.freeze({
    positions: Float32Array.from(positions),
    indices: Uint16Array.from(indices),
    vertexCount,
    triangleCount: indices.length / TRI,
  });
}

export const isInt = (n: number, min: number) => Number.isInteger(n) && n >= min;

/** Width of a leaf / petal shell at spine parameter t (clamped to [0, 1]): width · sin(π·t^e)^fullness, peak at widestAt. */
export function leafShellWidthAt(spec: LeafShellSpec, t: number): number {
  const u = Math.min(1, Math.max(0, t));
  const exponent = Math.log(HALF) / Math.log(spec.widestAt);
  return spec.width * Math.max(0, Math.sin(Math.PI * u ** exponent)) ** spec.fullness;
}

export function assertLeafShell(spec: LeafShellSpec): void {
  const { length, width, widestAt, fullness, baseTiltRad, bendRad, fold, cup, thickness, rows, columns } = spec;
  const fields = [length, width, widestAt, fullness, baseTiltRad, bendRad, fold, cup, thickness, rows, columns];
  if (fields.some((v) => !Number.isFinite(v))) throw new RangeError("leaf shell fields must be finite");
  if (length <= 0 || width <= 0 || thickness <= 0) throw new RangeError("leaf shell length, width and thickness must be > 0");
  if (widestAt <= 0 || widestAt >= 1) throw new RangeError("leaf shell widestAt must be in (0, 1)");
  if (fullness <= 0) throw new RangeError("leaf shell fullness must be > 0");
  if (fold < 0 || cup < 0) throw new RangeError("leaf shell fold and cup must be ≥ 0");
  if (!isInt(rows, MIN_SHELL_ROWS)) throw new RangeError(`leaf shell rows must be an integer ≥ ${MIN_SHELL_ROWS}`);
  if (!isInt(columns, MIN_SHELL_COLUMNS) || columns % 2 === 0) {
    throw new RangeError(`leaf shell columns must be an odd integer ≥ ${MIN_SHELL_COLUMNS}`);
  }
}

/**
 * Curved, tapered banana-leaf / petal shell (MFW-69): a thin closed lens. The front (inner / upper, −n) face carries the
 * V fold (midrib crease) and the cup; the back face bulges by `thickness` toward +n; both faces share the edge columns.
 * Vertex layout: 0 base pole · front rows (R × K) · back interior (R × (K − 2)) · tip pole.
 */
export function buildLeafShellMeshData(spec: LeafShellSpec): KrathongMeshData {
  assertLeafShell(spec);
  const { length, width, baseTiltRad, bendRad, fold, cup, thickness, rows: R, columns: K } = spec;
  const segments = R + 1;
  const step = length / segments;
  const spineY: number[] = [0];
  const spineZ: number[] = [0];
  for (let k = 1; k <= segments; k++) {
    const phi = baseTiltRad + bendRad * ((k - SPINE_MIDPOINT) / segments);
    spineY.push(spineY[k - 1] + step * Math.cos(phi));
    spineZ.push(spineZ[k - 1] + step * Math.sin(phi));
  }
  const across = (c: number) => -1 + (2 * c) / (K - 1);
  const front: number[] = [];
  const back: number[] = [];
  for (let i = 1; i <= R; i++) {
    const t = i / segments;
    const phi = baseTiltRad + bendRad * t;
    const ny = -Math.sin(phi); // n_i = (0, −sin φ, cos φ): the back direction; front f = −n
    const nz = Math.cos(phi);
    const w = leafShellWidthAt(spec, t);
    for (let c = 0; c < K; c++) {
      const s = across(c);
      const lift = w * (fold * Math.abs(s) + cup * s * s);
      const fx = s * w * HALF;
      const fy = spineY[i] - ny * lift;
      const fz = spineZ[i] - nz * lift;
      front.push(fx, fy, fz);
      if (c > 0 && c < K - 1) {
        const d = thickness * (1 - s * s) * (w / width);
        back.push(fx, fy + ny * d, fz + nz * d);
      }
    }
  }
  const positions = [0, 0, 0, ...front, ...back, 0, spineY[segments], spineZ[segments]];
  const tip = positions.length / XYZ - 1;
  const F = (i: number, c: number) => 1 + (i - 1) * K + c;
  const B = (i: number, c: number) => (c === 0 || c === K - 1 ? F(i, c) : 1 + R * K + (i - 1) * (K - 2) + (c - 1));
  const indices: number[] = [];
  for (let c = 0; c < K - 1; c++) {
    indices.push(0, F(1, c), F(1, c + 1), 0, B(1, c + 1), B(1, c));
    for (let i = 1; i < R; i++) {
      indices.push(F(i, c), F(i + 1, c), F(i, c + 1), F(i, c + 1), F(i + 1, c), F(i + 1, c + 1));
      indices.push(B(i, c), B(i, c + 1), B(i + 1, c), B(i, c + 1), B(i + 1, c + 1), B(i + 1, c));
    }
    indices.push(F(R, c), tip, F(R, c + 1), B(R, c), B(R, c + 1), tip);
  }
  return finishMeshData(positions, indices);
}
