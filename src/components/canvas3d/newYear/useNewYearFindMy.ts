"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { NEW_YEAR_FIND_MY_VIEW } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import {
  beginSkyPanFlight,
  beginSkyZoom,
  cutSkyPanFlight,
  isSkyZoomMoving,
  skyFindMyPose,
  type SkyPanFlightState,
  type SkyZoomState,
} from "@/core/camera/skyFindMy";
import { beginSkyFlight } from "@/core/camera/skyRig";
import { cutTreeRise, type TreeRiseState } from "@/core/camera/treeGrowth";
import { cutTreeRigTo, type TreeRigState } from "@/core/camera/treeRig";
import type { InteractionMode } from "@/core/interaction";
import { zoneStarPlacements } from "@/core/world/skyStars";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";

/*
 * MFW-144: Find My in the New Year sky. findMyCreation (shared) loads the star's zone, then sets focusedCreationId and bumps
 * focusRequestId; the zone follow (useSkyCamera) already travels there. This hook adds the pan to the star's u (a second flight on
 * the tree-rise integrator, stepped in SkyCameraRig) and exposes the mark. It only reads the world store; it never writes a store and
 * never opens the wish bubble or popup. The pose is derived from the stored coord of the drawn star (A, B); nothing is persisted.
 * MFW-178: it also zooms in until the star's design is easy to see; useSkyCamera owns that zoom and ends it.
 */

export interface UseNewYearFindMyArgs {
  readonly mode: InteractionMode | null;
  readonly sceneShown: boolean;
  readonly zoneCount: number;
  readonly getRig: () => TreeRigState;
  readonly getFlight: () => TreeRiseState;
  readonly getPanFlight: () => SkyPanFlightState;
  readonly getSkyZoom: () => SkyZoomState;
  /** Stable: asks the demand-mode canvas for a frame. */
  readonly requestFrame: () => void;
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

  const isFlying = useCallback(() => {
    const zoom = getSkyZoom();
    return getRig().phase === "FLIGHT" || getPanFlight().active || (zoom.held && isSkyZoomMoving(zoom));
  }, [getRig, getPanFlight, getSkyZoom]);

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
      const pose = skyFindMyPose(NEW_YEAR_SKY_RIG_METRICS, NEW_YEAR_SKY, zoneCountRef.current, item.zoneId, placement.coord);
      const rig = getRig();
      const flight = getFlight();
      const pan = getPanFlight();
      const { reducedMotion } = useDeviceStore.getState();
      if (reducedMotion) {
        cutTreeRigTo(rig, { yawRad: rig.yawRad, depth: pose.depth });
        cutTreeRise(flight);
        cutSkyPanFlight(rig, pan, pose.panX);
      } else {
        beginSkyFlight(rig, flight, { yawRad: rig.yawRad, depth: pose.depth });
        beginSkyPanFlight(rig, pan, pose.panX);
      }
      beginSkyZoom(getSkyZoom(), NEW_YEAR_FIND_MY_VIEW.zoom / placement.size, reducedMotion);
      requestFrame();
      return;
    }
  }, [focusRequestId, focusedCreationId, active, getRig, getFlight, getPanFlight, getSkyZoom, requestFrame]);

  return {
    markedId: active ? focusedCreationId : null,
    requestId: focusRequestId,
    isFlying,
  };
}
