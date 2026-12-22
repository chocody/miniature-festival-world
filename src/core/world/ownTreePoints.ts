import type { PublicCreation } from "@/services/api/creationTypes";
import { bandHeight, treeCoordDepth, treeHullRadiusAtDepth, tiersOfBand, tierDepthFromTop, type GrowingTreeConfig } from "./growingTree";
import { findTreeOrnamentCoord } from "./treeOrnaments";

/*
 * MFW-173 (backlog 16.49): where this device's own ornaments are on the tree, for the overview. Pure. It uses only what the page already
 * has: the device list's band numbers, and the public coord of an ornament whose band is streamed. Nothing is requested or stored.
 */

export interface OwnTreePoint {
  /** Below the top of tier 0. */
  readonly depth: number;
  readonly radius: number;
  /** The side of the tree, 0 = +Z. Null: only the band is known, so the point marks the band's height. */
  readonly angleRad: number | null;
}

const DEG_TO_RAD = Math.PI / 180;

/** One point per ornament with a known coord, and one per band for the others. Bands the tree does not have (yet) are left out. */
export function ownTreePoints(
  tree: GrowingTreeConfig,
  n: number,
  own: readonly { readonly id: string; readonly zoneId: number }[],
  streamed: Readonly<Record<number, readonly PublicCreation[]>>,
): readonly OwnTreePoint[] {
  const points: OwnTreePoint[] = [];
  const bandOnly = new Set<number>();
  for (const { id, zoneId } of own) {
    if (!(zoneId >= 1 && zoneId <= n)) continue;
    const items = streamed[zoneId];
    const coord = findTreeOrnamentCoord(items, id);
    if (coord !== null) {
      const depth = treeCoordDepth(tree, coord);
      points.push({ depth, radius: treeHullRadiusAtDepth(tree, depth), angleRad: coord.angleDeg * DEG_TO_RAD });
    } else if (items === undefined) bandOnly.add(zoneId); // a loaded band without it: the ornament is gone
  }
  for (const band of bandOnly) {
    const depth = tierDepthFromTop(tree, tiersOfBand(tree, band)[0]) + bandHeight(tree, band) / 2;
    points.push({ depth, radius: 0, angleRad: null });
  }
  return Object.freeze(points);
}
