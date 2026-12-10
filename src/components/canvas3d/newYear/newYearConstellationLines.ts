import { BufferAttribute, BufferGeometry, LineSegments, type Material } from "three";
import { CONSTELLATION_LINE_SEGMENT_CAPACITY } from "@/config/events/newYear.constellations.config";
import { skyCoordToWorld, type ConstellationSkyConfig } from "@/core/world/constellationSky";
import type { SkyConstellationEdge } from "@/core/world/skyConstellations";

/*
 * MFW-150 (story 17-25): one LineSegments per sky zone with a fixed-capacity geometry that is rewritten in place (never reallocated).
 * Every vertex is derived from the stored PLANAR_ZONE coord and the zone count at apply time (invariants A, B). The geometry carries
 * a normal attribute so the matte material keeps the plinth's shader program (no new program). No React.
 */

export const NEW_YEAR_CONSTELLATIONS_GROUP_NAME = "new-year-constellations";
export const newYearConstellationLinesName = (zoneId: number): string => `new-year-constellation-${zoneId}`;
/** userData keys on each LineSegments: the zone id and the number of drawn segments. */
export const CONSTELLATION_ZONE_USERDATA_KEY = "constellationZone";
export const CONSTELLATION_SEGMENTS_USERDATA_KEY = "constellationSegments";

const VERTEX_CAPACITY = CONSTELLATION_LINE_SEGMENT_CAPACITY * 2;
const VECTOR3_ITEM_SIZE = 3;

export interface ConstellationZoneLines {
  readonly zoneId: number;
  readonly mesh: LineSegments;
  /** Disposes the geometry only (the material is shared and owned by the caller). Once per call, no latch. */
  dispose(): void;
}

export function createConstellationZoneLines(zoneId: number, material: Material): ConstellationZoneLines {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(VERTEX_CAPACITY * VECTOR3_ITEM_SIZE), VECTOR3_ITEM_SIZE));
  const normals = new Float32Array(VERTEX_CAPACITY * VECTOR3_ITEM_SIZE);
  for (let i = 0; i < VERTEX_CAPACITY; i++) normals[i * VECTOR3_ITEM_SIZE + 2] = 1; // the sky-plane normal (+z)
  geometry.setAttribute("normal", new BufferAttribute(normals, VECTOR3_ITEM_SIZE));
  geometry.setDrawRange(0, 0);
  const mesh = new LineSegments(geometry, material);
  mesh.visible = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.name = newYearConstellationLinesName(zoneId);
  mesh.userData[CONSTELLATION_ZONE_USERDATA_KEY] = zoneId;
  mesh.userData[CONSTELLATION_SEGMENTS_USERDATA_KEY] = 0;
  return {
    zoneId,
    mesh,
    dispose() {
      geometry.dispose();
    },
  };
}

/** Rewrites the zone's segments from its edges at the given zone count. More edges than the capacity → RangeError (nothing written). */
export function applyConstellationZoneLines(
  lines: ConstellationZoneLines,
  sky: ConstellationSkyConfig,
  zoneCount: number,
  edges: readonly SkyConstellationEdge[],
): void {
  if (edges.length > CONSTELLATION_LINE_SEGMENT_CAPACITY) {
    throw new RangeError(`${edges.length} constellation links exceed the capacity ${CONSTELLATION_LINE_SEGMENT_CAPACITY}`);
  }
  const geometry = lines.mesh.geometry;
  const attribute = geometry.getAttribute("position") as BufferAttribute;
  const array = attribute.array as Float32Array;
  const write = (vertex: number, x: number, y: number, z: number) => {
    const o = vertex * VECTOR3_ITEM_SIZE;
    array[o] = x;
    array[o + 1] = y;
    array[o + 2] = z;
  };
  for (let i = 0; i < edges.length; i++) {
    const a = skyCoordToWorld(sky, edges[i].from.coord, lines.zoneId, zoneCount);
    const b = skyCoordToWorld(sky, edges[i].to.coord, lines.zoneId, zoneCount);
    write(2 * i, a.x, a.y, a.z);
    write(2 * i + 1, b.x, b.y, b.z);
  }
  // Unused tail vertices repeat vertex 0 (zeros without edges) so the bounding sphere stays tight.
  const filler = edges.length > 0 ? [array[0], array[1], array[2]] : [0, 0, 0];
  for (let v = edges.length * 2; v < VERTEX_CAPACITY; v++) write(v, filler[0], filler[1], filler[2]);
  attribute.needsUpdate = true;
  geometry.setDrawRange(0, 2 * edges.length);
  geometry.computeBoundingSphere();
  lines.mesh.visible = edges.length > 0;
  lines.mesh.userData[CONSTELLATION_SEGMENTS_USERDATA_KEY] = edges.length;
}
