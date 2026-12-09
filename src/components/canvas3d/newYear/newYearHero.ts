import type { OrthographicCamera } from "three";
import { NEW_YEAR_HERO } from "@/config/events/newYear.hero.config";

/** three.js `name` of the customizer hero (e2e selector, MFW-140). */
export const NEW_YEAR_HERO_OBJECT_NAME = "new-year-hero-star";

/** aria-label of the New Year canvas (the e2e chunk check looks for it in the fetched scripts). */
export const NEW_YEAR_SCENE_CANVAS_LABEL = "Orthographic New Year sky scene";

/** aria-label of the New Year viewport section. */
export const NEW_YEAR_SCENE_SECTION_LABEL = "New Year sky preview";

/** Frames the hero at the origin: the camera sits on +Z looking down -Z. Mutates the camera in place; no allocation. */
export function applyNewYearCameraFraming(camera: OrthographicCamera, zoom: number): void {
  camera.position.set(0, 0, NEW_YEAR_HERO.cameraDistance);
  camera.lookAt(0, 0, 0);
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
}
