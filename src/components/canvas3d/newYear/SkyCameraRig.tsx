"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { Group } from "three";
import { NEW_YEAR_SKY_FLIGHT, NEW_YEAR_SKY_RIG, NEW_YEAR_SKY_RISE } from "@/config/events/newYear.camera.config";
import { stepSkyPanFlight, type SkyPanFlightState } from "@/core/camera/skyFindMy";
import { stepSkyFlight } from "@/core/camera/skyRig";
import { cutTreeRise, stepTreeRise, treeRiseCameraTopY, type TreeRiseState } from "@/core/camera/treeGrowth";
import { applyTreeRigPose, stepTreeRig, treeBandWithHysteresis, treeTopY, type TreeRigBounds, type TreeRigState } from "@/core/camera/treeRig";
import { MS_PER_SECOND } from "@/core/coordinates/splineConstants";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";

export interface SkyCameraRigProps {
  /** Stable callback (the rig outlives a tier-change Canvas re-creation). */
  readonly getRig: () => TreeRigState;
  readonly getFlight: () => TreeRiseState;
  /** MFW-144: the Find My pan flight (stepped here, in the one frame loop). */
  readonly getPanFlight?: () => SkyPanFlightState;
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
  /** MFW-143: the sky rise (stable; stepped by this frame loop). Without it the sky never rises. */
  readonly getRise?: () => TreeRiseState;
  /** MFW-143: the zone-anchored group whose Y is the rise offset. */
  readonly riseGroupRef?: RefObject<Group | null>;
}

const M = NEW_YEAR_SKY_RIG_METRICS;
const CFG = NEW_YEAR_SKY_RIG;

/**
 * MFW-137: the one writer of the New Year sky camera pose and the canvas's only useFrame. The flight (the tree-rise integrator as clock) and
 * the COAST step per frame; every frame applies the rig to the camera and reports the zone under the focus. No allocation per frame.
 * MFW-149: every frame first runs `onFrame` (the plaza effects tick), also while inactive.
 * MFW-143: then the sky rise (a growth of the zone count) steps, also while inactive, and moves the rise group; the camera top includes the rise.
 */
export function SkyCameraRig({
  getRig,
  getFlight,
  getPanFlight,
  bounds,
  zoneCount,
  zone,
  active,
  reportZones,
  onZoneChange,
  reducedMotion,
  onFrame,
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
    applyTreeRigPose(rig, CFG, rise === undefined ? treeTopY(M, zoneCount) : treeRiseCameraTopY(M, zoneCount, rise), state.camera);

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
