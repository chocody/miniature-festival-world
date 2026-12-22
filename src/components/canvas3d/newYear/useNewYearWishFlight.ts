"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { cutTreeRigTo } from "@/core/camera/treeRig";
import { zoneStarPlacements } from "@/core/world/skyStars";
import type { WishFlightProps } from "@/core/world/wishFlight";
import { useWorldStore } from "@/store/useWorldStore";
import { flyToSkyStar, isSkyStarFlightRunning, type SkyStarFlightCamera } from "./skyStarFlight";

/*
 * MFW-176 (backlog 17-36): the flight to the wish a shooting star brings, as Find My flies but without its mark (that one means "yours").
 * FlowRoot picks the wish and opens the bubble; this side says when the camera got there. The Find My zoom is held all the way, and
 * whatever else takes the camera (a drag, the navigator, the midnight show) lets go of it: that is how a flight ends early.
 */

export interface UseNewYearWishFlightArgs extends SkyStarFlightCamera {
  readonly wish: WishFlightProps | undefined;
  readonly zoneCount: number;
  /** Stable: lets the Find My zoom go and stops a flight. */
  readonly releaseZoom: () => void;
}

export interface NewYearWishFlightControls {
  /** Stable: the visitor takes the camera; also while the wish is still being looked for. */
  readonly cancel: () => void;
  /** Stable: the star was tapped; a sky still coasting from a drag stops, or it would count as moving on. */
  readonly settle: () => void;
  /** Stable, once per frame: true while the camera is on its way. */
  readonly tick: () => boolean;
}

export function useNewYearWishFlight({
  wish,
  zoneCount,
  releaseZoom,
  getRig,
  getFlight,
  getPanFlight,
  getSkyZoom,
  requestFrame,
}: UseNewYearWishFlightArgs): NewYearWishFlightControls {
  const wishRef = useRef(wish);
  const zoneCountRef = useRef(zoneCount);
  useLayoutEffect(() => {
    wishRef.current = wish;
    zoneCountRef.current = zoneCount;
  }, [wish, zoneCount]);
  /** The flight the camera is on, by its seq. */
  const leadingRef = useRef<number | null>(null);
  const camera = useMemo<SkyStarFlightCamera>(
    () => ({ getRig, getFlight, getPanFlight, getSkyZoom, requestFrame }),
    [getRig, getFlight, getPanFlight, getSkyZoom, requestFrame],
  );
  const flight = wish?.flight ?? null;

  const cancel = useCallback(() => {
    leadingRef.current = null;
    wishRef.current?.onCancel();
  }, []);

  // Find My flies to another star (declared before the flight: it must not end that one).
  const focusRequestId = useWorldStore((s) => s.focusRequestId);
  const seenRequestRef = useRef(focusRequestId);
  useEffect(() => {
    if (seenRequestRef.current === focusRequestId) return;
    seenRequestRef.current = focusRequestId;
    cancel();
  }, [focusRequestId, cancel]);

  useEffect(() => {
    if (flight === null) return;
    const items = useWorldStore.getState().streamedZoneItems[flight.zoneId] ?? [];
    const star = zoneStarPlacements(NEW_YEAR_SKY, flight.zoneId, items).find((p) => p.id === flight.id);
    if (star === undefined) {
      cancel();
      return;
    }
    flyToSkyStar(camera, zoneCountRef.current, star);
    leadingRef.current = flight.seq;
    return () => {
      // Still on its way: taken back (the button, or the visitor opened another star).
      if (leadingRef.current !== flight.seq) return;
      leadingRef.current = null;
      releaseZoom();
    };
  }, [flight, camera, cancel, releaseZoom]);

  const settle = useCallback(() => {
    const rig = getRig();
    if (rig.phase === "COAST") cutTreeRigTo(rig, { yawRad: rig.yawRad, depth: rig.depth });
  }, [getRig]);

  const tick = useCallback(() => {
    const seq = leadingRef.current;
    if (seq === null) return false;
    if (!getSkyZoom().held) {
      cancel();
      return false;
    }
    if (isSkyStarFlightRunning(camera)) return true;
    leadingRef.current = null;
    wishRef.current?.onArrive(seq);
    return false;
  }, [camera, getSkyZoom, cancel]);

  return useMemo(() => ({ cancel, settle, tick }), [cancel, settle, tick]);
}
