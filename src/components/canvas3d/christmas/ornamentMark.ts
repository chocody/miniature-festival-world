import type { RefObject } from "react";
import { createBounceFrame, createMarkCueState, writeMarkCueAt } from "@/core/effects/gimmickCurves";
import type { OrnamentAssets } from "@/components/models/christmas/ornamentAssets";
import {
  resolveOrnamentMarkTarget,
  writeOrnamentInstanceScale,
  type ChristmasOrnamentBatches,
  type ChristmasOrnamentsInput,
  type OrnamentMarkTarget,
} from "./christmasOrnamentBatches";

/*
 * MFW-111: the Find My cue on one tree ornament — the existing krathong mark (KRATHONG_MARK_CUE: one GIMMICK_BOUNCE,
 * then its steady size-up) applied to ONE instance of its design batch, rewritten in place about the hang point. No ring, halo, mesh,
 * material or shader; no React and no useFrame: TreeCameraRig's one useFrame calls `tick` through ChristmasOrnaments' registration.
 * Scratch is created once per mark; the target is resolved off-frame (bind / setMarked). Render-time only, never persisted. (Only a
 * type is imported from React.)
 */

/** One frame of the mark: (performance.now(), the camera flight is running) → true while it still needs frames. */
export type OrnamentFrameTick = (nowMs: number, flying: boolean) => boolean;

export interface OrnamentMark {
  /** Marks creation `id` (null clears). Restarts the cue; a clear writes factor 1 to the previously marked instance. Not per frame. */
  setMarked(id: string | null, nowMs: number): void;
  /** After the batches were rewritten (or the assets / lod changed): re-resolve the target and re-write the current factor. Not per frame. */
  bind(batches: ChristmasOrnamentBatches, assets: OrnamentAssets, input: ChristmasOrnamentsInput): void;
  /** One frame. Returns true while the bounce runs (or while `flying`). Writes nothing once the cue is done and the steady factor is written. */
  tick(nowMs: number, flying: boolean, reducedMotion: boolean): boolean;
}

/** Scene prop: the Find My mark (ChristmasSceneViewport → ChristmasTreeScene → ChristmasOrnaments). */
export interface ChristmasOrnamentMarkProps {
  readonly markedId: string | null;
  /** Bumped on every Find My request: the cue restarts even for the same id. */
  readonly requestId: number;
  /** ChristmasOrnaments registers its tick here (null on unmount); TreeCameraRig calls it from its one useFrame. */
  readonly tickRef: RefObject<OrnamentFrameTick | null>;
}

export function createOrnamentMark(): OrnamentMark {
  const cue = createMarkCueState();
  const frame = createBounceFrame();
  let batches: ChristmasOrnamentBatches | null = null;
  let assets: OrnamentAssets | null = null;
  let input: ChristmasOrnamentsInput | null = null;
  let target: OrnamentMarkTarget | null = null;
  /** Factor last written to the target's instance; NaN = the instance must be (re)written on the next tick. */
  let written = Number.NaN;

  const resolve = () => {
    target =
      cue.markedId !== null && batches !== null && assets !== null && input !== null
        ? resolveOrnamentMarkTarget(assets, input, cue.markedId)
        : null;
    written = Number.NaN;
  };

  const write = (factor: number) => {
    if (target === null || batches === null || factor === written) return;
    writeOrnamentInstanceScale(batches, target, factor);
    written = factor;
  };

  return {
    setMarked(id, nowMs) {
      if (id !== cue.markedId && target !== null && batches !== null) {
        // The previously marked instance goes back to its unmarked size, once.
        writeOrnamentInstanceScale(batches, target, 1);
      }
      cue.markedId = id;
      cue.startedAtMs = nowMs;
      resolve();
    },
    bind(nextBatches, nextAssets, nextInput) {
      batches = nextBatches;
      assets = nextAssets;
      input = nextInput;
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
