// @vitest-environment node
import { describe, expect, it } from "vitest";
import { FALLING_LEAF_LOOK, TAP_SHAKE_WIND } from "@/config/gimmicks.config";
import { GOLDEN_ANGLE_RAD } from "@/core/effects/reactionCurves";
import { TREE_LEAF_PATH_STRIDE, buildLeafAnchor } from "./effectAnchors";

const L = FALLING_LEAF_LOOK;

describe("buildLeafAnchor (MFW-114: leaf paths without a river)", () => {
  it("EA1 slot k spawns at the golden angle on the crown and lands downwind at surfaceY + restLiftY", () => {
    const anchor = buildLeafAnchor(0, { center: { x: 0, y: 1, z: 0 }, radius: 1 }, 2, () => 0.5);
    expect(anchor.treeIndex).toBe(0);
    expect(anchor.slots).toBe(2);
    expect(anchor.paths).toHaveLength(2 * TREE_LEAF_PATH_STRIDE);
    expect(Object.isFrozen(anchor)).toBe(true);
    for (let k = 0; k < 2; k++) {
      const a = k * GOLDEN_ANGLE_RAD;
      const sx = Math.cos(a) * L.spawnRadiusRatio;
      const sy = 1 - L.spawnDropRatio;
      const sz = Math.sin(a) * L.spawnRadiusRatio;
      const p = anchor.paths.subarray(k * TREE_LEAF_PATH_STRIDE, (k + 1) * TREE_LEAF_PATH_STRIDE);
      expect(p[0]).toBeCloseTo(sx, 12);
      expect(p[1]).toBeCloseTo(sy, 12);
      expect(p[2]).toBeCloseTo(sz, 12);
      expect(p[3]).toBeCloseTo(sx + TAP_SHAKE_WIND.windDirX * L.driftDistance, 12);
      expect(p[4]).toBeCloseTo(0.5 + L.restLiftY, 12);
      expect(p[5]).toBeCloseTo(sz + TAP_SHAKE_WIND.windDirZ * L.driftDistance, 12);
    }
  });

  it("EA1b surfaceY is sampled at the landing xz", () => {
    const seen: [number, number][] = [];
    const anchor = buildLeafAnchor(3, { center: { x: 2, y: 1, z: -1 }, radius: 0.5 }, 1, (x, z) => {
      seen.push([x, z]);
      return x + z;
    });
    expect(seen).toEqual([[anchor.paths[3], anchor.paths[5]]]);
    expect(anchor.paths[4]).toBeCloseTo(anchor.paths[3] + anchor.paths[5] + L.restLiftY, 12);
  });

  it("EA2 a null crown gives 0 slots and no paths; slots -1 or 1.5 throw a RangeError", () => {
    const empty = buildLeafAnchor(4, null, 8, () => 0);
    expect(empty).toEqual({ treeIndex: 4, slots: 0, paths: new Float64Array(0) });
    expect(empty.paths).toHaveLength(0);
    const crown = { center: { x: 0, y: 1, z: 0 }, radius: 1 };
    expect(() => buildLeafAnchor(0, crown, -1, () => 0)).toThrow(RangeError);
    expect(() => buildLeafAnchor(0, crown, 1.5, () => 0)).toThrow(RangeError);
  });
});
