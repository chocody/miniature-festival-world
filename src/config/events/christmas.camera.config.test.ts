// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  CHRISTMAS_CAMERA_ELEVATION_DEG,
  CHRISTMAS_FRAME_VIEW_SIZE,
  CHRISTMAS_TAP_VIEW_HALF_ANGLE_DEG,
} from "./christmas.camera.config";
import { CHRISTMAS_TREE_RIG } from "./christmas.scene.config";
import { CHRISTMAS_TREE_BAND_METRICS } from "@/components/canvas3d/christmas/christmasCamera";

describe("Christmas camera framing (MFW-93, DRAFT)", () => {
  it("CC1 values are in range and the frame is frozen", () => {
    for (const v of [CHRISTMAS_FRAME_VIEW_SIZE.width, CHRISTMAS_FRAME_VIEW_SIZE.height]) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThan(0);
    }
    expect(CHRISTMAS_CAMERA_ELEVATION_DEG).toBeGreaterThan(0);
    expect(CHRISTMAS_CAMERA_ELEVATION_DEG).toBeLessThan(90);
    expect(CHRISTMAS_TAP_VIEW_HALF_ANGLE_DEG).toBeGreaterThan(0);
    expect(CHRISTMAS_TAP_VIEW_HALF_ANGLE_DEG).toBeLessThanOrEqual(90);
    expect(Object.isFrozen(CHRISTMAS_FRAME_VIEW_SIZE)).toBe(true);
  });
});

describe("Christmas tree camera rig constants (MFW-103)", () => {
  it("CC2 CHRISTMAS_TREE_RIG is frozen, every field finite and > 0, and the hysteresis is under half a band", () => {
    expect(Object.isFrozen(CHRISTMAS_TREE_RIG)).toBe(true);
    for (const v of Object.values(CHRISTMAS_TREE_RIG)) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThan(0);
    }
    const m = CHRISTMAS_TREE_BAND_METRICS;
    expect(CHRISTMAS_TREE_RIG.bandSwitchHysteresis).toBeLessThan(Math.min(m.crownBandHeight, m.skirtBandHeight) / 2);
  });
});
