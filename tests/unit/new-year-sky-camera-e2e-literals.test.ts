// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY_PLAZA_FOCUS_Y } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SHELL_VIEW } from "@/config/events/newYear.scene.config";
import { NEW_YEAR_SKY_CAMERA_ELEVATION_DEG, NEW_YEAR_SKY_FRAME_VIEW_SIZE, SKY_CENTER_X, SKY_ZONE_WIDTH } from "@/config/events/newYear.sky.config";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import { treeTopY } from "@/core/camera/treeRig";
import { NEW_YEAR_SKY_RIG_METRICS } from "@/components/canvas3d/newYear/newYearCamera";
import { SKY_ROW_PITCH } from "@/config/events/newYear.sky.config";
import { RIVER_STRETCH_SWITCH_HYSTERESIS } from "@/config/world.config";
import {
  NEW_YEAR_E2E_SKY_MAX_STROKES,
  NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH,
  NEW_YEAR_E2E_SKY_PAN_STROKE_PX,
  NEW_YEAR_E2E_SKY_PAN_STROKES,
  NEW_YEAR_E2E_SKY_STROKE_PX,
} from "../e2e/helpers/newYearSkyCamera";

describe("New Year sky camera e2e constants (MFW-137)", () => {
  it("NEL1 the pan half width leaves a phone at the side of the zone, centred on x 0; the strokes cross it at 1280×720", () => {
    expect(NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH).toBe((SKY_ZONE_WIDTH - NEW_YEAR_SKY_FRAME_VIEW_SIZE.width) / 2);
    expect(SKY_CENTER_X).toBe(0);
    const zoom = getFramedCameraZoom({ width: 1280, height: 720 }, NEW_YEAR_SHELL_VIEW.frameViewSize);
    expect((NEW_YEAR_E2E_SKY_PAN_STROKES * NEW_YEAR_E2E_SKY_PAN_STROKE_PX) / zoom).toBeGreaterThan(2 * NEW_YEAR_E2E_SKY_PAN_HALF_WIDTH);
  });

  it("NEL2 the stroke budget reaches zone 5 from the plaza at 1280×720", () => {
    const zoom = getFramedCameraZoom({ width: 1280, height: 720 }, NEW_YEAR_SHELL_VIEW.frameViewSize);
    const phi = (NEW_YEAR_SKY_CAMERA_ELEVATION_DEG * Math.PI) / 180;
    const reach = (NEW_YEAR_E2E_SKY_MAX_STROKES * NEW_YEAR_E2E_SKY_STROKE_PX) / (zoom * Math.cos(phi));
    const need = treeTopY(NEW_YEAR_SKY_RIG_METRICS, 6) - NEW_YEAR_SKY_PLAZA_FOCUS_Y - 5 * SKY_ROW_PITCH + RIVER_STRETCH_SWITCH_HYSTERESIS;
    expect(reach).toBeGreaterThan(need);
  });
});
