import type { OrthographicCamera } from "three";
import { CHRISTMAS_CAMERA_ELEVATION_DEG } from "@/config/events/christmas.camera.config";
import { CHRISTMAS_CAMERA_DISTANCE, CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { treeBandMetrics } from "@/core/camera/treeRig";

/*
 * MFW-100 default Christmas framing: yaw 0 (the camera on +Z, the CylindricalCoord front), pitched CHRISTMAS_CAMERA_ELEVATION_DEG
 * above the horizontal, CHRISTMAS_CAMERA_DISTANCE from the focus on the tree axis. MFW-103: in WORLD_EXPLORE the tree camera rig
 * (src/core/camera/treeRig.ts) orbits and travels from this framing.
 */
const ELEVATION_RAD = (CHRISTMAS_CAMERA_ELEVATION_DEG * Math.PI) / 180;

/** Camera position relative to the focus (0, focusY, 0). Frozen. */
export const CHRISTMAS_CAMERA_OFFSET: readonly [number, number, number] = Object.freeze([
  0,
  CHRISTMAS_CAMERA_DISTANCE * Math.sin(ELEVATION_RAD),
  CHRISTMAS_CAMERA_DISTANCE * Math.cos(ELEVATION_RAD),
] as const);

/** MFW-103: band heights of the Christmas tree for the camera rig (band 1 extends CHRISTMAS_STAR_HEIGHT above tier 0). Frozen. */
export const CHRISTMAS_TREE_BAND_METRICS = treeBandMetrics(CHRISTMAS_TREE, CHRISTMAS_STAR_HEIGHT);

/**
 * The CUSTOMIZE hero framing (MFW-103 → MFW-106's hero anchor): yaw 0, the current band's `layout.focusY`, framed zoom × 1.
 * Puts the camera at offset + (0, focusY, 0), looking at (0, focusY, 0), with `zoom`. Imperative: no React state.
 */
export function applyChristmasCameraFraming(camera: OrthographicCamera, focusY: number, zoom: number): void {
  camera.position.set(CHRISTMAS_CAMERA_OFFSET[0], CHRISTMAS_CAMERA_OFFSET[1] + focusY, CHRISTMAS_CAMERA_OFFSET[2]);
  camera.lookAt(0, focusY, 0);
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
}
