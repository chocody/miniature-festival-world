import type { RefObject } from "react";
import { InstancedMesh } from "three";
import type { SceneGimmickKind } from "@/config/gimmicks.config";
import type { ScenePartSpec } from "@/config/scene.config";
import type { FoliageInstance } from "@/core/world/foliageSwayShear";
import { writeFoliageSwayAndShake, type FoliageShakeInput, type FoliageSwayScratch } from "../foliageSway";

/*
 * MFW-114 village tap helpers shared by the Christmas and New Year villages (moved here by MFW-166 so the New Year chunk never
 * imports the Christmas scene): the e2e gimmick recorder and the pine tap shake. Allocation-free.
 */

const LAST_GIMMICK_ATTR = "data-last-gimmick";
const GIMMICK_COUNT_ATTR = "data-gimmick-count";

/** Records a reaction on the scene section (e2e): last gimmick + count (absent → 1). Writes the DOM directly: no React re-render. */
export function recordGimmickOn(el: HTMLElement | null, kind: SceneGimmickKind): void {
  if (el === null) return;
  const previous = Number(el.getAttribute(GIMMICK_COUNT_ATTR) ?? 0);
  el.setAttribute(LAST_GIMMICK_ATTR, kind);
  el.setAttribute(GIMMICK_COUNT_ATTR, String((Number.isFinite(previous) ? previous : 0) + 1));
}

/** One pine mesh the tap shake writes (clumps or snow caps). */
export interface PineShakeTarget {
  readonly mesh: RefObject<InstancedMesh | null>;
  readonly instances: readonly FoliageInstance[];
  readonly part: Pick<ScenePartSpec, "yOffset" | "yawOffsetRad">;
  readonly shake: FoliageShakeInput;
}

export interface PineShakeState {
  wasShaking: boolean;
}

/**
 * The pine tap shake (writeFoliageSwayAndShake with no sway). Idle and not shaking last frame → false, nothing written. Otherwise
 * writes every target (the frame after the last nudge writes the rest pose) and returns true while a pine still shakes.
 * Allocation-free.
 */
export function writePineShake(
  targets: readonly PineShakeTarget[],
  nowMs: number,
  reducedMotion: boolean,
  state: PineShakeState,
  scratch: FoliageSwayScratch,
): boolean {
  const first = targets[0];
  const active = first !== undefined && first.shake.pool.activeCount > 0;
  if (!active && !state.wasShaking) return false;
  let nudged = false;
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const mesh = t.mesh.current;
    if (!(mesh instanceof InstancedMesh)) continue;
    t.shake.nowMs = nowMs;
    t.shake.reducedMotion = reducedMotion;
    nudged = writeFoliageSwayAndShake(mesh, t.instances, t.part, 0, null, t.shake, scratch) || nudged; // every target is written (no short-circuit)
  }
  state.wasShaking = nudged;
  return nudged;
}
