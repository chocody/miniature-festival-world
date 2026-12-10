"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type JSX, type RefObject } from "react";
import { NEW_YEAR_SKY, SKY_STAR_HIT_RADIUS } from "@/config/events/newYear.sky.config";
import { skyStarTapRect } from "@/core/world/skyStarInspect";
import type { SkyStarPlan } from "@/core/world/skyStars";
import type { NewYearStarBatches } from "./newYearStarBatches";
import {
  createStarBubbleScratch,
  createStarTapHandler,
  createStarTapPlaneAssets,
  NEW_YEAR_STAR_TAP_PLANE_NAME,
  resetStarBubbleScratch,
  writeStarBubble,
  type NewYearStarInspectProps,
  type StarBubbleScratch,
  type StarBubbleTick,
} from "./starInspect";

/*
 * MFW-145 (story 17-20): the star tap pick and the bubble anchor. One invisible plane over the drawn zones takes the click (the
 * nearest drawn star within SKY_STAR_HIT_RADIUS is the tapped one); the bubble tick is handed to the stars' tick, which SkyCameraRig
 * runs (the canvas keeps one frame loop: this component registers no frame hook). Nothing is stored or sent (invariants A, C).
 */

export interface NewYearStarInspectViewProps {
  readonly batches: NewYearStarBatches;
  readonly plan: SkyStarPlan;
  readonly zoneCount: number;
  readonly inspect: NewYearStarInspectProps;
  readonly bubbleTickRef: RefObject<StarBubbleTick | null>;
}

export function NewYearStarInspect({ batches, plan, zoneCount, inspect, bubbleTickRef }: NewYearStarInspectViewProps): JSX.Element | null {
  const get = useThree((s) => s.get);
  const invalidate = useThree((s) => s.invalidate);
  const { onStarTapped, bubbleId, bubbleRef } = inspect;

  const assets = useMemo(() => createStarTapPlaneAssets(), []);
  useEffect(() => () => assets.dispose(), [assets]);

  const plane = useMemo(() => {
    const rect = skyStarTapRect(NEW_YEAR_SKY, zoneCount, plan.zones, SKY_STAR_HIT_RADIUS);
    if (rect === null) return null;
    return {
      position: [rect.x, rect.y, rect.z] as [number, number, number],
      scale: [rect.width, rect.height, 1] as [number, number, number],
    };
  }, [zoneCount, plan.zones]);
  const onClick = useMemo(
    () => createStarTapHandler(NEW_YEAR_SKY, zoneCount, plan, SKY_STAR_HIT_RADIUS, onStarTapped),
    [zoneCount, plan, onStarTapped],
  );

  const scratch = useRef<StarBubbleScratch | null>(null);
  if (scratch.current === null) scratch.current = createStarBubbleScratch();

  useLayoutEffect(() => {
    if (bubbleId === null) {
      bubbleTickRef.current = null;
      return;
    }
    const sc = scratch.current;
    if (sc === null) return;
    resetStarBubbleScratch(sc);
    const tick: StarBubbleTick = () => {
      const el = bubbleRef.current;
      if (!el) return false;
      const s = get();
      return writeStarBubble(sc, batches, bubbleId, el, s.camera, s.size);
    };
    bubbleTickRef.current = tick;
    // The DOM bubble mounts in the other React root: draw now and once more after it set its ref (MFW-112).
    invalidate();
    const raf = requestAnimationFrame(() => invalidate());
    return () => {
      cancelAnimationFrame(raf);
      if (bubbleTickRef.current === tick) bubbleTickRef.current = null;
    };
  }, [bubbleId, bubbleRef, batches, get, invalidate, bubbleTickRef]);

  if (plan.total === 0 || plane === null) return null;
  return (
    <mesh
      name={NEW_YEAR_STAR_TAP_PLANE_NAME}
      geometry={assets.geometry}
      material={assets.material}
      visible={false}
      position={plane.position}
      scale={plane.scale}
      onClick={onClick}
    />
  );
}
