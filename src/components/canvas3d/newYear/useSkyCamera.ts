"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Group } from "three";
import { NEW_YEAR_SKY_RIG } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE } from "@/config/events/newYear.sky.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import {
  beginSkyPanFlight,
  cancelSkyPanFlight,
  createSkyPanFlight,
  createSkyZoom,
  cutSkyPanFlight,
  cutSkyZoom,
  isSkyZoomMoving,
  releaseSkyZoom,
  type SkyPanFlightState,
  type SkyZoomState,
} from "@/core/camera/skyFindMy";
import { applySkyGrowth } from "@/core/camera/skyGrowth";
import { beginSkyFlight, skyRigBounds } from "@/core/camera/skyRig";
import { createTreeRiseState, cutTreeRise, type TreeRiseState } from "@/core/camera/treeGrowth";
import {
  applyTreeDrag,
  bandFocusDepth,
  clampTreeRigDepth,
  createTreeRigState,
  cutTreeRigTo,
  endTreeDrag,
  getTreeBandPose,
  treeBandWithHysteresis,
  type TreeRigBounds,
  type TreeRigPose,
  type TreeRigState,
} from "@/core/camera/treeRig";
import type { InteractionAction, InteractionMode } from "@/core/interaction";
import { getZonePagination } from "@/services/api/zonePagination";
import { useDeviceStore } from "@/store/useDeviceStore";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";

export interface UseSkyCameraArgs {
  readonly mode: InteractionMode | null;
  readonly sceneShown: boolean;
  /** Zones the sky renders (skyRigView). */
  readonly zoneCount: number;
  /** The zone the store follows (skyRigView). */
  readonly zone: number;
  /** null until the world store knows the current zone. */
  readonly currentZoneId: number | null;
  /** Stable: asks the demand-mode canvas for a frame. */
  readonly requestFrame: () => void;
  /** Stable: CSS px per world unit of the current framing. */
  readonly getZoom: () => number;
}

export interface SkyCameraControls {
  readonly getRig: () => TreeRigState;
  readonly getFlight: () => TreeRiseState;
  /** MFW-144: the sideways flight (Find My, the default send spot). */
  readonly getPanFlight: () => SkyPanFlightState;
  /** MFW-178: the Find My zoom. */
  readonly getSkyZoom: () => SkyZoomState;
  /** Stable: lets the Find My zoom go back to the normal view from where the camera is. No-op when it is not zoomed in. */
  readonly releaseZoom: () => void;
  /** Stable: moves the camera sideways to `panX` (a cut under reduced motion). */
  readonly panTo: (panX: number) => void;
  /** MFW-143: the sky rise after a zone-count growth (stepped by SkyCameraRig). */
  readonly getRise: () => TreeRiseState;
  /** MFW-143: the zone-anchored group the rise moves (attached by NewYearEnvironment). */
  readonly riseGroupRef: RefObject<Group | null>;
  readonly bounds: TreeRigBounds;
  /** Stable: the input separator's callback (vertical and horizontal drags move the camera in WORLD_EXPLORE). */
  readonly onAction: (a: InteractionAction) => void;
  /** Stable: reports the zone under the focus to the linear pagination. */
  readonly onZoneChange: (zone: number) => void;
}

const M = NEW_YEAR_SKY_RIG_METRICS;
const CFG = NEW_YEAR_SKY_RIG;

/**
 * MFW-137: the New Year sky camera state outside the canvas — the tree rig in PAN mode (no orbit), the flight clock, the
 * zone follow, the drag input and the b±2 stream radius. The frame loop (SkyCameraRig) steps and applies it; every rig write asks
 * for a frame (the canvas is on demand). Reduced motion makes every move an instant cut. No wheel / pinch zoom of its own: MFW-178's Find
 * My zoom is the only one, and a drag, a pinch or twist, a new zone (the navigator) and leaving WORLD_EXPLORE end it.
 */
export function useSkyCamera({ mode, sceneShown, zoneCount, zone, currentZoneId, requestFrame, getZoom }: UseSkyCameraArgs): SkyCameraControls {
  const [rig] = useState(() => createTreeRigState(bandFocusDepth(M, zoneCount, zone)));
  const [flight] = useState(createTreeRiseState);
  const [rise] = useState(createTreeRiseState);
  const [pan] = useState(createSkyPanFlight);
  const [skyZoom] = useState(createSkyZoom);
  const getRig = useCallback(() => rig, [rig]);
  const getFlight = useCallback(() => flight, [flight]);
  const getRise = useCallback(() => rise, [rise]);
  const getPanFlight = useCallback(() => pan, [pan]);
  const getSkyZoom = useCallback(() => skyZoom, [skyZoom]);
  const riseGroupRef = useRef<Group | null>(null);
  /** The display zone count of the last zone-follow run (NaN until the world is entered): the growth is measured from it. */
  const prevZoneCountRef = useRef(Number.NaN);
  /** The zone of the last zone-follow run: another one ends the Find My zoom. */
  const prevZoneRef = useRef(zone);
  const bounds = useMemo(() => skyRigBounds(M, zoneCount, NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE.width), [zoneCount]);
  const boundsRef = useRef(bounds);
  const exploring = mode === "WORLD_EXPLORE";
  const exploringRef = useRef(exploring);
  const knownZoneRef = useRef(false);

  // Latest values for the stable callbacks (first: the effects below read them in the same commit).
  useLayoutEffect(() => {
    boundsRef.current = bounds;
    exploringRef.current = exploring;
  }, [bounds, exploring]);

  // The b±2 window streams while the scene is shown (as the Christmas viewport does).
  useEffect(() => {
    if (!sceneShown) return;
    const pagination = getZonePagination();
    pagination.setStreamRadius(ZONE_STREAM_LOAD_RADIUS);
    return () => pagination.setStreamRadius(0);
  }, [sceneShown]);

  const flyTo = useCallback(
    (pose: TreeRigPose) => {
      if (useDeviceStore.getState().reducedMotion) {
        cutTreeRigTo(rig, pose);
        cutTreeRise(flight);
      } else {
        beginSkyFlight(rig, flight, pose);
      }
      requestFrame();
    },
    [rig, flight, requestFrame],
  );

  const releaseZoom = useCallback(() => {
    if (!releaseSkyZoom(skyZoom, rig)) return;
    // Still on the way to the star: stop there.
    cancelSkyPanFlight(pan);
    if (rig.phase === "FLIGHT") {
      cutTreeRigTo(rig, { yawRad: rig.yawRad, depth: rig.depth });
      cutTreeRise(flight);
    }
    requestFrame();
  }, [skyZoom, rig, pan, flight, requestFrame]);

  const panTo = useCallback(
    (panX: number) => {
      if (useDeviceStore.getState().reducedMotion) cutSkyPanFlight(rig, pan, panX);
      else beginSkyPanFlight(rig, pan, panX);
      requestFrame();
    },
    [rig, pan, requestFrame],
  );

  // MFW-178: the zoom lives in WORLD_EXPLORE only; the other modes have their own view (an instant cut, like the pose change).
  useLayoutEffect(() => {
    if (exploring) return;
    if (skyZoom.held) cancelSkyPanFlight(pan);
    cutSkyZoom(skyZoom, rig, boundsRef.current);
  }, [exploring, skyZoom, rig, pan]);

  // Zone follow: the first known zone is a cut; afterwards a growth applies the MFW-109 tree growth rule (applySkyGrowth: the newest viewer
  // stays on the newest zone, anyone else keeps their place below the top) and a store zone outside the hysteresis band of the
  // focus flies there.
  useLayoutEffect(() => {
    const prevZoneCount = prevZoneCountRef.current;
    prevZoneCountRef.current = currentZoneId === null ? Number.NaN : zoneCount;
    const zoneChanged = prevZoneRef.current !== zone;
    prevZoneRef.current = zone;
    if (currentZoneId === null) {
      knownZoneRef.current = false;
      cutSkyZoom(skyZoom, rig, bounds);
      cutTreeRise(rise);
      cutTreeRigTo(rig, { yawRad: rig.yawRad, depth: bandFocusDepth(M, zoneCount, zoneCount) });
      cutTreeRise(flight);
    } else if (!knownZoneRef.current) {
      knownZoneRef.current = true;
      cutTreeRigTo(rig, { yawRad: rig.yawRad, depth: bandFocusDepth(M, zoneCount, zone) });
      cutTreeRise(flight);
    } else {
      if (zoneChanged) releaseZoom();
      const { reducedMotion } = useDeviceStore.getState();
      const growth = applySkyGrowth(rig, rise, M, prevZoneCount, zoneCount, reducedMotion, skyZoom.held);
      if (growth.flyTo) flyTo(growth.flyTo);
      if (growth.followsNewest) getZonePagination().setCurrentStretch(zoneCount);
      // Zoomed in, the rig may sit outside the bounds; stepSkyZoom brings it back.
      if (!skyZoom.held && !isSkyZoomMoving(skyZoom)) clampTreeRigDepth(rig, bounds);
      const depth = rig.phase === "FLIGHT" ? rig.targetDepth : rig.depth;
      if (!growth.followsNewest && treeBandWithHysteresis(M, zoneCount, depth, zone, CFG.bandSwitchHysteresis) !== zone) {
        flyTo(getTreeBandPose(rig, M, zoneCount, zone));
      }
    }
    requestFrame();
  }, [zoneCount, zone, currentZoneId, bounds, rig, flight, rise, skyZoom, flyTo, releaseZoom, requestFrame]);

  const onAction = useCallback(
    (action: InteractionAction) => {
      if (!exploringRef.current) return;
      switch (action.type) {
        case "PAN_RIVER":
          releaseZoom();
          cancelSkyPanFlight(pan);
          applyTreeDrag(rig, action.deltaX, action.deltaY, getZoom(), action.time, boundsRef.current, CFG);
          requestFrame();
          break;
        case "PAN_END":
          // Read the store now: the separator keeps the first onAction it was created with.
          endTreeDrag(rig, action.time, boundsRef.current, useDeviceStore.getState().reducedMotion);
          requestFrame();
          break;
        case "PINCH_ZOOM":
        case "ROTATE_VIEW":
          releaseZoom();
          break;
        default:
          break;
      }
    },
    [rig, pan, getZoom, releaseZoom, requestFrame],
  );

  const onZoneChange = useCallback((z: number) => getZonePagination().setCurrentStretch(z), []);

  return { getRig, getFlight, getPanFlight, getSkyZoom, releaseZoom, panTo, getRise, riseGroupRef, bounds, onAction, onZoneChange };
}
