// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY_FLIGHT, NEW_YEAR_SKY_PLAZA_FOCUS_Y } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE } from "@/config/events/newYear.sky.config";
import { skyCoordToWorld, skySlots } from "@/core/world/constellationSky";
import {
  beginSkyPanFlight,
  beginSkyZoom,
  cancelSkyPanFlight,
  createSkyPanFlight,
  createSkyZoom,
  cutSkyPanFlight,
  cutSkyZoom,
  isSkyZoomMoving,
  releaseSkyZoom,
  skyFindMyPose,
  skyZoomFactor,
  skyZoomWeight,
  stepSkyPanFlight,
  stepSkyZoom,
} from "./skyFindMy";
import { skyRigBounds, skyRigMetrics } from "./skyRig";
import { bandFocusDepth, createTreeRigState, treeTopY } from "./treeRig";

/* MFW-144 (17.19): the Find My pose and the pan flight. */

const M = skyRigMetrics(NEW_YEAR_SKY, NEW_YEAR_SKY_PLAZA_FOCUS_Y);
const N = 6;
const SLOTS = skySlots(NEW_YEAR_SKY);
const CFG = NEW_YEAR_SKY_FLIGHT;
const rigAt = (panX: number) => {
  const rig = createTreeRigState(bandFocusDepth(M, N, N));
  rig.panX = panX;
  return rig;
};

describe("skyFindMyPose (MFW-144)", () => {
  it("SFM1 zone 2, slot 32: the star itself is the focus (MFW-178)", () => {
    const pose = skyFindMyPose(M, NEW_YEAR_SKY, N, 2, SLOTS[32]);
    const at = skyCoordToWorld(NEW_YEAR_SKY, SLOTS[32], 2, N);
    expect(pose.panX).toBe(at.x);
    expect(Math.abs(treeTopY(M, N) - pose.depth - at.y)).toBeLessThan(1e-12);
    expect(pose.panX).toBeCloseTo((SLOTS[32].u - 0.5) * 13, 12);
    expect(pose.depth).toBeCloseTo(5.625 + (1 - SLOTS[32].v) * 5.625, 12);
  });

  it("SFM2 every slot is the derived x within the zone width; the zone is clamped; a NaN u gives the zone focus", () => {
    const half = NEW_YEAR_SKY.zoneWidth / 2;
    expect(SLOTS).toHaveLength(56);
    for (const c of SLOTS) {
      const pose = skyFindMyPose(M, NEW_YEAR_SKY, N, 3, c);
      expect(pose.panX).toBe(skyCoordToWorld(NEW_YEAR_SKY, c, 3, N).x);
      expect(Math.abs(pose.panX - NEW_YEAR_SKY.centerX)).toBeLessThanOrEqual(half);
      expect(Math.abs(pose.panX)).toBeLessThanOrEqual(6.5 - 0.45);
    }
    expect(skyFindMyPose(M, NEW_YEAR_SKY, N, 7, SLOTS[0]).depth).toBe(skyFindMyPose(M, NEW_YEAR_SKY, N, 6, SLOTS[0]).depth);
    expect(skyFindMyPose(M, NEW_YEAR_SKY, N, 0, SLOTS[0]).depth).toBe(skyFindMyPose(M, NEW_YEAR_SKY, N, 1, SLOTS[0]).depth);
    for (const bad of [{ ...SLOTS[0], u: Number.NaN }, { ...SLOTS[0], v: Number.NaN }]) {
      expect(skyFindMyPose(M, NEW_YEAR_SKY, N, 2, bad)).toEqual({ depth: bandFocusDepth(M, N, 2), panX: 0 });
    }
  });
});

describe("sky pan flight (MFW-144)", () => {
  it("SFM3 the first step holds; then it springs and rests exactly on the target, inactive", () => {
    const rig = rigAt(0);
    const pan = createSkyPanFlight();
    beginSkyPanFlight(rig, pan, -2);
    expect(pan.active).toBe(true);
    expect(stepSkyPanFlight(rig, pan, 16, false, CFG)).toBe(true);
    expect(rig.panX).toBe(0);
    let frames = 0;
    while (stepSkyPanFlight(rig, pan, 16, false, CFG) && frames++ < 10_000) {
      expect(Number.isFinite(rig.panX)).toBe(true);
    }
    expect(frames).toBeLessThan(10_000);
    expect(rig.panX).toBe(-2);
    expect(pan.active).toBe(false);
  });

  it("SFM4 reduced motion: the step lands on the target and the flight is inactive", () => {
    const rig = rigAt(1);
    const pan = createSkyPanFlight();
    beginSkyPanFlight(rig, pan, -2);
    expect(stepSkyPanFlight(rig, pan, 16, true, CFG)).toBe(false);
    expect(rig.panX).toBe(-2);
    expect(pan.active).toBe(false);
  });

  it("SFM5 a begin to the current panX stays inactive", () => {
    const rig = rigAt(1.5);
    const pan = createSkyPanFlight();
    beginSkyPanFlight(rig, pan, 1.5);
    expect(pan.active).toBe(false);
    expect(stepSkyPanFlight(rig, pan, 16, false, CFG)).toBe(false);
    expect(rig.panX).toBe(1.5);
  });

  it("SFM6 a cancel keeps the current panX; later steps do not move it", () => {
    const rig = rigAt(0);
    const pan = createSkyPanFlight();
    beginSkyPanFlight(rig, pan, -2);
    stepSkyPanFlight(rig, pan, 16, false, CFG);
    stepSkyPanFlight(rig, pan, 16, false, CFG);
    const at = rig.panX;
    expect(at).not.toBe(0);
    cancelSkyPanFlight(pan);
    expect(pan.active).toBe(false);
    expect(stepSkyPanFlight(rig, pan, 16, false, CFG)).toBe(false);
    expect(rig.panX).toBe(at);
  });

  it("SFM7 a retarget mid-flight keeps a non-zero velocity", () => {
    const rig = rigAt(0);
    const pan = createSkyPanFlight();
    beginSkyPanFlight(rig, pan, -2);
    for (let i = 0; i < 20; i++) stepSkyPanFlight(rig, pan, 16, false, CFG);
    expect(pan.spring.velocity).not.toBe(0);
    beginSkyPanFlight(rig, pan, 2);
    expect(pan.active).toBe(true);
    expect(pan.targetPanX).toBe(2);
    expect(pan.spring.velocity).not.toBe(0);
    expect(pan.spring.offset).toBe(rig.panX - 2);
  });

  it("SFM8 a cut gives the exact panX and an inactive flight", () => {
    const rig = rigAt(0);
    const pan = createSkyPanFlight();
    beginSkyPanFlight(rig, pan, -2);
    cutSkyPanFlight(rig, pan, -1.25);
    expect(rig.panX).toBe(-1.25);
    expect(pan.active).toBe(false);
    expect(pan.spring.offset).toBe(0);
  });

  it("SFM9 a NaN target is a no-op", () => {
    const rig = rigAt(0.5);
    const pan = createSkyPanFlight();
    beginSkyPanFlight(rig, pan, Number.NaN);
    expect(pan.active).toBe(false);
    expect(rig.panX).toBe(0.5);
    cutSkyPanFlight(rig, pan, Number.NaN);
    expect(rig.panX).toBe(0.5);
  });
});

describe("Find My zoom (MFW-178)", () => {
  const BOUNDS = skyRigBounds(M, N, NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE.width);
  const run = (z: ReturnType<typeof createSkyZoom>, rig: ReturnType<typeof rigAt>, each?: (f: number) => void) => {
    let frames = 0;
    while (stepSkyZoom(z, rig, false, BOUNDS, 16, false, CFG)) {
      each?.(skyZoomFactor(z));
      if (frames++ > 1000) throw new Error("the zoom did not come to rest");
    }
    return frames;
  };

  it("SFZ1 the normal view is factor 1, weight 0, at rest; a bad factor does nothing", () => {
    const z = createSkyZoom();
    for (const bad of [1, 0, -2, Number.NaN, Number.POSITIVE_INFINITY]) beginSkyZoom(z, bad, false);
    expect(z.held).toBe(false);
    expect(skyZoomFactor(z)).toBe(1);
    expect(skyZoomWeight(z)).toBe(0);
    expect(isSkyZoomMoving(z)).toBe(false);
    expect(stepSkyZoom(z, rigAt(0), false, BOUNDS, 16, false, CFG)).toBe(false);
  });

  it("SFZ2 zooms in without a jump, always growing, and rests exactly on the factor, held", () => {
    const z = createSkyZoom();
    const rig = rigAt(0);
    beginSkyZoom(z, 5, false);
    expect(skyZoomFactor(z)).toBeCloseTo(1, 12);
    let last = 1;
    const frames = run(z, rig, (f) => {
      expect(f).toBeGreaterThanOrEqual(last - 1e-9);
      expect(f / last).toBeLessThan(1.15);
      last = f;
    });
    expect(frames).toBeGreaterThan(20);
    expect(skyZoomFactor(z)).toBeCloseTo(5, 12);
    expect(skyZoomWeight(z)).toBe(1);
    expect(z.held).toBe(true);
  });

  it("SFZ3 a release mid-way or at rest goes back to exactly 1 without a jump; a second release does nothing", () => {
    for (const steps of [15, 1000]) {
      const z = createSkyZoom();
      const rig = rigAt(0);
      beginSkyZoom(z, 5, false);
      for (let i = 0; i < steps; i++) stepSkyZoom(z, rig, false, BOUNDS, 16, false, CFG);
      const before = skyZoomFactor(z);
      expect(before).toBeGreaterThan(1.2);
      expect(releaseSkyZoom(z, rig)).toBe(true);
      expect(releaseSkyZoom(z, rig)).toBe(false);
      expect(skyZoomFactor(z)).toBeCloseTo(before, 12);
      let last = before;
      run(z, rig, (f) => {
        expect(Math.max(f / last, last / f)).toBeLessThan(1.15);
        last = f;
      });
      expect(skyZoomFactor(z)).toBe(1);
      expect(skyZoomWeight(z)).toBe(0);
      expect(z.held).toBe(false);
    }
  });

  it("SFZ4 a star outside the normal bounds: zoomed in the rig stays on it, on the way back it eases into them", () => {
    const z = createSkyZoom();
    const rig = createTreeRigState(BOUNDS.minDepth - 2);
    rig.panX = 6;
    beginSkyZoom(z, 5, false);
    run(z, rig);
    expect([rig.depth, rig.panX]).toEqual([BOUNDS.minDepth - 2, 6]);
    releaseSkyZoom(z, rig);
    let [pan, depth] = [rig.panX, rig.depth];
    run(z, rig, () => {
      expect(Math.abs(rig.panX - pan)).toBeLessThan(0.25);
      expect(Math.abs(rig.depth - depth)).toBeLessThan(0.25);
      [pan, depth] = [rig.panX, rig.depth];
    });
    expect(rig.panX).toBe(BOUNDS.maxPanX);
    expect(rig.depth).toBe(BOUNDS.minDepth);
  });

  it("SFZ5 on the way back a running flight or pan keeps its own axis", () => {
    const z = createSkyZoom();
    const rig = createTreeRigState(BOUNDS.minDepth - 2);
    rig.panX = 6;
    beginSkyZoom(z, 5, true);
    releaseSkyZoom(z, rig);
    rig.phase = "FLIGHT";
    while (stepSkyZoom(z, rig, true, BOUNDS, 16, false, CFG));
    expect([rig.depth, rig.panX]).toEqual([BOUNDS.minDepth - 2, 6]);
  });

  it("SFZ6 reduced motion: both ways are one instant cut", () => {
    const z = createSkyZoom();
    const rig = rigAt(6);
    beginSkyZoom(z, 5, true);
    expect(skyZoomFactor(z)).toBeCloseTo(5, 12);
    expect(isSkyZoomMoving(z)).toBe(false);
    releaseSkyZoom(z, rig);
    expect(stepSkyZoom(z, rig, false, BOUNDS, 16, true, CFG)).toBe(false);
    expect(skyZoomFactor(z)).toBe(1);
    expect(rig.panX).toBe(BOUNDS.maxPanX);
  });

  it("SFZ7 a cut is the normal view at once, the rig inside its bounds; in the normal view it touches nothing", () => {
    const z = createSkyZoom();
    const rig = createTreeRigState(BOUNDS.minDepth - 2);
    rig.panX = -6;
    beginSkyZoom(z, 5, false);
    stepSkyZoom(z, rig, false, BOUNDS, 16, false, CFG);
    stepSkyZoom(z, rig, false, BOUNDS, 16, false, CFG);
    cutSkyZoom(z, rig, BOUNDS);
    expect([z.held, skyZoomFactor(z), isSkyZoomMoving(z)]).toEqual([false, 1, false]);
    expect([rig.depth, rig.panX, rig.phase]).toEqual([BOUNDS.minDepth, BOUNDS.minPanX, "MANUAL"]);
    rig.panX = 9;
    cutSkyZoom(z, rig, BOUNDS);
    expect(rig.panX).toBe(9);
  });
});
