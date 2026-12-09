import type { Object3D } from "three";
import type { HeroViewState } from "@/core/interaction/heroView";

/**
 * Applies the hero view state to the hero group: yaw about the vertical axis, uniform scale of `baseScale * zoom`. Shared by the
 * Christmas ornament hero (MFW-106) and the New Year star hero (MFW-140). No allocation.
 */
export function applyHeroPose(target: Pick<Object3D, "rotation" | "scale">, state: Readonly<HeroViewState>, baseScale: number): void {
  target.rotation.y = state.yaw;
  target.scale.setScalar(baseScale * state.zoom);
}
