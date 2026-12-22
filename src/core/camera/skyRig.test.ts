// @vitest-environment node
import { OrthographicCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CAMERA_PAN_MAX_OVERSHOOT, CAMERA_PAN_RELEASE_IDLE_MS, DEFAULT_VIEW_YAW_RAD } from "@/config/camera.config";
import { NEW_YEAR_SKY_FLIGHT, NEW_YEAR_SKY_RIG } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY_PLAZA_FOCUS_Y } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE, SKY_PLANE_Z, SKY_ROW_PITCH, SKY_ZONE_HEIGHT, SKY_ZONE_WIDTH } from "@/config/events/newYear.sky.config";
import { skyZoneRect } from "@/core/world/constellationSky";
import { beginSkyFlight, skyRigBounds, skyRigMetrics, skyRigView, stepSkyFlight } from "./skyRig";
import { createTreeRiseState } from "./treeGrowth";
import {
  applyTreeDrag,
  applyTreeRigPose,
  bandAtDepth,
  bandFocusDepth,
  bandTopDepth,
  createTreeRigState,
  endTreeDrag,
  stepTreeRig,
  treeBandWithHysteresis,
  treeTopY,
} from "./treeRig";

const sky = NEW_YEAR_SKY;
const M = skyRigMetrics(sky, NEW_YEAR_SKY_PLAZA_FOCUS_Y);
const P = SKY_ROW_PITCH;
const h = NEW_YEAR_SKY_RIG.bandSwitchHysteresis;
const PHI = (NEW_YEAR_SKY_RIG.elevationDeg * Math.PI) / 180;
const ZOOM = 80;
const N6 = 6;
const bounds6 = skyRigBounds(M, N6, sky, NEW_YEAR_SKY_FRAME_VIEW_SIZE.width);

describe("skyRig (MFW-137)", () => {
  it("SKR1 treeTopY is the top of zone 1; the metrics are frozen; bad input throws", () => {
    for (const n of [1, 2, 6, 300]) {
      expect(treeTopY(M, n)).toBeCloseTo(skyZoneRect(sky, 1, n).origin.y + SKY_ZONE_HEIGHT, 9);
      for (const b of [1, 2, n].filter((x) => x <= n)) {
        expect(treeTopY(M, n) - bandTopDepth(M, b)).toBeCloseTo(skyZoneRect(sky, b, n).origin.y + SKY_ZONE_HEIGHT, 9);
      }
    }
    expect(Object.isFrozen(M)).toBe(true);
    expect(() => skyRigMetrics({ ...sky, rowPitch: SKY_ZONE_HEIGHT + 1 }, 1)).toThrow(RangeError);
    expect(() => skyRigMetrics(sky, Number.NaN)).toThrow(RangeError);
  });

  it("SKR2 bounds: zone 1 focus to the plaza focus; the pan ends with the view on the side of the zone; frozen", () => {
    const b = skyRigBounds(M, 6, sky, NEW_YEAR_SKY_FRAME_VIEW_SIZE.width);
    expect(b.minDepth).toBeCloseTo(P / 2, 9);
    expect(b.maxDepth).toBeCloseTo(treeTopY(M, 6) - NEW_YEAR_SKY_PLAZA_FOCUS_Y, 9);
    expect(b.minPanX).toBe(-4);
    expect(b.maxPanX).toBe(4);
    expect(b.maxPanX! + NEW_YEAR_SKY_FRAME_VIEW_SIZE.width / 2).toBe(SKY_ZONE_WIDTH / 2);
    const wide = skyRigBounds(M, 6, sky, SKY_ZONE_WIDTH + 1);
    expect([wide.minPanX, wide.maxPanX]).toEqual([0, 0]);
    const one = skyRigBounds(M, 1, sky, NEW_YEAR_SKY_FRAME_VIEW_SIZE.width);
    expect(one.minDepth).toBeCloseTo(one.maxDepth, 9);
    expect(Object.isFrozen(b)).toBe(true);
  });

  it("SKR3 the zone at a depth, with hysteresis", () => {
    for (let k = 1; k <= 5; k++) {
      expect(bandAtDepth(M, 6, k * P)).toBe(k);
      expect(bandAtDepth(M, 6, k * P + 1e-6)).toBe(k + 1);
    }
    expect(bandAtDepth(M, 6, -1)).toBe(1);
    expect(bandAtDepth(M, 6, 1e6)).toBe(6);
    expect(treeBandWithHysteresis(M, 6, 5 * P - h + 1e-6, 6, h)).toBe(6);
    expect(treeBandWithHysteresis(M, 6, 5 * P - h - 1e-6, 6, h)).toBe(5);
    expect(treeBandWithHysteresis(M, 6, 5 * P + h, 5, h)).toBe(5);
    expect(treeBandWithHysteresis(M, 6, 5 * P + h + 1e-6, 5, h)).toBe(6);
    expect(treeBandWithHysteresis(M, 6, Number.NaN, 4, h)).toBe(4);
  });

  it("SKR4 the newest zone's focus is the plaza focus; older zones focus their middle", () => {
    for (const n of [1, 2, 6, 300]) {
      expect(treeTopY(M, n) - bandFocusDepth(M, n, n)).toBeCloseTo(NEW_YEAR_SKY_PLAZA_FOCUS_Y, 9);
      for (const b of [1, 2, n - 1].filter((x) => x >= 1 && x < n)) {
        const y = treeTopY(M, n) - bandFocusDepth(M, n, b);
        expect(y).toBeCloseTo(skyZoneRect(sky, b, n).origin.y + SKY_ZONE_HEIGHT / 2, 9);
      }
    }
  });

  it("SKR5 a growth keeps the zone at a depth and raises the focus by one pitch", () => {
    for (const d of [P / 2, 2.5 * P, 4.9 * P]) {
      expect(bandAtDepth(M, 7, d)).toBe(bandAtDepth(M, 6, d));
      expect(treeTopY(M, 7) - d - (treeTopY(M, 6) - d)).toBeCloseTo(P, 9);
    }
  });

  it("SKR6 PAN drag: x pans, y moves the depth, the yaw is untouched, past the bound rubber-bands, bad input is ignored", () => {
    const rig = createTreeRigState(2.5 * P);
    applyTreeDrag(rig, 80, 0, ZOOM, 0, bounds6, NEW_YEAR_SKY_RIG);
    expect(rig.panX).toBeCloseTo(-1, 12);
    expect(rig.yawRad).toBe(DEFAULT_VIEW_YAW_RAD);
    expect(rig.depth).toBe(2.5 * P);
    const rig2 = createTreeRigState(2.5 * P);
    applyTreeDrag(rig2, 0, 80, ZOOM, 0, bounds6, NEW_YEAR_SKY_RIG);
    expect(rig2.depth).toBeCloseTo(2.5 * P - 80 / (ZOOM * Math.cos(PHI)), 12);
    expect(rig2.panX).toBe(0);
    const rig3 = createTreeRigState(2.5 * P);
    applyTreeDrag(rig3, -10_000, 0, ZOOM, 0, bounds6, NEW_YEAR_SKY_RIG);
    expect(rig3.panX).toBeGreaterThan(bounds6.maxPanX!);
    expect(rig3.panX).toBeLessThanOrEqual(bounds6.maxPanX! + CAMERA_PAN_MAX_OVERSHOOT);
    const rig4 = createTreeRigState(2.5 * P);
    applyTreeDrag(rig4, 50, 50, 0, 0, bounds6, NEW_YEAR_SKY_RIG);
    applyTreeDrag(rig4, Number.NaN, 50, ZOOM, 0, bounds6, NEW_YEAR_SKY_RIG);
    expect(rig4).toEqual(createTreeRigState(2.5 * P));
  });

  it("SKR7 the release: reduced motion cuts to the bound, otherwise a coast returns exactly; a fast release coasts", () => {
    const past = () => {
      const rig = createTreeRigState(2.5 * P);
      applyTreeDrag(rig, -10_000, 0, ZOOM, 0, bounds6, NEW_YEAR_SKY_RIG);
      return rig;
    };
    const cut = past();
    expect(endTreeDrag(cut, 1, bounds6, true)).toBe(false);
    expect(cut.panX).toBe(bounds6.maxPanX);
    expect(cut.phase).toBe("MANUAL");
    expect([cut.velocityPan, cut.velocityDepth, cut.velocityOrbit]).toEqual([0, 0, 0]);

    const rig = past();
    expect(endTreeDrag(rig, 1, bounds6, false)).toBe(true);
    expect(rig.phase).toBe("COAST");
    let steps = 0;
    while (stepTreeRig(rig, 16, bounds6, NEW_YEAR_SKY_RIG) && steps++ < 10_000);
    expect(steps).toBeLessThan(10_000);
    expect(rig.panX).toBe(bounds6.maxPanX);
    expect(rig.phase).toBe("MANUAL");

    const fast = createTreeRigState(2.5 * P);
    applyTreeDrag(fast, 20, 0, ZOOM, 0, bounds6, NEW_YEAR_SKY_RIG);
    applyTreeDrag(fast, 20, 0, ZOOM, 8, bounds6, NEW_YEAR_SKY_RIG);
    expect(endTreeDrag(fast, 8 + CAMERA_PAN_RELEASE_IDLE_MS - 1, bounds6, false)).toBe(true);
    expect(fast.phase).toBe("COAST");
    expect(fast.velocityPan).not.toBe(0);
  });

  it("SKR8 a PAN coast moves panX, never past the bounds, keeps the yaw and ends MANUAL", () => {
    const rig = createTreeRigState(2.5 * P);
    rig.phase = "COAST";
    rig.velocityPan = 5;
    let steps = 0;
    let maxPan = 0;
    while (stepTreeRig(rig, 16, bounds6, NEW_YEAR_SKY_RIG) && steps++ < 10_000) {
      maxPan = Math.max(maxPan, rig.panX);
      expect(rig.panX).toBeLessThanOrEqual(bounds6.maxPanX!);
    }
    expect(maxPan).toBeGreaterThan(0);
    expect(rig.yawRad).toBe(DEFAULT_VIEW_YAW_RAD);
    expect(rig.phase).toBe("MANUAL");
  });

  it("SKR9 the PAN pose: (panX, fy + D sin φ, planeZ + D cos φ) looking along (0, −sin φ, −cos φ)", () => {
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    const rig = createTreeRigState(3.25);
    rig.panX = 1.5;
    applyTreeRigPose(rig, NEW_YEAR_SKY_RIG, treeTopY(M, 6), camera);
    const fy = treeTopY(M, 6) - 3.25;
    const D = NEW_YEAR_SKY_RIG.cameraDistance;
    expect(camera.position.x).toBeCloseTo(1.5, 12);
    expect(camera.position.y).toBeCloseTo(fy + D * Math.sin(PHI), 12);
    expect(camera.position.z).toBeCloseTo(SKY_PLANE_Z + D * Math.cos(PHI), 12);
    const dir = camera.getWorldDirection(new Vector3());
    expect(dir.x).toBeCloseTo(0, 12);
    expect(dir.y).toBeCloseTo(-Math.sin(PHI), 12);
    expect(dir.z).toBeCloseTo(-Math.cos(PHI), 12);
  });

  it("SKR10 skyRigView: defaults, clamps and bad input (frozen)", () => {
    const v = (a: number | null, b: number | null) => ({ ...skyRigView(sky, a, b) });
    expect(v(null, null)).toEqual({ zoneCount: 1, zone: 1 });
    expect(v(6, null)).toEqual({ zoneCount: 6, zone: 6 });
    expect(v(6, 4)).toEqual({ zoneCount: 6, zone: 4 });
    expect(v(6, 8)).toEqual({ zoneCount: 8, zone: 8 });
    expect(v(301, null)).toEqual({ zoneCount: 300, zone: 300 });
    expect(v(6, 301)).toEqual({ zoneCount: 300, zone: 300 });
    expect(v(Number.NaN, 0)).toEqual({ zoneCount: 1, zone: 1 });
    expect(Object.isFrozen(skyRigView(sky, 6, 4))).toBe(true);
  });

  it("SKR11 a sky flight: the first step stays, it ends exactly on the target (MANUAL); reduced motion ends in one step", () => {
    const rig = createTreeRigState(5 * P);
    const flight = createTreeRiseState();
    const target = bandFocusDepth(M, 6, 3);
    beginSkyFlight(rig, flight, { yawRad: rig.yawRad, depth: target });
    expect(rig.phase).toBe("FLIGHT");
    expect(stepSkyFlight(rig, flight, 16, false, NEW_YEAR_SKY_FLIGHT)).toBe(true);
    expect(rig.depth).toBe(5 * P);
    let steps = 0;
    while (stepSkyFlight(rig, flight, 16, false, NEW_YEAR_SKY_FLIGHT) && steps++ < 10_000);
    expect(steps).toBeGreaterThan(1);
    expect(steps).toBeLessThan(10_000);
    expect(rig.depth).toBe(target);
    expect(rig.phase).toBe("MANUAL");
    expect(stepSkyFlight(rig, flight, 16, false, NEW_YEAR_SKY_FLIGHT)).toBe(false);

    const r2 = createTreeRigState(5 * P);
    const f2 = createTreeRiseState();
    beginSkyFlight(r2, f2, { yawRad: r2.yawRad, depth: target });
    expect(stepSkyFlight(r2, f2, 16, true, NEW_YEAR_SKY_FLIGHT)).toBe(false);
    expect(r2.depth).toBe(target);
    expect(r2.phase).toBe("MANUAL");
  });
});
