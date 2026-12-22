import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY_PLAZA_FOCUS_Y, NEW_YEAR_SKY_RISE } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY, SKY_ROW_PITCH } from "@/config/events/newYear.sky.config";
import { skyCoordToWorld, skySlots } from "@/core/world/constellationSky";
import { applySkyGrowth } from "./skyGrowth";
import { skyRigMetrics } from "./skyRig";
import { createTreeRiseState, startTreeRise, stepTreeRise, treeGrowthRise, treeRiseCameraTopY, type TreeRiseState } from "./treeGrowth";
import { bandFocusDepth, beginTreeRigFlight, createTreeRigState, type TreeRigState } from "./treeRig";

/* MFW-143 (17.18): the sky rise = the 16.23 rule on the sky metrics. */

const M = skyRigMetrics(NEW_YEAR_SKY, NEW_YEAR_SKY_PLAZA_FOCUS_Y);
const P = SKY_ROW_PITCH;
const EPS = 1e-9;
const NO_GROWTH = { followsNewest: false, flyTo: null };

const focusY = (rig: TreeRigState, rise: TreeRiseState, n: number) => treeRiseCameraTopY(M, n, rise) - rig.depth;
function rest(rise: TreeRiseState, reducedMotion = false): number {
  let min = rise.offset;
  for (let i = 0; i < 1000; i++) {
    const moving = stepTreeRise(rise, 16, reducedMotion, NEW_YEAR_SKY_RISE);
    min = Math.min(min, rise.offset);
    if (!moving) return min;
  }
  throw new Error("the rise did not come to rest");
}

describe("skyGrowth (MFW-143)", () => {
  it("SG1 the rise is one row pitch per added zone", () => {
    for (const n of [1, 2, 6, 299]) expect(treeGrowthRise(M, n, n + 1)).toBe(P);
    expect(treeGrowthRise(M, 3, 5)).toBe(2 * P);
    expect(treeGrowthRise(M, 4, 4)).toBe(0);
    expect(treeGrowthRise(M, 4, 3)).toBe(0);
    expect(treeGrowthRise(M, Number.NaN, 4)).toBe(0);
  });

  it("SG2 no jump: the zones start where they were, and coords are never touched", () => {
    const slots = skySlots(NEW_YEAR_SKY);
    const copy = structuredClone(slots);
    for (const c of slots) {
      for (const n of [1, 2, 3]) {
        const after = skyCoordToWorld(NEW_YEAR_SKY, c, n, 4);
        const before = skyCoordToWorld(NEW_YEAR_SKY, c, n, 3);
        expect(Math.abs(after.y - P - before.y)).toBeLessThanOrEqual(1e-12);
        expect(after.x).toBe(before.x);
      }
    }
    expect(slots).toEqual(copy);
  });

  it("SG3 a newest-zone viewer is held in world space and ends on the new newest zone", () => {
    const rig = createTreeRigState(bandFocusDepth(M, 3, 3));
    rig.panX = 1.25;
    const rise = createTreeRiseState();
    const before = focusY(rig, rise, 3);
    const out = applySkyGrowth(rig, rise, M, 3, 4, false);
    expect(out).toEqual({ followsNewest: true, flyTo: null });
    expect(Math.abs(rig.depth - bandFocusDepth(M, 4, 4))).toBeLessThanOrEqual(EPS);
    expect(rig.phase).toBe("MANUAL");
    expect(rig.panX).toBe(1.25);
    expect(rise).toEqual({ offset: -P, velocity: 0, cameraRides: false, awaitingFirstFrame: true });
    expect(Math.abs(focusY(rig, rise, 4) - before)).toBeLessThanOrEqual(EPS);
    rest(rise);
    expect(Math.abs(focusY(rig, rise, 4) - before)).toBeLessThanOrEqual(EPS);
  });

  it("SG3b (MFW-178) keepPlace: a newest-zone viewer zoomed in on a star keeps the place below the top and rides the rise", () => {
    const rig = createTreeRigState(bandFocusDepth(M, 3, 3));
    const depth = rig.depth;
    const rise = createTreeRiseState();
    const before = focusY(rig, rise, 3);
    expect(applySkyGrowth(rig, rise, M, 3, 4, false, true)).toEqual(NO_GROWTH);
    expect(rig.depth).toBe(depth);
    expect(rise.cameraRides).toBe(true);
    expect(Math.abs(focusY(rig, rise, 4) - before)).toBeLessThanOrEqual(EPS);
    rest(rise);
    expect(Math.abs(focusY(rig, rise, 4) - (before + P))).toBeLessThanOrEqual(EPS);
  });

  it("SG4 anyone else keeps their place below the top: the camera rides the rise", () => {
    const rig = createTreeRigState(bandFocusDepth(M, 3, 2));
    const depth = rig.depth;
    const rise = createTreeRiseState();
    const before = focusY(rig, rise, 3);
    const out = applySkyGrowth(rig, rise, M, 3, 4, false);
    expect(out).toEqual(NO_GROWTH);
    expect(rig.depth).toBe(depth);
    expect(rise.offset).toBe(-P);
    expect(rise.cameraRides).toBe(true);
    expect(Math.abs(focusY(rig, rise, 4) - before)).toBeLessThanOrEqual(EPS);
    rest(rise);
    expect(Math.abs(focusY(rig, rise, 4) - (before + P))).toBeLessThanOrEqual(EPS);
  });

  it("SG5 reduced motion: the rise is instant for both viewers", () => {
    const newest = createTreeRigState(bandFocusDepth(M, 3, 3));
    const riseA = createTreeRiseState();
    const beforeA = focusY(newest, riseA, 3);
    applySkyGrowth(newest, riseA, M, 3, 4, true);
    expect(riseA.offset).toBe(0);
    expect(riseA.velocity).toBe(0);
    expect(Math.abs(focusY(newest, riseA, 4) - beforeA)).toBeLessThanOrEqual(EPS);

    const other = createTreeRigState(bandFocusDepth(M, 3, 2));
    const riseB = createTreeRiseState();
    const beforeB = focusY(other, riseB, 3);
    applySkyGrowth(other, riseB, M, 3, 4, true);
    expect(riseB.offset).toBe(0);
    expect(riseB.velocity).toBe(0);
    expect(Math.abs(focusY(other, riseB, 4) - (beforeB + P))).toBeLessThanOrEqual(EPS);
  });

  it("SG6 during a flight to the newest zone, the flight is redirected to the new newest zone", () => {
    const rig = createTreeRigState(bandFocusDepth(M, 3, 1));
    beginTreeRigFlight(rig, { yawRad: rig.yawRad, depth: bandFocusDepth(M, 3, 3) });
    const rise = createTreeRiseState();
    const out = applySkyGrowth(rig, rise, M, 3, 4, false);
    expect(out.followsNewest).toBe(true);
    expect(Math.abs(out.flyTo!.depth - bandFocusDepth(M, 4, 4))).toBeLessThanOrEqual(EPS);
    expect(rig.phase).toBe("MANUAL");
    expect(rig.stopFlightRequested).toBe(true);
    expect(rise.cameraRides).toBe(false);
  });

  it("SG7 a shrink cuts the rise; a repeat or a non-finite count changes nothing", () => {
    const rig = createTreeRigState(bandFocusDepth(M, 3, 2));
    const rise = createTreeRiseState();
    applySkyGrowth(rig, rise, M, 3, 4, false);
    expect(rise.offset).toBe(-P);
    const depth = rig.depth;
    expect(applySkyGrowth(rig, rise, M, 4, 3, false)).toEqual(NO_GROWTH);
    expect(rise.offset).toBe(0);
    expect(rise.velocity).toBe(0);
    expect(rig.depth).toBe(depth);

    startTreeRise(rise, P, true, false);
    const riseCopy = { ...rise };
    const rigCopy = { ...rig };
    expect(applySkyGrowth(rig, rise, M, 4, 4, false)).toEqual(NO_GROWTH);
    expect(applySkyGrowth(rig, rise, M, Number.NaN, 4, false)).toEqual(NO_GROWTH);
    expect(rise).toEqual(riseCopy);
    expect(rig).toEqual(rigCopy);
  });

  it("SG8 the spring starts where the zones were and rests at 0", () => {
    const rise = createTreeRiseState();
    startTreeRise(rise, P, true, false);
    expect(stepTreeRise(rise, 16, false, NEW_YEAR_SKY_RISE)).toBe(true);
    expect(rise.offset).toBe(-P);
    const min = rest(rise);
    expect(rise.offset).toBe(0);
    expect(rise.velocity).toBe(0);
    expect(min).toBeGreaterThanOrEqual(-P - EPS);
  });
});
