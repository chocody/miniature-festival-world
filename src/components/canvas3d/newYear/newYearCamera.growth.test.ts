import { OrthographicCamera } from "three";
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY_RIG } from "@/config/events/newYear.camera.config";
import { SKY_ROW_PITCH } from "@/config/events/newYear.sky.config";
import { createTreeRiseState } from "@/core/camera/treeGrowth";
import { bandFocusDepth, createTreeRigState, treeTopY } from "@/core/camera/treeRig";
import { applyNewYearSkyPose, NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";

const M = NEW_YEAR_SKY_RIG_METRICS;
const P = SKY_ROW_PITCH;
const PHI = (NEW_YEAR_SKY_RIG.elevationDeg * Math.PI) / 180;

/** The focus y of a camera placed by the sky rig: camera y minus the distance along the pitch. */
const focus = (cam: OrthographicCamera) => cam.position.y - NEW_YEAR_SKY_RIG.cameraDistance * Math.sin(PHI);

describe("applyNewYearSkyPose rise (MFW-143)", () => {
  it("NCAMG1 the focus includes the rise offset only while the camera rides it", () => {
    const rig = createTreeRigState(bandFocusDepth(M, 6, 3));
    const rise = createTreeRiseState();
    rise.offset = -P;
    rise.cameraRides = true;
    const cam = new OrthographicCamera();
    applyNewYearSkyPose(cam, rig, 6, 80, rise);
    expect(Math.abs(focus(cam) - (treeTopY(M, 6) - P - rig.depth))).toBeLessThanOrEqual(1e-9);
    rise.cameraRides = false;
    applyNewYearSkyPose(cam, rig, 6, 80, rise);
    expect(Math.abs(focus(cam) - (treeTopY(M, 6) - rig.depth))).toBeLessThanOrEqual(1e-9);
    applyNewYearSkyPose(cam, rig, 6, 80);
    expect(Math.abs(focus(cam) - (treeTopY(M, 6) - rig.depth))).toBeLessThanOrEqual(1e-9);
    expect(cam.zoom).toBe(80);
  });
});
