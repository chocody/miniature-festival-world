// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CAMERA_PAN_RELEASE_IDLE_MS } from "@/config/camera.config";
import { WORLD_VIEW_ROTATE_STEP_RADIANS } from "@/config/interaction.config";
import { CHRISTMAS_E2E_ROTATE_STEP_RAD, CHRISTMAS_E2E_STROKE_SETTLE_MS } from "../e2e/helpers/christmasCamera";

describe("christmas-camera e2e literals (MFW-103)", () => {
  it("EL1 the rotate step matches the app constant", () => {
    expect(CHRISTMAS_E2E_ROTATE_STEP_RAD).toBe(WORLD_VIEW_ROTATE_STEP_RADIANS);
  });

  it("EL2 the CT1 settle hold is longer than the release idle time (no coast)", () => {
    expect(CHRISTMAS_E2E_STROKE_SETTLE_MS).toBeGreaterThan(CAMERA_PAN_RELEASE_IDLE_MS);
  });
});
