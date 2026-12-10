import type { RefObject } from "react";
import { SKY_STAR_WORLD_SCALE } from "@/config/events/newYear.stars.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import { createBounceFrame, createMarkCueState, writeMarkCueAt } from "@/core/effects/gimmickCurves";
import type { SkyStarPlan } from "@/core/world/skyStars";
import type { NewYearStarBatches } from "./newYearStarBatches";

/*
 * MFW-144: the Find My cue on one wish star — the existing krathong mark (KRATHONG_MARK_CUE: one GIMMICK_BOUNCE, then its steady
 * size-up; open question 40) applied to ONE instance of its design batch by rewriting the scale diagonal in place. No ring, halo,
 * mesh, material or shader; no React and no frame hook: SkyCameraRig's one frame loop runs `tick` through the viewport's onSceneFrame,
 * after the twinkle (which rewrites every diagonal), so the mark wins. Scratch is created once per mark; the target is resolved
 * off-frame (bind / setMarked). Render-time only, never persisted. Mirrors christmas/ornamentMark.ts without importing it.
 */

/** One frame of the mark → true while it still needs frames. */
export type NewYearStarMarkTick = () => boolean;

/** Scene context: the Find My mark (NewYearSceneViewport → NewYearStars → NewYearStarMark). */
export interface NewYearStarMarkProps {
  readonly markedId: string | null;
  /** Bumped on every Find My request: the cue restarts even for the same id. */
  readonly requestId: number;
  /** NewYearStarMark registers its tick here (null on unmount); the viewport's onSceneFrame calls it. */
  readonly tickRef: RefObject<NewYearStarMarkTick | null>;
  /** True while the camera is flying (the cue is held at its start until it arrives). */
  readonly isFlying: () => boolean;
}

export interface StarMarkTarget {
  readonly design: StarDesignId;
  readonly index: number;
  readonly id: string;
}

/** Registers `tick` in `ref` (the viewport's onSceneFrame calls it); the returned cleanup clears the ref only if it still holds this tick. */
export function registerStarMarkTick(ref: RefObject<NewYearStarMarkTick | null>, tick: NewYearStarMarkTick): () => void {
  ref.current = tick;
  return () => {
    if (ref.current === tick) ref.current = null;
  };
}

export const STAR_MARK_CLOCK: () => number = () => performance.now();

const MATRIX_FLOATS = 16;

/** The design and instance index of star `id` in `plan` (index-aligned with the batches after applyNewYearStars); null when not drawn. Off-frame only. */
export function resolveStarMarkTarget(plan: SkyStarPlan, id: string): StarMarkTarget | null {
  for (const d of STAR_DESIGN_IDS) {
    const list = plan.byDesign[d];
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return { design: d, index: i, id };
    }
  }
  return null;
}

/**
 * Sets the scale diagonal of the target instance to SKY_STAR_WORLD_SCALE × factor. Returns false (writing nothing) when the index is
 * out of range, the instance holds another id, or the diagonal already equals the value (needsUpdate untouched). Never touches the translation.
 */
export function writeStarInstanceScale(b: NewYearStarBatches, t: StarMarkTarget, factor: number): boolean {
  const mesh = b.meshes[t.design];
  if (!(t.index >= 0 && t.index < mesh.count) || b.creationIds[t.design][t.index] !== t.id) return false;
  const s = Math.fround(SKY_STAR_WORLD_SCALE * factor);
  const array = mesh.instanceMatrix.array as Float32Array;
  const o = t.index * MATRIX_FLOATS;
  if (array[o] === s && array[o + 5] === s && array[o + 10] === s) return false;
  array[o] = s;
  array[o + 5] = s;
  array[o + 10] = s;
  mesh.instanceMatrix.needsUpdate = true;
  return true;
}

export interface StarMark {
  /** Marks star `id` (null clears). Restarts the cue; a change writes factor 1 to the previously marked instance. Not per frame. */
  setMarked(id: string | null, nowMs: number): void;
  /** After the batches were rewritten: re-resolve the target. Not per frame. */
  bind(batches: NewYearStarBatches, plan: SkyStarPlan): void;
  /** One frame. Returns true while the bounce runs (or while `flying`). */
  tick(nowMs: number, flying: boolean, reducedMotion: boolean): boolean;
}

export function createStarMark(): StarMark {
  const cue = createMarkCueState();
  const frame = createBounceFrame();
  let batches: NewYearStarBatches | null = null;
  let plan: SkyStarPlan | null = null;
  let target: StarMarkTarget | null = null;

  const resolve = () => {
    target = cue.markedId !== null && plan !== null ? resolveStarMarkTarget(plan, cue.markedId) : null;
  };

  const write = (factor: number) => {
    if (target !== null && batches !== null) writeStarInstanceScale(batches, target, factor);
  };

  return {
    setMarked(id, nowMs) {
      if (id !== cue.markedId && target !== null && batches !== null) writeStarInstanceScale(batches, target, 1);
      cue.markedId = id;
      cue.startedAtMs = nowMs;
      resolve();
    },
    bind(nextBatches, nextPlan) {
      batches = nextBatches;
      plan = nextPlan;
      resolve();
    },
    tick(nowMs, flying, reducedMotion) {
      if (target === null) return false;
      if (reducedMotion) {
        // Invariant F: the steady size-up at once, no bounce.
        write(writeMarkCueAt(0, true, frame).scale);
        return false;
      }
      if (flying) {
        // Hold the cue at its start until the camera arrives (age 0 of the bounce is exactly the steady scale).
        cue.startedAtMs = nowMs;
        write(writeMarkCueAt(0, false, frame).scale);
        return true;
      }
      write(writeMarkCueAt(nowMs - cue.startedAtMs, false, frame).scale);
      return !frame.done;
    },
  };
}
