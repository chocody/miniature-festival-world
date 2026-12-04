import type { RefObject } from "react";
import { ORNAMENT_DESIGN_IDS, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import { isTapClick } from "@/components/canvas3d/effects/tapPoint";
import type { ChristmasOrnamentBatches } from "./christmasOrnamentBatches";

/*
 * MFW-112: tap → instance id → creation id for the six ornament batches. The ids come from the batch's reused
 * `creationIds` arrays; the facing test reads the instance's +Z axis (outward normal × scale, writeTreeOrnamentMatrix). Nothing here
 * is stored or sent: the bubble/popup work from public store data only (invariants A, C). No allocation in the handlers.
 */

export interface Vec3Like {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
export interface MutableVec3 {
  x: number;
  y: number;
  z: number;
}

/** Scene prop of the Christmas chunk (FlowRoot builds it; module-stable identity while enabled). */
export interface ChristmasOrnamentInspectProps {
  readonly onOrnamentTapped: (creationId: string) => void;
  /** Creation id whose bubble the anchor follows (the tapped one), else null. The anchor works only while `bubbleRef.current` is set. */
  readonly bubbleId: string | null;
  readonly bubbleRef: RefObject<HTMLDivElement | null>;
}

const MATRIX_FLOATS = 16;

/** The instance's creation id, or null: instanceId not a safe integer in [0, ids.length), or the ornament faces away from the ray. */
export function resolveOrnamentTap(
  ids: readonly string[],
  matrix: ArrayLike<number>,
  instanceId: unknown,
  rayDirection: Vec3Like,
): string | null {
  if (typeof instanceId !== "number" || !Number.isSafeInteger(instanceId) || instanceId < 0 || instanceId >= ids.length) return null;
  const o = instanceId * MATRIX_FLOATS;
  const facing = -(matrix[o + 8] * rayDirection.x + matrix[o + 9] * rayDirection.y + matrix[o + 10] * rayDirection.z);
  if (!(facing > 0)) return null;
  return ids[instanceId];
}

export function locateOrnamentInstance(
  ids: Readonly<Record<OrnamentDesignId, readonly string[]>>,
  creationId: string,
): { design: OrnamentDesignId; index: number } | null {
  for (const design of ORNAMENT_DESIGN_IDS) {
    const list = ids[design];
    for (let index = 0; index < list.length; index++) {
      if (list[index] === creationId) return { design, index };
    }
  }
  return null;
}

/** Writes the instance matrix translation (elements 12, 13, 14) into `out`. */
export function writeOrnamentPoint(matrix: ArrayLike<number>, index: number, out: MutableVec3): MutableVec3 {
  const o = index * MATRIX_FLOATS;
  out.x = matrix[o + 12];
  out.y = matrix[o + 13];
  out.z = matrix[o + 14];
  return out;
}

export interface OrnamentClickEvent {
  readonly delta?: unknown;
  readonly instanceId?: unknown;
  readonly ray: { readonly direction: Vec3Like };
  stopPropagation(): void;
}

function ornamentClickHandler(
  batches: Pick<ChristmasOrnamentBatches, "meshes" | "creationIds">,
  design: OrnamentDesignId,
  onTapped: (creationId: string) => void,
): (event: OrnamentClickEvent) => void {
  return function onOrnamentClick(event: OrnamentClickEvent): void {
    if (!isTapClick(event)) return;
    const id = resolveOrnamentTap(batches.creationIds[design], batches.meshes[design].instanceMatrix.array, event.instanceId, event.ray.direction);
    if (id === null) return; // not ours: the click stays with whatever is behind
    event.stopPropagation();
    onTapped(id);
  };
}

/** One stable handler per design, created once per (batches, onTapped); `matrix` and `ids` are read at click time (the arrays are rewritten in place). */
export function createOrnamentClickHandlers(
  batches: Pick<ChristmasOrnamentBatches, "meshes" | "creationIds">,
  onTapped: (creationId: string) => void,
): Readonly<Record<OrnamentDesignId, (event: OrnamentClickEvent) => void>> {
  const handlers = {} as Record<OrnamentDesignId, (event: OrnamentClickEvent) => void>;
  for (const d of ORNAMENT_DESIGN_IDS) handlers[d] = ornamentClickHandler(batches, d, onTapped);
  return Object.freeze(handlers);
}
