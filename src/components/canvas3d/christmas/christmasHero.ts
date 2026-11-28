import type { Object3D } from "three";
import { CHRISTMAS_HERO } from "@/config/events/christmas.hero.config";
import type { HeroViewState } from "@/core/interaction/heroView";
import { CHRISTMAS_CAMERA_OFFSET } from "./christmasCamera";

/** three.js `name` of the customizer hero (e2e selector, MFW-106). */
export const CHRISTMAS_HERO_OBJECT_NAME = "christmas-hero-ornament";

/** Hero position: on the camera view axis, `distanceFraction` of the way from the focus to the camera. */
export function christmasHeroPosition(focusY: number): readonly [number, number, number] {
  const f = CHRISTMAS_HERO.distanceFraction;
  return [CHRISTMAS_CAMERA_OFFSET[0] * f, CHRISTMAS_CAMERA_OFFSET[1] * f + focusY, CHRISTMAS_CAMERA_OFFSET[2] * f];
}

/** Applies the view state to the hero group: yaw about the vertical axis, uniform scale. No allocation. */
export function applyHeroPose(target: Pick<Object3D, "rotation" | "scale">, state: Readonly<HeroViewState>): void {
  target.rotation.y = state.yaw;
  target.scale.setScalar(CHRISTMAS_HERO.baseScale * state.zoom);
}
