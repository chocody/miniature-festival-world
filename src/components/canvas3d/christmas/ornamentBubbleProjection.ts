import type { Camera, Vector3 } from "three";
import { ndcToViewportPx, type MutablePoint, type ViewportRect } from "../wishBubbleProjection";

/**
 * MFW-112: viewport pixel of an ornament point (the instance matrix translation, derived from the stored coord) raised by
 * `liftWorld` (world y). Mutates `point` (the caller passes a scratch) and writes `out`; no allocation.
 */
export function projectOrnamentAnchor(point: Vector3, liftWorld: number, camera: Camera, rect: ViewportRect, out: MutablePoint): MutablePoint {
  camera.updateMatrixWorld();
  point.y += liftWorld;
  point.project(camera);
  return ndcToViewportPx(point.x, point.y, rect, out);
}
