"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef, type RefObject } from "react";
import { OrthographicCamera, type Camera, type Group, type InstancedMesh } from "three";
import { NEW_YEAR_FIND_MY_VIEW, NEW_YEAR_SKY_FLIGHT, NEW_YEAR_SKY_RIG, NEW_YEAR_SKY_RISE } from "@/config/events/newYear.camera.config";
import {
  skyZoomFactor,
  skyZoomWeight,
  stepSkyPanFlight,
  stepSkyZoom,
  type SkyPanFlightState,
  type SkyZoomState,
} from "@/core/camera/skyFindMy";
import { stepSkyFlight } from "@/core/camera/skyRig";
import { cutTreeRise, stepTreeRise, treeRiseCameraTopY, type TreeRiseState } from "@/core/camera/treeGrowth";
import { applyTreeRigPose, stepTreeRig, treeBandWithHysteresis, treeTopY, type TreeRigBounds, type TreeRigState } from "@/core/camera/treeRig";
import { MS_PER_SECOND } from "@/core/coordinates/splineConstants";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
import { scaleNewYearBackgroundStars } from "./newYearEnvironmentMeshes";

export interface SkyCameraRigProps {
  /** Stable callback (the rig outlives a tier-change Canvas re-creation). */
  readonly getRig: () => TreeRigState;
  readonly getFlight: () => TreeRiseState;
  /** MFW-144: the Find My pan flight (stepped here, in the one frame loop). */
  readonly getPanFlight?: () => SkyPanFlightState;
  /** MFW-178: the Find My zoom (stepped here) and the framed zoom it multiplies. Without them the zoom is never written here. */
  readonly getSkyZoom?: () => SkyZoomState;
  readonly getFramedZoom?: () => number;
  /** MFW-178: the small background stars, which keep their size on screen while the camera zooms. */
  readonly backgroundStarsRef?: RefObject<InstancedMesh | null>;
  readonly bounds: TreeRigBounds;
  readonly zoneCount: number;
  /** The zone the store follows. */
  readonly zone: number;
  /** False in CUSTOMIZE: the HERO pose owns the camera. */
  readonly active: boolean;
  /** False until the world store knows the current zone: no zone is reported before. */
  readonly reportZones: boolean;
  /** Stable callback: fired once per zone change of the focus (with hysteresis). */
  readonly onZoneChange: (zone: number) => void;
  readonly reducedMotion: boolean;
  /**
   * MFW-149: the plaza effects ride this one frame loop. Called first on every frame (also while inactive, so effects finish in
   * CUSTOMIZE); true = an effect still runs (the frame requests another).
   */
  readonly onFrame?: () => boolean;
  /** MFW-179: called right after the camera has been placed (stable); `topY` is the top of the sky. */
  readonly onCamera?: (camera: Camera, topY: number) => void;
  /** MFW-143: the sky rise (stable; stepped by this frame loop). Without it the sky never rises. */
  readonly getRise?: () => TreeRiseState;
  /** MFW-143: the zone-anchored group whose Y is the rise offset. */
  readonly riseGroupRef?: RefObject<Group | null>;
}

const M = NEW_YEAR_SKY_RIG_METRICS;
const CFG = NEW_YEAR_SKY_RIG;
/** World Y on the sky plane per view-plane unit. */
const SKY_Y_PER_VIEW_Y = 1 / Math.cos((CFG.elevationDeg * Math.PI) / 180);

/**
 * MFW-137: the one writer of the New Year sky camera pose and the canvas's only useFrame. The flight (the tree-rise integrator as clock) and
 * the COAST step per frame; every frame applies the rig to the camera and reports the zone under the focus. No allocation per frame.
 * MFW-149: every frame first runs `onFrame` (the plaza effects tick), also while inactive.
 * MFW-178: the Find My zoom steps after the flights; it writes the camera zoom and lowers the star below the middle of the view.
 * MFW-143: then the sky rise (a growth of the zone count) steps, also while inactive, and moves the rise group; the camera top includes the rise.
 */
export function SkyCameraRig({
  getRig,
  getFlight,
  getPanFlight,
  getSkyZoom,
  getFramedZoom,
  backgroundStarsRef,
  bounds,
  zoneCount,
  zone,
  active,
  reportZones,
  onZoneChange,
  reducedMotion,
  onFrame,
  onCamera,
  getRise,
  riseGroupRef,
}: SkyCameraRigProps): null {
  /** Last zone reported to onZoneChange (no repeat while the store catches up). */
  const firedZone = useRef<number | null>(null);
  // A zone change from the store is reported again even when it came while the rig was in FLIGHT.
  useLayoutEffect(() => {
    firedZone.current = null;
  }, [zone, zoneCount]);

  /** The last offset written to the rise group (the frame never reads group.position). */
  const appliedRiseY = useRef(0);

  useFrame((state, deltaSeconds) => {
    if (onFrame?.()) state.invalidate();
    const dtMs = deltaSeconds * MS_PER_SECOND;
    const rise = getRise?.();
    if (rise !== undefined && stepTreeRise(rise, dtMs, reducedMotion, NEW_YEAR_SKY_RISE)) state.invalidate();
    const offset = rise?.offset ?? 0;
    const group = riseGroupRef?.current;
    if (group && offset !== appliedRiseY.current) {
      group.position.setY(offset);
      appliedRiseY.current = offset;
    }
    if (!active) return;
    const rig = getRig();
    const flight = getFlight();
    if (rig.stopFlightRequested) {
      rig.stopFlightRequested = false;
      cutTreeRise(flight);
    }
    let moving = false;
    if (rig.phase === "FLIGHT") moving = stepSkyFlight(rig, flight, dtMs, reducedMotion, NEW_YEAR_SKY_FLIGHT);
    else if (rig.phase === "COAST") moving = stepTreeRig(rig, dtMs, bounds, CFG);
    const panFlight = getPanFlight?.();
    if (panFlight !== undefined && stepSkyPanFlight(rig, panFlight, dtMs, reducedMotion, NEW_YEAR_SKY_FLIGHT)) moving = true;
    const skyTopY = rise === undefined ? treeTopY(M, zoneCount) : treeRiseCameraTopY(M, zoneCount, rise);
    let topY = skyTopY;
    const skyZoom = getSkyZoom?.();
    if (skyZoom !== undefined && getFramedZoom !== undefined && state.camera instanceof OrthographicCamera) {
      if (stepSkyZoom(skyZoom, rig, panFlight?.active ?? false, bounds, dtMs, reducedMotion, NEW_YEAR_SKY_FLIGHT)) moving = true;
      const factor = skyZoomFactor(skyZoom);
      if (backgroundStarsRef?.current) scaleNewYearBackgroundStars(backgroundStarsRef.current, 1 / factor);
      const zoom = getFramedZoom() * factor;
      if (state.camera.zoom !== zoom) {
        state.camera.zoom = zoom;
        state.camera.updateProjectionMatrix();
      }
      topY += ((skyZoomWeight(skyZoom) * NEW_YEAR_FIND_MY_VIEW.drop * state.size.height) / zoom) * SKY_Y_PER_VIEW_Y;
    }
    applyTreeRigPose(rig, CFG, topY, state.camera);
    onCamera?.(state.camera, skyTopY);

    if (reportZones && rig.phase !== "FLIGHT") {
      const s = treeBandWithHysteresis(M, zoneCount, rig.depth, zone, CFG.bandSwitchHysteresis);
      if (s !== zone && s !== firedZone.current) {
        firedZone.current = s;
        onZoneChange(s);
      } else if (s === zone) {
        firedZone.current = null;
      }
    }
    if (moving) state.invalidate();
  });

  return null;
}
