import type { OrthographicCamera } from "three";
import { NEW_YEAR_HERO } from "@/config/events/newYear.hero.config";
import { NEW_YEAR_HERO_ANCHOR, NEW_YEAR_SHELL_VIEW } from "@/config/events/newYear.scene.config";
import { NEW_YEAR_SKY_CAMERA_ELEVATION_DEG } from "@/config/events/newYear.sky.config";
import type { ViewFrameSize } from "@/core/camera/viewportFraming";
import type { InteractionMode } from "@/core/interaction";

/*
 * MFW-135: the two static New Year camera poses (no rig until 17-12). HERO frames the customizer hero at its anchor; SHELL frames
 * the plaza, the "2027" and the newest sky zone. Both look at their target from the +Z side, pitched NEW_YEAR_SKY_CAMERA_ELEVATION_DEG
 * above the horizontal. A pose change is an instant cut, so reduced motion needs no branch.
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
