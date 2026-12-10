import { CAMERA_FLIGHT_SPRING_CONFIG, CAMERA_PAN_REST_EPSILON, CAMERA_PAN_STOP_SPEED } from "@/config/camera.config";
import { NEW_YEAR_SHELL_VIEW } from "@/config/events/newYear.scene.config";
import { NEW_YEAR_SKY_CAMERA_ELEVATION_DEG, SKY_PLANE_Z } from "@/config/events/newYear.sky.config";
import { RIVER_STRETCH_SWITCH_HYSTERESIS } from "@/config/world.config";
import type { TreeRiseConfig } from "@/core/camera/treeGrowth";
import type { TreeSkyRigConfig } from "@/core/camera/treeRig";

/*
 * MFW-137 (17.12): the New Year sky camera rig config. DRAFT (owner reviews 17.13 screenshots); derived or reused: there is no new
 * product number. The rig's default view is exactly the static SHELL pose (newYearCamera.test.ts NCAM6). Only type imports from
 * `@/core/camera/*` (the config stays free of runtime core code).
 */

const PHI = (NEW_YEAR_SKY_CAMERA_ELEVATION_DEG * Math.PI) / 180;
const SHELL_TARGET = NEW_YEAR_SHELL_VIEW.target;

/**
 * World Y of the plaza focus: the SHELL target projected onto the sky plane along the view direction, so the focus on the sky
 * plane is the point at the centre of the SHELL view (about 1.944).
 */
export const NEW_YEAR_SKY_PLAZA_FOCUS_Y = SHELL_TARGET[1] - (SHELL_TARGET[2] - SKY_PLANE_Z) * Math.tan(PHI);

/** The sky rig: horizontal pan, no orbit; the focus sits on the sky plane at the SHELL view's line of sight. Frozen. */
export const NEW_YEAR_SKY_RIG: TreeSkyRigConfig = Object.freeze({
  horizontal: "PAN",
  cameraDistance: NEW_YEAR_SHELL_VIEW.cameraDistance + (SHELL_TARGET[2] - SKY_PLANE_Z) / Math.cos(PHI),
  elevationDeg: NEW_YEAR_SKY_CAMERA_ELEVATION_DEG,
  bandSwitchHysteresis: RIVER_STRETCH_SWITCH_HYSTERESIS,
  focusZ: SKY_PLANE_Z,
});

/** Technical: the sky flight's fixed integration step (ms), react-spring's own fixed step (the same as the Christmas rise). */
export const NEW_YEAR_SKY_FLIGHT_STEP_MS = 1;

/** The zone-to-zone flight spring: the camera-flight spring (no new product number), resting with the camera pan's epsilon / stop speed. Frozen. */
export const NEW_YEAR_SKY_FLIGHT: TreeRiseConfig = Object.freeze({
  ...CAMERA_FLIGHT_SPRING_CONFIG,
  stepMs: NEW_YEAR_SKY_FLIGHT_STEP_MS,
  restEpsilon: CAMERA_PAN_REST_EPSILON,
  restSpeed: CAMERA_PAN_STOP_SPEED,
});

/** MFW-143 (17.18): the spring that raises the zones after a growth: the sky flight spring (the CHRISTMAS_TREE_RISE values; no new product number). */
export const NEW_YEAR_SKY_RISE: TreeRiseConfig = NEW_YEAR_SKY_FLIGHT;
