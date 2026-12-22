"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import type { InteractionMode } from "@/core/interaction";
import { zoneStarPlacements } from "@/core/world/skyStars";
import { useWorldStore } from "@/store/useWorldStore";
import { flyToSkyStar, isSkyStarFlightRunning, type SkyStarFlightCamera } from "./skyStarFlight";

/*
 * MFW-144: Find My in the New Year sky. findMyCreation (shared) loads the star's zone, then sets focusedCreationId and bumps
 * focusRequestId; the zone follow (useSkyCamera) already travels there. This hook adds the pan to the star's u (a second flight on
 * the tree-rise integrator, stepped in SkyCameraRig) and exposes the mark. It only reads the world store; it never writes a store and
 * never opens the wish bubble or popup. The pose is derived from the stored coord of the drawn star (A, B); nothing is persisted.
 * MFW-178: it also zooms in until the star's design is easy to see; useSkyCamera owns that zoom and ends it.
 */

export interface UseNewYearFindMyArgs extends SkyStarFlightCamera {
  readonly mode: InteractionMode | null;
  readonly sceneShown: boolean;
  readonly zoneCount: number;
}

export interface NewYearFindMyControls {
  readonly markedId: string | null;
  readonly requestId: number;
  /** True while the camera is on its way to the star: the rig in FLIGHT, the pan flight or the zoom in. */
  readonly isFlying: () => boolean;
}

export function useNewYearFindMy({
  mode,
  sceneShown,
  zoneCount,
  getRig,
  getFlight,
  getPanFlight,
  getSkyZoom,
  requestFrame,
}: UseNewYearFindMyArgs): NewYearFindMyControls {
  const focusedCreationId = useWorldStore((s) => s.focusedCreationId);
  const focusRequestId = useWorldStore((s) => s.focusRequestId);
  const zoneCountRef = useRef(zoneCount);
  useLayoutEffect(() => {
    zoneCountRef.current = zoneCount;
  }, [zoneCount]);
  // The seen request starts at mount: a remount never flies.
  const seenRequestIdRef = useRef(focusRequestId);
  const active = mode === "WORLD_EXPLORE" && sceneShown;

  const camera = useMemo<SkyStarFlightCamera>(
    () => ({ getRig, getFlight, getPanFlight, getSkyZoom, requestFrame }),
    [getRig, getFlight, getPanFlight, getSkyZoom, requestFrame],
  );
  const isFlying = useCallback(() => isSkyStarFlightRunning(camera), [camera]);

  useEffect(() => {
    if (seenRequestIdRef.current === focusRequestId) return;
    seenRequestIdRef.current = focusRequestId;
    if (!active || focusedCreationId === null) return;
    const { zoneItems, streamedZoneItems } = useWorldStore.getState();
    for (const list of [zoneItems, ...Object.values(streamedZoneItems)]) {
      const item = list.find((x) => x.id === focusedCreationId);
      if (!item) continue;
      const placement = zoneStarPlacements(NEW_YEAR_SKY, item.zoneId, list).find((p) => p.id === focusedCreationId);
      if (!placement) return;
      flyToSkyStar(camera, zoneCountRef.current, placement);
      return;
    }
  }, [focusRequestId, focusedCreationId, active, camera]);

  return {
    markedId: active ? focusedCreationId : null,
    requestId: focusRequestId,
    isFlying,
  };
}
