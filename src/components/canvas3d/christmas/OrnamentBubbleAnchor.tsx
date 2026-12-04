"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type RefObject } from "react";
import { Vector3 } from "three";
import { WISH_BUBBLE_LIFT_WORLD, WISH_BUBBLE_MIN_MOVE_PX } from "@/config/inspect.config";
import { ORNAMENT_DESIGN_IDS, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import { isInsideViewport, shouldMoveBubble, type MutablePoint } from "../wishBubbleProjection";
import type { ChristmasOrnamentBatches } from "./christmasOrnamentBatches";
import { projectOrnamentAnchor } from "./ornamentBubbleProjection";
import { locateOrnamentInstance, writeOrnamentPoint } from "./ornamentInspect";

export interface OrnamentBubbleAnchorProps {
  readonly batches: Pick<ChristmasOrnamentBatches, "meshes" | "creationIds">;
  readonly bubbleId: string;
  /** The bubble's outer element: only this component writes its style.transform / style.visibility. */
  readonly bubbleRef: RefObject<HTMLDivElement | null>;
}

interface AnchorScratch {
  readonly point: Vector3;
  readonly px: MutablePoint;
  readonly lastStore: MutablePoint;
  /** Cached instance of `bubbleId`; relocated when the batches' instance buffers changed. */
  design: OrnamentDesignId | null;
  index: number;
  stamp: number;
  located: boolean;
}

/**
 * MFW-112: moves the DOM wish bubble over the tapped ornament. The point is the instance matrix translation the batch already derived
 * from the stored coord (invariants A, B), lifted by WISH_BUBBLE_LIFT_WORLD; nothing is stored or sent. One frame callback, mounted only
 * while a bubble is open; no per-frame allocation. The scene runs frameloop="demand": the camera rig and resizes drive later frames.
 */
export function OrnamentBubbleAnchor({ batches, bubbleId, bubbleRef }: OrnamentBubbleAnchorProps): null {
  const invalidate = useThree((s) => s.invalidate);
  const scratch = useRef<AnchorScratch | null>(null);
  if (scratch.current === null) {
    scratch.current = { point: new Vector3(), px: { x: 0, y: 0 }, lastStore: { x: 0, y: 0 }, design: null, index: -1, stamp: -1, located: false };
  }
  const lastRef = useRef<MutablePoint | null>(null);
  const lastElRef = useRef<HTMLDivElement | null>(null);

  // A new bubble id: forget the cached instance; draw once now and once after the DOM bubble (another React root) set its ref.
  useEffect(() => {
    const sc = scratch.current;
    if (sc !== null) sc.located = false;
    lastRef.current = null;
    invalidate();
    const raf = requestAnimationFrame(() => invalidate());
    return () => cancelAnimationFrame(raf);
  }, [bubbleId, invalidate]);

  useFrame((state) => {
    const el = bubbleRef.current;
    const sc = scratch.current;
    if (el === null || sc === null) return;
    if (lastElRef.current !== el) {
      // Another bubble element mounted hidden (re-tap): forget the old position so the first frame writes it.
      lastElRef.current = el;
      lastRef.current = null;
    }
    let stamp = 0;
    for (const d of ORNAMENT_DESIGN_IDS) stamp += batches.meshes[d].instanceMatrix.version;
    if (!sc.located || stamp !== sc.stamp) {
      const found = locateOrnamentInstance(batches.creationIds, bubbleId);
      sc.design = found === null ? null : found.design;
      sc.index = found === null ? -1 : found.index;
      sc.stamp = stamp;
      sc.located = true;
    }
    if (sc.design === null) {
      el.style.visibility = "hidden";
      lastRef.current = null;
      return;
    }
    writeOrnamentPoint(batches.meshes[sc.design].instanceMatrix.array, sc.index, sc.point);
    projectOrnamentAnchor(sc.point, WISH_BUBBLE_LIFT_WORLD, state.camera, state.size, sc.px);
    if (!isInsideViewport(sc.px, state.size)) {
      el.style.visibility = "hidden";
      lastRef.current = null;
      return;
    }
    if (shouldMoveBubble(lastRef.current, sc.px, WISH_BUBBLE_MIN_MOVE_PX)) {
      el.style.transform = `translate3d(${sc.px.x}px, ${sc.px.y}px, 0)`;
      el.style.visibility = "visible";
      sc.lastStore.x = sc.px.x;
      sc.lastStore.y = sc.px.y;
      lastRef.current = sc.lastStore;
    }
  });

  return null;
}
