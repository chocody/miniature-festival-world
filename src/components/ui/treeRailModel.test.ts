// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_TREE_BAND_METRICS as M } from "@/components/canvas3d/christmas/christmasCamera";
import { bandAtDepth, bandFocusDepth, treeRigBounds, treeTopY } from "@/core/camera/treeRig";
import { railDepth, railFrame, railKeyDepth, railShare, TREE_ART_BOX, TREE_RAIL_MIN_FRAME, TREE_RAIL_PAGE_BANDS, treeArtTiers } from "./treeRailModel";

const COUNTS = [2, 12, 40, 250];

describe("treeRailModel (MFW-174)", () => {
  it("RM1 the rail runs from the star's tip to the ground, true to height, and back", () => {
    for (const n of COUNTS) {
      const ground = treeTopY(M, n) - M.groundY;
      expect(railShare(M, n, -M.topMargin)).toBe(0);
      expect(railShare(M, n, ground)).toBeCloseTo(1, 12);
      expect(railShare(M, n, (ground - M.topMargin) / 2)).toBeCloseTo(0.5, 12);
      for (const share of [0, 0.123, 0.5, 0.987, 1]) expect(railShare(M, n, railDepth(M, n, share))).toBeCloseTo(share, 12);
    }
  });

  it("RM2 every band can be reached and its place is in order", () => {
    for (const n of COUNTS) {
      const shares = Array.from({ length: n }, (_, i) => railShare(M, n, bandFocusDepth(M, n, i + 1)));
      expect(shares.every((s, i) => s > (shares[i - 1] ?? 0) && s < 1)).toBe(true);
      shares.forEach((s, i) => expect(bandAtDepth(M, n, railDepth(M, n, s))).toBe(i + 1));
    }
  });

  it("RM3 the frame is the visible part, cut at the ends of the tree", () => {
    const n = 12;
    const length = treeTopY(M, n) - M.groundY + M.topMargin;
    const f = railFrame(M, n, { top: 10, bottom: 20 })!;
    expect(f.top).toBeCloseTo((10 + M.topMargin) / length, 12);
    expect(f.height).toBeCloseTo(10 / length, 12);
    const up = railFrame(M, n, { top: -5, bottom: 8 })!;
    expect(up.top).toBe(0);
    expect(up.height).toBeCloseTo((8 + M.topMargin) / length, 12);
    const down = railFrame(M, n, { top: length - 9, bottom: length + 9 })!;
    expect(down.top + down.height).toBeCloseTo(1, 12);
    expect(railFrame(M, n, { top: -99, bottom: 999 })).toEqual({ top: 0, height: 1 });
    expect(railFrame(M, n, { top: Number.NaN, bottom: Number.NaN })).toBeNull();
  });

  it("RM4 on a very tall tree the frame keeps a size one can see, inside the rail and around the visible part", () => {
    const n = 250;
    const { minDepth, maxDepth } = treeRigBounds(M, n);
    for (const depth of [minDepth, 300, 611, maxDepth]) {
      const f = railFrame(M, n, { top: depth - 3, bottom: depth + 3 })!;
      expect(f.height).toBeCloseTo(TREE_RAIL_MIN_FRAME, 12);
      expect(f.top).toBeGreaterThanOrEqual(0);
      expect(f.top + f.height).toBeLessThanOrEqual(1 + 1e-12);
      expect(railShare(M, n, depth)).toBeGreaterThanOrEqual(f.top);
      expect(railShare(M, n, depth)).toBeLessThanOrEqual(f.top + f.height);
    }
  });

  it("RM5 the keys go to band middles, from where the camera is going, and stop at the ends", () => {
    const n = 40;
    const at = (b: number) => bandFocusDepth(M, n, b);
    const to = (key: string, from: number) => railKeyDepth(key, M, n, at(from) + 1);
    for (const key of ["ArrowUp", "ArrowLeft"]) expect(to(key, 20)).toBe(at(19));
    for (const key of ["ArrowDown", "ArrowRight"]) expect(to(key, 20)).toBe(at(21));
    expect(to("PageUp", 20)).toBe(at(20 - TREE_RAIL_PAGE_BANDS));
    expect(to("PageDown", 20)).toBe(at(20 + TREE_RAIL_PAGE_BANDS));
    expect(to("Home", 20)).toBe(at(1));
    expect(to("End", 20)).toBe(at(n));
    expect([to("ArrowUp", 1), to("PageUp", 3), to("ArrowDown", n), to("PageDown", n - 2)]).toEqual([at(1), at(1), at(n), at(n)]);
    for (const key of ["Tab", "Enter", " ", "a", "toString"]) expect(to(key, 20)).toBeNull();
  });

  it("RM6 the drawing has more tiers for a taller tree up to a legible number, and stays in its box", () => {
    expect(COUNTS.map((n) => treeArtTiers(n).length)).toEqual([8, 14, 14, 14]);
    for (const n of COUNTS) {
      for (const d of treeArtTiers(n)) {
        const [x0, y0, x1, x2, y2, x3] = d.match(/-?[\d.]+/g)!.map(Number);
        for (const x of [x0, x1, x2, x3]) expect(x > 0 && x < TREE_ART_BOX.width).toBe(true);
        expect(y0).toBeLessThan(y2);
        expect(y2).toBeLessThanOrEqual(TREE_ART_BOX.height);
      }
    }
  });
});
