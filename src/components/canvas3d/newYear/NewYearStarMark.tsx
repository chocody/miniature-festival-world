"use client";

import { useThree } from "@react-three/fiber";
import { createContext, useContext, useLayoutEffect, useMemo, useRef } from "react";
import type { SkyStarPlan } from "@/core/world/skyStars";
import { useDeviceStore } from "@/store/useDeviceStore";
import type { NewYearStarBatches } from "./newYearStarBatches";
import { createStarMark, registerStarMarkTick, STAR_MARK_CLOCK, type NewYearStarMarkProps } from "./starMark";

/*
 * MFW-144: binds the Find My star mark (starMark.ts) to the drawn star batches. The viewport provides the mark data through this
 * context (so NewYearStars' props and element do not change); a null context registers nothing. Renders nothing and has no
 * frame hook: the viewport's onSceneFrame calls the registered tick from SkyCameraRig's one frame loop. Render-time only (A, B).
 */

export const NewYearStarMarkContext = createContext<NewYearStarMarkProps | null>(null);

export interface NewYearStarMarkViewProps {
  readonly batches: NewYearStarBatches;
  readonly plan: SkyStarPlan;
  /** Cue clock (ms); default performance.now. */
  readonly now?: () => number;
}

export function NewYearStarMark({ batches, plan, now = STAR_MARK_CLOCK }: NewYearStarMarkViewProps): null {
  const props = useContext(NewYearStarMarkContext);
  const invalidate = useThree((s) => s.invalidate);
  const mark = useMemo(() => createStarMark(), []);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const reducedMotionRef = useRef(reducedMotion);
  const registered = props !== null;
  const markedId = props?.markedId ?? null;
  const requestId = props?.requestId ?? 0;
  const tickRef = props?.tickRef ?? null;
  const isFlying = props?.isFlying ?? null;

  useLayoutEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  // A new plan or batch set: re-resolve the target from the plan (index-aligned with the batches once NewYearStars' apply effect has run;
  // that effect also asks for a frame, whose tick rewrites the mark over the rest scale).
  useLayoutEffect(() => {
    if (!registered) return;
    mark.bind(batches, plan);
    invalidate();
  }, [mark, batches, plan, registered, invalidate]);

  useLayoutEffect(() => {
    if (!registered) return;
    mark.setMarked(markedId, now());
    invalidate();
  }, [mark, markedId, requestId, registered, invalidate, now]);

  useLayoutEffect(() => {
    if (tickRef === null || isFlying === null) return;
    const tick = () => mark.tick(now(), isFlying(), reducedMotionRef.current);
    return registerStarMarkTick(tickRef, tick);
  }, [mark, tickRef, isFlying, now]);

  return null;
}
