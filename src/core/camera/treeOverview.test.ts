// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_OVERVIEW, CHRISTMAS_OVERVIEW_BAND_RADIUS, CHRISTMAS_OVERVIEW_PULL } from "@/config/events/christmas.overview.config";
import { CHRISTMAS_STAR_HEIGHT, CHRISTMAS_TREE_RIG, CHRISTMAS_TREE_RISE } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { createTreeRayTargets } from "@/core/world/treeHang";
import { tierDepthFromTop, tiersOfBand, treeHullRadiusAtDepth } from "@/core/world/growingTree";
import { overviewBands } from "@/core/world/growingTreeLayout";
import {
  aimTreeView,
  createOverviewPull,
  createTreeView,
  freeSceneBox,
  overviewShare,
  pullsOverviewClosed,
  pullsOverviewOpen,
  resetOverviewPull,
  stepTreeView,
  treeOverviewFrame,
  treeOverviewSpot,
  type ScreenBox,
} from "./treeOverview";
import { bandAtDepth, treeBandWithHysteresis, treeTopY, type TreeBandMetrics } from "./treeRig";
import { CHRISTMAS_TREE_BAND_METRICS } from "@/components/canvas3d/christmas/christmasCamera";

const M: TreeBandMetrics = CHRISTMAS_TREE_BAND_METRICS;
const ELEVATION = CHRISTMAS_TREE_RIG.elevationDeg;
const COS = Math.cos((ELEVATION * Math.PI) / 180);
const SIN = Math.sin((ELEVATION * Math.PI) / 180);
const box = (left: number, top: number, right: number, bottom: number): ScreenBox => ({ left, top, right, bottom });
const PHONE = { scene: box(0, 0, 390, 844), panel: box(0, 710, 390, 844), framed: 84.8 };
const SMALL = { scene: box(0, 0, 360, 640), panel: box(0, 506, 360, 640), framed: 78 };
const DESKTOP = { scene: box(0, 0, 1440, 900), panel: box(1040, 12, 1428, 146), framed: 118 };
const SCREENS = { PHONE, SMALL, DESKTOP };

/** Client Y of a point at height y, `forward` world units in front of the trunk. */
function clientY(screen: typeof PHONE, n: number, depth: number, y: number, forward: number) {
  const f = treeOverviewFrame(M, n, screen.scene, freeSceneBox(screen.scene, screen.panel), screen.framed, ELEVATION, CHRISTMAS_OVERVIEW);
  const h = screen.scene.bottom - screen.scene.top;
  const focus = treeTopY(M, n) - depth;
  return h / 2 - ((y - focus) * COS - forward * SIN) * f.zoom - f.shiftY * h;
}
const frameOf = (screen: typeof PHONE, n: number) =>
  treeOverviewFrame(M, n, screen.scene, freeSceneBox(screen.scene, screen.panel), screen.framed, ELEVATION, CHRISTMAS_OVERVIEW);

describe("the free part of the screen (MFW-173)", () => {
  it("OF1 above a bottom sheet, beside a side panel, all of it without a panel", () => {
    expect(freeSceneBox(PHONE.scene, PHONE.panel)).toEqual(box(0, 0, 390, 710));
    expect(freeSceneBox(DESKTOP.scene, DESKTOP.panel)).toEqual(box(0, 0, 1040, 900));
    expect(freeSceneBox(PHONE.scene, null)).toBe(PHONE.scene);
    expect(freeSceneBox(PHONE.scene, box(0, 0, 0, 0))).toBe(PHONE.scene);
  });

  it("OF2 a DOMRect keeps its sides in getters", () => {
    class Rect {
      get left() { return 0; }
      get top() { return 0; }
      get right() { return 390; }
      get bottom() { return 844; }
    }
    expect(freeSceneBox(new Rect(), PHONE.panel)).toEqual(box(0, 0, 390, 710));
  });
});

describe("the overview's frame (MFW-173)", () => {
  it.each(Object.keys(SCREENS) as (keyof typeof SCREENS)[])("OF3 %s: a tree of 1..9 bands fits with its village, inside the margins", (name) => {
    const screen = SCREENS[name];
    const free = freeSceneBox(screen.scene, screen.panel);
    const margin = CHRISTMAS_OVERVIEW.marginPx - 0.01;
    for (let n = 1; n <= 9; n++) {
      const f = frameOf(screen, n);
      expect(f.maxDepth - f.minDepth).toBeCloseTo(0, 9); // nothing to travel to
      const star = clientY(screen, n, f.minDepth, treeTopY(M, n) + CHRISTMAS_STAR_HEIGHT, 0);
      const front = clientY(screen, n, f.minDepth, 0, CHRISTMAS_OVERVIEW.villageRadius);
      expect(star).toBeGreaterThanOrEqual(free.top + margin);
      expect(front).toBeLessThanOrEqual(free.bottom - margin);
      const trunkX = (0.5 - f.shiftX) * (screen.scene.right - screen.scene.left);
      expect(trunkX - CHRISTMAS_OVERVIEW.villageRadius * f.zoom).toBeGreaterThanOrEqual(free.left + margin);
      expect(trunkX + CHRISTMAS_OVERVIEW.villageRadius * f.zoom).toBeLessThanOrEqual(free.right - margin);
      expect(f.zoom).toBeLessThanOrEqual(screen.framed * CHRISTMAS_OVERVIEW.maxZoomShare);
    }
  });

  it("OF4 a taller tree stops pulling back; travelling reaches its star and its foot", () => {
    const at10 = frameOf(DESKTOP, 10);
    for (const n of [12, 50, 250]) {
      const f = frameOf(DESKTOP, n);
      expect(f.zoom).toBeCloseTo(at10.zoom, 9);
      expect(f.maxDepth).toBeGreaterThan(f.minDepth);
      expect(clientY(DESKTOP, n, f.minDepth, treeTopY(M, n) + CHRISTMAS_STAR_HEIGHT, 0)).toBeCloseTo(CHRISTMAS_OVERVIEW.marginPx, 6);
      expect(clientY(DESKTOP, n, f.maxDepth, 0, CHRISTMAS_OVERVIEW.villageRadius)).toBeCloseTo(900 - CHRISTMAS_OVERVIEW.marginPx, 6);
    }
  });

  it("OF6 the bands drawn around the middle cover the screen above and below the focus, wherever the camera travels", () => {
    for (const screen of [PHONE, DESKTOP]) {
      for (const n of [10, 12, 14, 40]) {
        const f = frameOf(screen, n);
        for (let k = 0; k <= 40; k++) {
          const depth = f.minDepth + ((f.maxDepth - f.minDepth) * k) / 40;
          for (const near of [-1, 0, 1]) {
            const band = Math.min(Math.max(bandAtDepth(M, n, depth) + near, 1), n);
            if (treeBandWithHysteresis(M, n, depth, band, CHRISTMAS_TREE_RIG.bandSwitchHysteresis) !== band) continue;
            const shown = overviewBands(band, n, CHRISTMAS_OVERVIEW_BAND_RADIUS);
            const [first, last] = [Math.min(...shown), Math.max(...shown)];
            const free = freeSceneBox(screen.scene, screen.panel);
            if (first > 1) expect(clientY(screen, n, depth, treeTopY(M, n) - tierDepthFromTop(CHRISTMAS_TREE, tiersOfBand(CHRISTMAS_TREE, first)[0]), 0)).toBeLessThanOrEqual(free.top);
            if (last < n) expect(clientY(screen, n, depth, treeTopY(M, n) - tierDepthFromTop(CHRISTMAS_TREE, tiersOfBand(CHRISTMAS_TREE, last + 1)[0]), 0)).toBeGreaterThanOrEqual(free.bottom);
          }
        }
      }
    }
  });

  it("OF5 an unknown screen size gives a finite frame", () => {
    const none = box(0, 0, 0, 0);
    const f = treeOverviewFrame(M, 3, none, none, 80, ELEVATION, CHRISTMAS_OVERVIEW);
    expect(f.zoom).toBe(80 * CHRISTMAS_OVERVIEW.maxZoomShare);
    expect([f.shiftX, f.shiftY]).toEqual([0, 0]);
    expect(Number.isFinite(f.minDepth) && f.minDepth === f.maxDepth).toBe(true);
  });
});

describe("the gesture that opens and closes it (MFW-173)", () => {
  it("OG1 only pulling on past the closest-out zoom opens it, once per gesture", () => {
    const p = createOverviewPull();
    for (let i = 0; i < 50; i++) expect(pullsOverviewOpen(p, 1.1, CHRISTMAS_OVERVIEW_PULL)).toBe(false); // the ordinary zoom range
    expect(pullsOverviewOpen(p, 0.9, CHRISTMAS_OVERVIEW_PULL)).toBe(false);
    expect(pullsOverviewOpen(p, 0.9, CHRISTMAS_OVERVIEW_PULL)).toBe(false);
    expect(pullsOverviewOpen(p, 0.85, CHRISTMAS_OVERVIEW_PULL)).toBe(true);
    expect(pullsOverviewOpen(p, 0.1, CHRISTMAS_OVERVIEW_PULL)).toBe(false);
    expect(pullsOverviewClosed(p, 9, CHRISTMAS_OVERVIEW_PULL)).toBe(false); // the same fingers
    resetOverviewPull(p);
    expect(pullsOverviewClosed(p, 1.2, CHRISTMAS_OVERVIEW_PULL)).toBe(false);
    expect(pullsOverviewClosed(p, 0.8, CHRISTMAS_OVERVIEW_PULL)).toBe(false);
    expect(pullsOverviewClosed(p, 1.3, CHRISTMAS_OVERVIEW_PULL)).toBe(true);
    expect(pullsOverviewClosed(createOverviewPull(), Number.NaN, CHRISTMAS_OVERVIEW_PULL)).toBe(false);
  });
});

describe("the animated view (MFW-173)", () => {
  it("OA1 the first frame waits, then zoom and shift reach the target and rest", () => {
    const v = createTreeView(80);
    aimTreeView(v, 20, 0.1, -0.2, true);
    expect(stepTreeView(v, 5000, CHRISTMAS_TREE_RISE)).toBe(true);
    expect(v.zoom).toBe(80);
    let last = 80;
    let frames = 0;
    while (stepTreeView(v, 16, CHRISTMAS_TREE_RISE)) {
      if (frames < 15) expect(v.zoom).toBeLessThan(last);
      last = v.zoom;
      expect(++frames).toBeLessThan(200);
    }
    expect(v).toMatchObject({ zoom: 20, shiftX: 0.1, shiftY: -0.2, moving: false });
  });

  it("OA2 a cut lands at once; a new target on the way starts from what is on screen", () => {
    const v = createTreeView(80);
    aimTreeView(v, 20, 0.1, 0, false);
    expect(v).toMatchObject({ zoom: 20, shiftX: 0.1, moving: false });
    aimTreeView(v, 80, 0, 0, true);
    stepTreeView(v, 16, CHRISTMAS_TREE_RISE);
    stepTreeView(v, 100, CHRISTMAS_TREE_RISE);
    const { zoom } = v;
    expect(zoom).toBeGreaterThan(20);
    expect(zoom).toBeLessThan(80);
    aimTreeView(v, 20, 0.1, 0, true);
    expect(v.zoom).toBe(zoom);
    aimTreeView(v, Number.NaN, 0, 0, true);
    expect(v.targetZoom).toBe(20);
  });

  it("OA3 the share of the way out", () => {
    expect([overviewShare(80, 80, 20), overviewShare(40, 80, 20), overviewShare(20, 80, 20)].map((s) => Number(s.toFixed(9)))).toEqual([0, 0.5, 1]);
    expect([overviewShare(100, 80, 20), overviewShare(10, 80, 20), overviewShare(80, 80, 80)]).toEqual([0, 1, 0]);
  });
});

describe("the spot under a tap (MFW-173)", () => {
  const N = 5;
  const targets = createTreeRayTargets(CHRISTMAS_TREE, N, [5, 4, 3, 2, 1]);
  /** A ray of a camera at yaw 0 through the point at height y, `x` right of the trunk's axis. */
  const rayAt = (x: number, y: number) => ({ ox: x, oy: y + 30 * SIN, oz: 30 * COS, dx: 0, dy: -SIN, dz: -COS });
  const spot = (x: number, y: number, slop = 0.5) => treeOverviewSpot(CHRISTMAS_TREE, M, targets, rayAt(x, y), slop);

  it("OT1 a tap on the tree gives its height and side", () => {
    const top = treeTopY(M, N);
    const middle = spot(0, top - 14)!;
    const r = treeHullRadiusAtDepth(CHRISTMAS_TREE, middle.depth);
    expect(middle.angleDeg % 360).toBeCloseTo(0, 6);
    expect(Math.abs(middle.depth - 14)).toBeLessThan(r); // the surface in front of the axis, a little higher up the ray
    const right = spot(1, top - 14)!;
    expect(right.angleDeg).toBeGreaterThan(20);
    expect(right.angleDeg).toBeLessThan(90);
  });

  it("OT2 a near miss counts as the side that faces the camera; a tap further away hits nothing", () => {
    const top = treeTopY(M, N);
    const near = spot(2.2, top - 14)!;
    expect(near.angleDeg % 360).toBeCloseTo(0, 6);
    expect(near.depth).toBeCloseTo(14, 6);
    expect(spot(4, top - 14)).toBeNull();
    expect(spot(0, top + 3)).toBeNull();
    expect(spot(0, top + 0.5)).not.toBeNull(); // the star
  });
});
