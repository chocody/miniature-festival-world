import { MeshBasicMaterial, PlaneGeometry, Vector3, type Camera } from "three";
import type { RefObject } from "react";
import { WISH_BUBBLE_LIFT_WORLD, WISH_BUBBLE_MIN_MOVE_PX } from "@/config/inspect.config";
import type { ConstellationSkyConfig } from "@/core/world/constellationSky";
import type { SkyStarPlan } from "@/core/world/skyStars";
import { resolveSkyStarTap } from "@/core/world/skyStarInspect";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import { isTapClick } from "../effects/tapPoint";
import { isInsideViewport, ndcToViewportPx, shouldMoveBubble, type MutablePoint, type ViewportRect } from "../wishBubbleProjection";
import type { NewYearStarBatches } from "./newYearStarBatches";

/*
 * MFW-145 (story 17-20): tap → star id and the bubble anchor for the New Year stars. One invisible plane over the drawn zones takes
 * the click; the nearest drawn star within the hit radius is the tapped one (core/world/skyStarInspect). The anchor reads the instance
 * matrix translation the batch already derived from the stored coord (invariants A, B) and rides the stars' tick, never a frame hook.
 * Nothing is stored or sent: the bubble and popup work from public store data only (invariant C). No allocation in the handlers.
 */

/** Scene prop of the New Year chunk (FlowRoot maps the Christmas hook's prop; this chunk may not import Christmas code). */
export interface NewYearStarInspectProps {
  readonly onStarTapped: (creationId: string) => void;
  /** Creation id whose bubble the anchor follows, else null. The anchor works only while `bubbleRef.current` is set. */
  readonly bubbleId: string | null;
  readonly bubbleRef: RefObject<HTMLDivElement | null>;
}

/** Name of the invisible tap plane; must not start with "new-year-stars-" (the e2e probe reads the star batches by that prefix). */
export const NEW_YEAR_STAR_TAP_PLANE_NAME = "new-year-star-tap-plane";

/** Run from the stars' tick; true asks for one more frame. */
export type StarBubbleTick = () => boolean;

export interface StarTapEvent {
  readonly delta?: unknown;
  readonly point: { readonly x: number; readonly y: number };
  stopPropagation(): void;
}

export function createStarTapHandler(
  sky: ConstellationSkyConfig,
  zoneCount: number,
  plan: SkyStarPlan,
  hitRadius: number,
  onTapped: (id: string) => void,
): (e: StarTapEvent) => void {
  return function onStarTap(event: StarTapEvent): void {
    if (!isTapClick(event)) return;
    const id = resolveSkyStarTap(sky, zoneCount, plan, event.point, hitRadius);
    if (id === null) return; // not ours: the click stays with whatever is behind
    event.stopPropagation();
    onTapped(id);
  };
}

export interface StarInstanceRef {
  design: StarDesignId | null;
  index: number;
}

/** Writes the star's batch and instance index into `out`; on a miss `{null, -1}` and false. */
export function locateStarInstance(ids: Readonly<Record<StarDesignId, readonly string[]>>, creationId: string, out: StarInstanceRef): boolean {
  for (let d = 0; d < STAR_DESIGN_IDS.length; d++) {
    const list = ids[STAR_DESIGN_IDS[d]];
    for (let index = 0; index < list.length; index++) {
      if (list[index] === creationId) {
        out.design = STAR_DESIGN_IDS[d];
        out.index = index;
        return true;
      }
    }
  }
  out.design = null;
  out.index = -1;
  return false;
}

export interface StarBubbleScratch {
  readonly point: Vector3;
  readonly px: MutablePoint;
  readonly last: MutablePoint;
  hasLast: boolean;
  lastEl: HTMLElement | null;
  readonly at: StarInstanceRef;
}

export function createStarBubbleScratch(): StarBubbleScratch {
  return { point: new Vector3(), px: { x: 0, y: 0 }, last: { x: 0, y: 0 }, hasLast: false, lastEl: null, at: { design: null, index: -1 } };
}

export function resetStarBubbleScratch(sc: StarBubbleScratch): void {
  sc.hasLast = false;
  sc.lastEl = null;
  sc.at.design = null;
  sc.at.index = -1;
}

/**
 * Moves the DOM bubble over the star `bubbleId`. True when it moved (one more frame settles it on the rig's final pose). The cache is
 * checked against the id array, not the instance version (the twinkle bumps that every frame). No allocation.
 */
export function writeStarBubble(
  sc: StarBubbleScratch,
  batches: Pick<NewYearStarBatches, "meshes" | "creationIds">,
  bubbleId: string,
  el: HTMLElement,
  camera: Camera,
  size: ViewportRect,
): boolean {
  if (el !== sc.lastEl) {
    sc.lastEl = el;
    sc.hasLast = false;
  }
  const at = sc.at;
  const cached = at.design !== null && at.index < batches.meshes[at.design].count && batches.creationIds[at.design][at.index] === bubbleId;
  if (!cached && !locateStarInstance(batches.creationIds, bubbleId, at)) {
    el.style.visibility = "hidden";
    sc.hasLast = false;
    return false;
  }
  const design = at.design;
  if (design === null) return false;
  const array = batches.meshes[design].instanceMatrix.array;
  const o = at.index * 16;
  sc.point.set(array[o + 12], array[o + 13] + WISH_BUBBLE_LIFT_WORLD, array[o + 14]);
  camera.updateMatrixWorld();
  sc.point.project(camera);
  ndcToViewportPx(sc.point.x, sc.point.y, size, sc.px);
  if (!isInsideViewport(sc.px, size)) {
    el.style.visibility = "hidden";
    sc.hasLast = false;
    return false;
  }
  if (!shouldMoveBubble(sc.hasLast ? sc.last : null, sc.px, WISH_BUBBLE_MIN_MOVE_PX)) return false;
  el.style.transform = `translate3d(${sc.px.x}px, ${sc.px.y}px, 0)`;
  el.style.visibility = "visible";
  sc.last.x = sc.px.x;
  sc.last.y = sc.px.y;
  sc.hasLast = true;
  return true;
}

export interface StarTapPlaneAssets {
  readonly geometry: PlaneGeometry;
  readonly material: MeshBasicMaterial;
  dispose(): void;
}

/** The tap plane's geometry and material (never drawn: the mesh is invisible, so no shader program is built). */
export function createStarTapPlaneAssets(): StarTapPlaneAssets {
  const geometry = new PlaneGeometry(1, 1);
  const material = new MeshBasicMaterial();
  return {
    geometry,
    material,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
