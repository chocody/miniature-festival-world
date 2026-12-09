import type { RefObject } from "react";
import { InstancedMesh, Object3D } from "three";
import type { SceneGimmickKind, SceneTargetKind } from "@/config/gimmicks.config";
import { ORNAMENT_DESIGN_IDS } from "@/config/ornamentDesigns.config";
import type { ScenePartSpec } from "@/config/scene.config";
import type { WorldXZ } from "@/core/coordinates";
import type { FoliageInstance } from "@/core/world/foliageSwayShear";
import { hasAnyTapProxyHit } from "../effects/riverHitPick";
import { isTapClick, tapPointInParentSpace, type TapClickLike } from "../effects/tapPoint";
import { writeFoliageSwayAndShake, type FoliageShakeInput, type FoliageSwayScratch } from "../foliageSway";
import { christmasOrnamentBatchName } from "./christmasOrnamentBatches";

/*
 * MFW-114: the plaza's tap plumbing. The handlers allocate nothing per call; the tap point stays in the 3D layer and is
 * never persisted or sent (invariant A).
 */

/** A plaza tap resolved to a reaction target: kind + layout index; `at` = the ground point in scene space (null for props). */
export type PlazaTapped = (kind: SceneTargetKind, index: number, at: WorldXZ | null) => void;

/** The R3F click fields the plaza handlers read (ThreeEvent<MouseEvent> fits). */
export interface PlazaClickEvent extends TapClickLike {
  readonly intersections?: unknown;
  stopPropagation(): void;
}

export interface ChristmasPlazaTapHandlers {
  /** The snow ground: an empty-ground tap launches the sky choice (firework / sky lantern) at the tap point. */
  readonly onGroundClick: (e: PlazaClickEvent) => void;
  /** Trunk, skirt, crown and star: a tap stops here, so the ground and the proxies behind the tree never get it. */
  readonly onTreeBodyClick: (e: PlazaClickEvent) => void;
}

/** Stable handlers for one `onTapped`. A drag never reacts; the ground defers to any tap proxy further along the ray. */
export function createPlazaTapHandlers(onTapped: PlazaTapped): ChristmasPlazaTapHandlers {
  return Object.freeze({
    onGroundClick(e: PlazaClickEvent): void {
      if (!isTapClick(e) || hasAnyTapProxyHit(e.intersections)) return;
      e.stopPropagation();
      onTapped("sky", 0, tapPointInParentSpace(e));
    },
    onTreeBodyClick(e: PlazaClickEvent): void {
      if (!isTapClick(e)) return;
      e.stopPropagation();
    },
  });
}

const ORNAMENT_BATCH_NAMES: ReadonlySet<string> = new Set(ORNAMENT_DESIGN_IDS.map((d) => christmasOrnamentBatchName(d)));

/**
 * True when an ornament batch is hit further along the ray than this proxy hit (`event.distance`): the ornament behind the proxy keeps
 * the tap (MFW-112 inspect never regresses). Non-array intersections or a non-finite distance → false.
 */
export function villageProxyDefers(event: { readonly distance?: unknown; readonly intersections?: unknown }): boolean {
  const own = event.distance;
  if (typeof own !== "number" || !Array.isArray(event.intersections)) return false;
  for (const entry of event.intersections as ReadonlyArray<{ object?: unknown; distance?: unknown } | null>) {
    const o = entry?.object;
    const d = entry?.distance;
    if (o instanceof Object3D && ORNAMENT_BATCH_NAMES.has(o.name) && typeof d === "number" && d > own) return true;
  }
  return false;
}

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
