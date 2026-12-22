import type { OrthographicCamera } from "three";
import { NEW_YEAR_SKY_PLAZA_FOCUS_Y, NEW_YEAR_SKY_RIG } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_HERO } from "@/config/events/newYear.hero.config";
import { NEW_YEAR_HERO_ANCHOR, NEW_YEAR_SHELL_VIEW } from "@/config/events/newYear.scene.config";
import { SKY_SEND_HUD, SKY_SEND_WIDE_FROM_PX } from "@/config/events/newYear.send.config";
import { NEW_YEAR_SKY, NEW_YEAR_SKY_CAMERA_ELEVATION_DEG, NEW_YEAR_SKY_FRAME_VIEW_SIZE } from "@/config/events/newYear.sky.config";
import { treeRiseCameraTopY, type TreeRiseState } from "@/core/camera/treeGrowth";
import { applyTreeRigPose, treeTopY, type TreeBandMetrics, type TreeRigState } from "@/core/camera/treeRig";
import { skyRigMetrics } from "@/core/camera/skyRig";
import { getFramedCameraZoom, type ViewFrameSize, type ViewportPixelSize } from "@/core/camera/viewportFraming";
import type { InteractionMode } from "@/core/interaction";
import type { SkySendView } from "@/core/world/skySend";

/*
 * MFW-135: the two static New Year camera poses. HERO frames the customizer hero at its anchor; SHELL frames the plaza, the "2027"
 * and the newest sky zone. Both look at their target from the +Z side, pitched NEW_YEAR_SKY_CAMERA_ELEVATION_DEG above the
 * horizontal. A pose change is an instant cut, so reduced motion needs no branch. MFW-137: outside CUSTOMIZE the sky rig
 * (applyNewYearSkyPose) places the camera; at the plaza focus and panX 0 it equals the SHELL pose exactly.
 */

export type NewYearCameraPoseId = "HERO" | "SHELL";

export interface NewYearCameraPose {
  readonly id: NewYearCameraPoseId;
  readonly target: readonly [number, number, number];
  readonly elevationDeg: number;
  readonly distance: number;
  readonly frameViewSize: ViewFrameSize;
}

export const NEW_YEAR_HERO_POSE: NewYearCameraPose = Object.freeze({
  id: "HERO",
  target: NEW_YEAR_HERO_ANCHOR,
  elevationDeg: NEW_YEAR_SKY_CAMERA_ELEVATION_DEG,
  distance: NEW_YEAR_HERO.cameraDistance,
  frameViewSize: NEW_YEAR_HERO.frameViewSize,
});

export const NEW_YEAR_SHELL_POSE: NewYearCameraPose = Object.freeze({
  id: "SHELL",
  target: NEW_YEAR_SHELL_VIEW.target,
  elevationDeg: NEW_YEAR_SKY_CAMERA_ELEVATION_DEG,
  distance: NEW_YEAR_SHELL_VIEW.cameraDistance,
  frameViewSize: NEW_YEAR_SHELL_VIEW.frameViewSize,
});

/** CUSTOMIZE → HERO; every other mode (and none) → SHELL. */
export function newYearCameraPose(mode: InteractionMode | null): NewYearCameraPose {
  return mode === "CUSTOMIZE" ? NEW_YEAR_HERO_POSE : NEW_YEAR_SHELL_POSE;
}

const DEG = Math.PI / 180;

/** Puts the camera at target + distance·(0, sin φ, cos φ) looking at the target, with `zoom`. Mutates in place; allocates nothing. */
export function applyNewYearCameraPose(camera: OrthographicCamera, pose: NewYearCameraPose, zoom: number): void {
  const phi = pose.elevationDeg * DEG;
  const [tx, ty, tz] = pose.target;
  camera.position.set(tx, ty + pose.distance * Math.sin(phi), tz + pose.distance * Math.cos(phi));
  camera.lookAt(tx, ty, tz);
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
}

/** Camera Y of the SHELL pose: the visitor stands at the plaza, under the newest sky zone. */
export const NEW_YEAR_PLAZA_CAMERA_Y = NEW_YEAR_SHELL_POSE.target[1] + NEW_YEAR_SHELL_POSE.distance * Math.sin(NEW_YEAR_SHELL_POSE.elevationDeg * DEG);

/** MFW-148: how far above the plaza view the camera looks (world units, never below 0); 0 in the HERO pose, which shows the plaza. */
export function newYearSkyLift(camera: OrthographicCamera | null, pose: NewYearCameraPose): number {
  return camera === null || pose.id === "HERO" ? 0 : Math.max(0, camera.position.y - NEW_YEAR_PLAZA_CAMERA_Y);
}

const VIEW_Y_PER_WORLD_Y = Math.cos(NEW_YEAR_SKY_CAMERA_ELEVATION_DEG * DEG);
/** 1/64 px, the browser's own layout unit: a smaller move is none. */
const SHIFT_STEPS_PER_PX = 64;
const px = (v: number) => Math.round(v * SHIFT_STEPS_PER_PX) / SHIFT_STEPS_PER_PX;

/**
 * MFW-179: the CSS transform (origin: the middle of the stage) that keeps a screen-sized layer fixed to the sky: it shows what it showed
 * when the camera stood at (homeX, homeY) with `framedZoom` CSS px per world unit. "" = in its place.
 */
export function newYearCountdownShift(camera: OrthographicCamera, homeX: number, homeY: number, framedZoom: number): string {
  const x = px((homeX - camera.position.x) * camera.zoom);
  const y = px((camera.position.y - homeY) * VIEW_Y_PER_WORLD_Y * camera.zoom);
  const scale = camera.zoom / framedZoom;
  if (x === 0 && y === 0 && scale === 1) return "";
  return `translate3d(${x}px, ${y}px, 0)${scale === 1 ? "" : ` scale(${scale})`}`;
}

/** MFW-137: the band metrics of the sky rig (zone n = band n; the newest zone's focus is the plaza focus). Frozen. */
export const NEW_YEAR_SKY_RIG_METRICS: TreeBandMetrics = skyRigMetrics(NEW_YEAR_SKY, NEW_YEAR_SKY_PLAZA_FOCUS_Y);

/**
 * MFW-137: sets `zoom` and places the camera from the sky rig (PAN mode) in a `zoneCount`-zone sky. MFW-143: with a `rise` the top
 * includes the sky rise offset while the camera rides it. Mutates in place; allocates nothing.
 */
export function applyNewYearSkyPose(
  camera: OrthographicCamera,
  rig: TreeRigState,
  zoneCount: number,
  zoom: number,
  rise?: TreeRiseState,
): void {
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
  const topY =
    rise === undefined ? treeTopY(NEW_YEAR_SKY_RIG_METRICS, zoneCount) : treeRiseCameraTopY(NEW_YEAR_SKY_RIG_METRICS, zoneCount, rise);
  applyTreeRigPose(rig, NEW_YEAR_SKY_RIG, topY, camera);
}

/** MFW-178: what a stage of `size` CSS px shows of the sky plane in the send step, with the camera focus at (panX, focusY). */
export function newYearSendView(size: ViewportPixelSize, panX: number, focusY: number): SkySendView {
  const zoom = getFramedCameraZoom(size, NEW_YEAR_SHELL_POSE.frameViewSize);
  const width = size.width / zoom;
  const room = NEW_YEAR_SKY.zoneWidth - Math.max(width, NEW_YEAR_SKY_FRAME_VIEW_SIZE.width);
  return {
    panX,
    focusY,
    halfWidth: width / 2,
    halfHeight: size.height / zoom / Math.cos(NEW_YEAR_SKY_CAMERA_ELEVATION_DEG * DEG) / 2,
    maxPan: Math.max(0, room / 2),
    hud: size.width >= SKY_SEND_WIDE_FROM_PX ? SKY_SEND_HUD.wide : SKY_SEND_HUD.stacked,
  };
}
