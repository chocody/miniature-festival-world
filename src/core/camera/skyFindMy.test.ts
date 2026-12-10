// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY_FLIGHT, NEW_YEAR_SKY_PLAZA_FOCUS_Y } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { skyCoordToWorld, skySlots } from "@/core/world/constellationSky";
import { beginSkyPanFlight, cancelSkyPanFlight, createSkyPanFlight, cutSkyPanFlight, skyFindMyPose, stepSkyPanFlight } from "./skyFindMy";
import { skyRigMetrics } from "./skyRig";
import { bandFocusDepth, createTreeRigState } from "./treeRig";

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
  it("SFM1 zone 2, slot 32: the zone focus depth and the star's world x", () => {
    const pose = skyFindMyPose(M, NEW_YEAR_SKY, N, 2, SLOTS[32]);
    expect(pose.depth).toBe(bandFocusDepth(M, N, 2));
    expect(Math.abs(pose.panX - -2.966796875)).toBeLessThan(1e-12);
  });

  it("SFM2 every slot is the derived x within the zone width; the zone is clamped; a NaN u gives the centre", () => {
    const half = NEW_YEAR_SKY.zoneWidth / 2;
    expect(SLOTS).toHaveLength(64);
    for (const c of SLOTS) {
      const pose = skyFindMyPose(M, NEW_YEAR_SKY, N, 3, c);
      expect(pose.panX).toBe(skyCoordToWorld(NEW_YEAR_SKY, c, 3, N).x);
      expect(Math.abs(pose.panX - NEW_YEAR_SKY.centerX)).toBeLessThanOrEqual(half);
      expect(Math.abs(pose.panX)).toBeLessThanOrEqual(3.1);
    }
    expect(skyFindMyPose(M, NEW_YEAR_SKY, N, 7, SLOTS[0]).depth).toBe(bandFocusDepth(M, N, 6));
    expect(skyFindMyPose(M, NEW_YEAR_SKY, N, 0, SLOTS[0]).depth).toBe(bandFocusDepth(M, N, 1));
    expect(skyFindMyPose(M, NEW_YEAR_SKY, N, 2, { ...SLOTS[0], u: Number.NaN }).panX).toBe(0);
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
