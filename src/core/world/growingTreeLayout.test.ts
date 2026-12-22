// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_CAMERA_ELEVATION_DEG, CHRISTMAS_FRAME_VIEW_SIZE } from "@/config/events/christmas.camera.config";
import {
  CHRISTMAS_GIFT_PILE_RESERVATION,
  CHRISTMAS_SNOW_GROUND,
  CHRISTMAS_STAR_HEIGHT,
  CHRISTMAS_TREE_LOOK,
  CHRISTMAS_TREE_MOUNTED_SKIRT_TIER_CAP,
} from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ZONE_ID_MIN, ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import { bandHeight, tiersOfBand, treeTierGeometry } from "./growingTree";
import { crownTierOffsets, growingTreeLayout, growingTreeView, trunkBasePropAnchor } from "./growingTreeLayout";

const TREE = CHRISTMAS_TREE;
const R = ZONE_STREAM_LOAD_RADIUS;
const layoutOf = (n: number, b: number) => growingTreeLayout(TREE, { bandCount: n, band: b }, R, CHRISTMAS_STAR_HEIGHT);

describe("growingTreeView (MFW-100)", () => {
  it("GL1 band count and current band from the world store", () => {
    expect(growingTreeView(TREE, null, null)).toEqual({ bandCount: 1, band: 1 });
    expect(growingTreeView(TREE, 12, 12)).toEqual({ bandCount: 12, band: 12 });
    expect(growingTreeView(TREE, 12, null)).toEqual({ bandCount: 12, band: 12 });
    expect(growingTreeView(TREE, 12, 5)).toEqual({ bandCount: 12, band: 5 });
    expect(growingTreeView(TREE, 3, 7)).toEqual({ bandCount: 7, band: 7 });
    expect(growingTreeView(TREE, 999, 999)).toEqual({ bandCount: 250, band: 250 });
  });
});

describe("growingTreeLayout (MFW-100)", () => {
  it("GL2 the mounted window is the streamed window", () => {
    const a = layoutOf(12, 12);
    expect(a.mountedBands).toEqual([12, 11, 10]);
    expect([a.crownMounted, a.baseMounted]).toEqual([false, true]);
    const b = layoutOf(3, 3);
    expect(b.mountedBands).toEqual([3, 2, 1]);
    expect([b.crownMounted, b.baseMounted]).toEqual([true, true]);
    const c = layoutOf(1, 1);
    expect(c.mountedBands).toEqual([1]);
    expect([c.crownMounted, c.baseMounted, c.skirtTierBaseYs.length]).toEqual([true, true, 0]);
    const d = layoutOf(12, 6);
    expect(d.mountedBands).toEqual([6, 5, 7, 4, 8]);
    expect([d.crownMounted, d.baseMounted]).toEqual([false, false]);
  });

  it("GL3 skirt base Ys are the model's tier bases; never more than the cap", () => {
    for (let n = 1; n <= TREE.maxBands; n++) {
      for (const b of new Set([1, Math.ceil(n / 2), n])) {
        const l = layoutOf(n, b);
        const tiers = l.mountedBands.filter((x) => x > ZONE_ID_MIN).flatMap((x) => tiersOfBand(TREE, x)).sort((p, q) => p - q);
        expect(l.skirtTierBaseYs.length).toBe(tiers.length);
        expect(l.skirtTierBaseYs.length).toBeLessThanOrEqual(CHRISTMAS_TREE_MOUNTED_SKIRT_TIER_CAP);
        if (n === 12 || n === 250 || n === 3) {
          tiers.forEach((t, i) => expect(l.skirtTierBaseYs[i]).toBe(treeTierGeometry(TREE, t, n).baseY));
        }
      }
    }
    expect(Object.isFrozen(layoutOf(12, 6).skirtTierBaseYs)).toBe(true);
    expect(Object.isFrozen(layoutOf(12, 6))).toBe(true);
  });

  it("GL4 growing by one band lifts crown and top by exactly the new band height", () => {
    for (const n of [1, 2, 7]) {
      const before = layoutOf(n, n);
      const after = layoutOf(n + 1, n + 1);
      const h = bandHeight(TREE, n + 1);
      expect(after.crownBaseY - before.crownBaseY).toBe(h);
      expect(after.treeTopY - before.treeTopY).toBe(h);
    }
  });

  it("GL5 focusY is the midpoint of the band's span", () => {
    expect(layoutOf(12, 12).focusY).toBe(2.3125);
    expect(layoutOf(1, 1).focusY).toBe((6.5 + CHRISTMAS_STAR_HEIGHT) / 2);
    const tiers = tiersOfBand(TREE, 6);
    const first = treeTierGeometry(TREE, tiers[0], 12);
    const last = treeTierGeometry(TREE, tiers[tiers.length - 1], 12);
    expect(layoutOf(12, 6).focusY).toBe((last.baseY + first.baseY + first.height) / 2);
  });

  it("GL6 crown tier offsets above the crown base", () => {
    expect(crownTierOffsets(TREE)).toEqual([5, 4, 2.75, 1.375, 0]);
  });

  it("GL7 the trunk-base anchor", () => {
    const front = trunkBasePropAnchor(TREE, CHRISTMAS_TREE_LOOK.trunkRadius, CHRISTMAS_GIFT_PILE_RESERVATION);
    expect(Object.is(front.x, 0)).toBe(true);
    expect(front).toEqual({ x: 0, y: 0, z: 0.75, footprintRadius: 0.5, height: 0.5 });
    const side = trunkBasePropAnchor(TREE, CHRISTMAS_TREE_LOOK.trunkRadius, { ...CHRISTMAS_GIFT_PILE_RESERVATION, angleDeg: 90 });
    expect(side.x).toBe(0.75);
    expect(Math.abs(side.z)).toBeLessThan(1e-12);
  });

  it("GL8 the bottom view corners land on the snow ground at the default framing", () => {
    const elev = (CHRISTMAS_CAMERA_ELEVATION_DEG * Math.PI) / 180;
    const up = [0, Math.cos(elev), -Math.sin(elev)] as const;
    const dir = [0, Math.sin(elev), Math.cos(elev)] as const;
    for (const size of [
      { width: 360, height: 640 },
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      const zoom = getFramedCameraZoom(size, CHRISTMAS_FRAME_VIEW_SIZE);
      const halfW = size.width / zoom / 2;
      const halfH = size.height / zoom / 2;
      for (const n of [1, 3, 12]) {
        const focusY = layoutOf(n, n).focusY;
        for (const sx of [-halfW, halfW]) {
          // View-plane point (right = +X at yaw 0), then along the view ray down to y = groundY.
          const p = [sx, focusY - halfH * up[1], -halfH * up[2]];
          const t = (p[1] - TREE.groundY) / dir[1];
          const hit = [p[0] - dir[0] * t, p[2] - dir[2] * t];
          expect(Math.hypot(hit[0], hit[1]), `${size.width}×${size.height} N${n}`).toBeLessThanOrEqual(CHRISTMAS_SNOW_GROUND.radius);
        }
      }
    }
  });

  it("GL10 (MFW-174) a camera far from the visitor's band: the tiers there are drawn, as many as in the window of that band", () => {
    for (const n of [4, 5, 12, 40]) {
      for (let at = 1; at <= n; at++) {
        for (const b of [1, Math.ceil(n / 2), n]) {
          const passing = growingTreeLayout(TREE, { bandCount: n, band: b }, R, CHRISTMAS_STAR_HEIGHT, null, at);
          const there = layoutOf(n, at);
          // Same tiers, same draw calls, same triangles: the budgets of the ordinary view hold (EB1).
          for (const k of ["drawnBands", "plainBands", "skirtTierBaseYs", "plainTierBaseYs", "crownMounted", "baseMounted"] as const) {
            expect(passing[k], `${n} ${b} ${at} ${k}`).toEqual(there[k]);
          }
          // The visitor's own band, its streamed window and its focus stay.
          expect([passing.band, passing.mountedBands, passing.focusY]).toEqual([b, layoutOf(n, b).mountedBands, layoutOf(n, b).focusY]);
        }
      }
    }
    // An open overview draws its own bands.
    const overview = { band: 20, radius: 6, open: true };
    const view = { bandCount: 40, band: 40 };
    expect(growingTreeLayout(TREE, view, R, 0, overview, 5)).toEqual(growingTreeLayout(TREE, view, R, 0, overview));
  });

  it("GL9 the whole one-band tree (star top to ground contact) fits the default framing", () => {
    const elev = (CHRISTMAS_CAMERA_ELEVATION_DEG * Math.PI) / 180;
    const up = [0, Math.cos(elev), -Math.sin(elev)] as const;
    const layout = layoutOf(1, 1);
    const star = CHRISTMAS_TREE_LOOK.star;
    // Silhouette samples: every crown tier rim (base and top), the star's top point and the trunk's ground contact rim.
    const points: [number, number, number][] = [];
    const ring = (y: number, r: number) => {
      for (let k = 0; k < 48; k++) {
        const a = (k * Math.PI) / 24;
        points.push([r * Math.sin(a), y, r * Math.cos(a)]);
      }
    };
    TREE.crownTiers.forEach((tier, t) => {
      const g = treeTierGeometry(TREE, t, 1);
      ring(g.baseY, tier.bottomRadius);
      ring(g.baseY + g.height, tier.topRadius);
    });
    for (const z of [-star.depth / 2, star.depth / 2]) points.push([0, layout.treeTopY + CHRISTMAS_STAR_HEIGHT, z]);
    ring(TREE.groundY, CHRISTMAS_TREE_LOOK.trunkRadius);
    for (const size of [
      { width: 360, height: 640 },
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      const zoom = getFramedCameraZoom(size, CHRISTMAS_FRAME_VIEW_SIZE);
      const halfW = size.width / zoom / 2;
      const halfH = size.height / zoom / 2;
      const centreY = layout.focusY * up[1];
      for (const [x, y, z] of points) {
        const sy = y * up[1] + z * up[2];
        expect(Math.abs(x), `${size.width}×${size.height} x`).toBeLessThanOrEqual(halfW);
        expect(Math.abs(sy - centreY), `${size.width}×${size.height} y ${y}`).toBeLessThanOrEqual(halfH);
      }
    }
  });
});
