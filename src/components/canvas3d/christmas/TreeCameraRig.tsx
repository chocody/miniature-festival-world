"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useSpring } from "@react-spring/three";
import { useImperativeHandle, useLayoutEffect, useRef, type Ref, type RefObject } from "react";
import type { Camera, DirectionalLight, Group } from "three";
import { CAMERA_FLIGHT_SPRING_CONFIG, CAMERA_PAN_REST_EPSILON } from "@/config/camera.config";
import { CHRISTMAS_TREE_RIG, CHRISTMAS_TREE_RISE } from "@/config/events/christmas.scene.config";
import { LIGHT_PRESETS, type LightPresetId, type SceneLightPresetSpec } from "@/config/look.config";
import { MS_PER_SECOND } from "@/core/coordinates/splineConstants";
import {
  applyTreeRigPose,
  bandAtDepth,
  beginTreeRigFlight,
  copyTreePoseIntoRig,
  cutTreeRigTo,
  endTreeRigFlight,
  getTreeRotateStepPose,
  stepTreeRig,
  treeBandWithHysteresis,
  treeTopY,
  type TreeRigBounds,
  type TreeRigPose,
  type TreeRigState,
} from "@/core/camera/treeRig";
import { stepTreeRise, treeRiseCameraTopY, type TreeRiseState } from "@/core/camera/treeGrowth";
import { CHRISTMAS_TREE_BAND_METRICS } from "./christmasCamera";

export interface TreeCameraRigHandle {
  rotateBy(deltaRad: number): void;
  /** Flies to the pose (an instant cut under reduced motion); reports the destination band at once. */
  flyTo(pose: TreeRigPose): void;
}

export interface TreeCameraRigProps {
  /** Stable callback (the rig outlives a tier-change Canvas re-creation). */
  getRig: () => TreeRigState;
  bounds: TreeRigBounds;
  bandCount: number;
  /** The band the scene currently treats as the camera's (the store's current zone). */
  band: number;
  /** False until the world store knows the current zone: no band is reported before. */
  reportBands: boolean;
  /** Stable callback: fired once per band change of the focus (with hysteresis), and once per flight for its destination. */
  onBandChange: (band: number) => void;
  reducedMotion: boolean;
  handleRef: Ref<TreeCameraRigHandle>;
  keyLightRef: RefObject<DirectionalLight | null>;
  lightPreset: LightPresetId;
  /** MFW-102: the presets the scene's SceneLightRig uses (the key position comes from them); default LIGHT_PRESETS. */
  lightPresets?: Readonly<Record<LightPresetId, SceneLightPresetSpec>>;
  /** MFW-107: called right after each applied pose (the hang ghost re-picks from the view centre). */
  onPoseApplied?: (camera: Camera) => void;
  /** MFW-109: the tree rise after a growth (stable; stepped by this frame loop). Without it the tree never rises. */
  getRise?: () => TreeRiseState;
  /** MFW-109: the tree-anchored group whose Y is the rise offset. */
  riseGroupRef?: RefObject<Group | null>;
  /** MFW-173: moves the zoom and shift of the view by one frame, before the pose; true asks for another frame. */
  stepView?: (camera: Camera, dtMs: number) => boolean;
  /** MFW-111: called once at the end of each frame with (performance.now(), a flight is running); true asks for another frame. */
  onFrame?: (nowMs: number, flying: boolean) => boolean;
}

const M = CHRISTMAS_TREE_BAND_METRICS;
const CFG = CHRISTMAS_TREE_RIG;

/**
 * MFW-103: the one writer of the tree camera pose and the Christmas canvas's only useFrame. react-spring animates fly-to and the
 * rotate button (FLIGHT); a drag writes the rig directly (MANUAL) and the release eases out per frame (COAST). Every frame applies
 * the rig to the camera, moves the key light with the focus (only when the focus or the preset changed) and reports the band under
 * the focus. No allocation per frame.
 */
export function TreeCameraRig({
  getRig,
  bounds,
  bandCount,
  band,
  reportBands,
  onBandChange,
  reducedMotion,
  handleRef,
  keyLightRef,
  lightPreset,
  lightPresets = LIGHT_PRESETS,
  onPoseApplied,
  getRise,
  riseGroupRef,
  stepView,
  onFrame,
}: TreeCameraRigProps): null {
  const invalidate = useThree((s) => s.invalidate);
  /** Last band reported to onBandChange (no repeat while the store catches up). */
  const firedBand = useRef<number | null>(null);
  /** Focus Y and preset the key light was last placed for (NaN / null: not yet). */
  const lightFocusY = useRef(Number.NaN);
  const lightPresetApplied = useRef<LightPresetId | null>(null);
  const lightPresetsApplied = useRef<Readonly<Record<LightPresetId, SceneLightPresetSpec>> | null>(null);
  /** The latest getRig for the spring's onRest (the spring config is created once). */
  const getRigRef = useRef(getRig);
  useLayoutEffect(() => {
    getRigRef.current = getRig;
  }, [getRig]);
  // MFW-109: a band change from the store is reported again even when it came while the rig was in FLIGHT.
  useLayoutEffect(() => {
    firedBand.current = null;
  }, [band, bandCount]);
  const [springs, api] = useSpring(() => ({
    yawRad: 0,
    depth: 0,
    config: { ...CAMERA_FLIGHT_SPRING_CONFIG },
    onChange: invalidate,
    // A flight that came to rest at its destination hands the camera back (MANUAL): band reports resume.
    onRest: (result: { value: { yawRad: number; depth: number } }) => {
      if (endTreeRigFlight(getRigRef.current(), result.value.yawRad, result.value.depth, CAMERA_PAN_REST_EPSILON)) invalidate();
    },
  }));

  // The spring starts equal to the rig before any frame (also after a Canvas re-creation).
  useLayoutEffect(() => {
    const rig = getRig();
    api.set({ yawRad: rig.yawRad, depth: rig.depth });
  }, [api, getRig]);

  useImperativeHandle(handleRef, () => {
    const start = (to: TreeRigPose) => {
      if (!Number.isFinite(to.yawRad) || !Number.isFinite(to.depth)) return;
      const rig = getRig();
      if (reportBands) {
        const b = bandAtDepth(M, bandCount, to.depth);
        firedBand.current = b;
        if (b !== band) onBandChange(b);
      }
      // MFW-170: already there. A spring with nothing to do never rests, so the flight (and its frames) would never end.
      const there =
        rig.phase !== "FLIGHT" &&
        Math.abs(rig.yawRad - to.yawRad) <= CAMERA_PAN_REST_EPSILON &&
        Math.abs(rig.depth - to.depth) <= CAMERA_PAN_REST_EPSILON;
      if (reducedMotion || there) {
        api.set({ yawRad: to.yawRad, depth: to.depth });
        cutTreeRigTo(rig, to);
      } else {
        if (rig.phase !== "FLIGHT") api.set({ yawRad: rig.yawRad, depth: rig.depth });
        beginTreeRigFlight(rig, to);
        void api.start({ to: { yawRad: to.yawRad, depth: to.depth }, immediate: false });
      }
      invalidate();
    };
    return {
      rotateBy(deltaRad: number) {
        start(getTreeRotateStepPose(getRig(), deltaRad));
      },
      flyTo: start,
    };
  }, [api, invalidate, reducedMotion, getRig, reportBands, bandCount, band, onBandChange]);

  useFrame((state, deltaSeconds) => {
    const rig = getRig();
    if (rig.stopFlightRequested) {
      api.stop();
      rig.stopFlightRequested = false;
    }
    if (rig.phase === "FLIGHT") {
      copyTreePoseIntoRig(rig, springs.yawRad.get(), springs.depth.get());
    } else if (rig.phase === "COAST" && stepTreeRig(rig, deltaSeconds * MS_PER_SECOND, bounds, CFG)) {
      state.invalidate();
    }
    // MFW-109: step the tree rise on this one clock and apply it to the tree-anchored group (written only when it changes).
    const rise = getRise?.();
    if (rise !== undefined && stepTreeRise(rise, deltaSeconds * MS_PER_SECOND, reducedMotion, CHRISTMAS_TREE_RISE)) {
      state.invalidate();
    }
    const group = riseGroupRef?.current;
    const offset = rise === undefined ? 0 : rise.offset;
    if (group && group.position.y !== offset) group.position.setY(offset);
    const topY = rise === undefined ? treeTopY(M, bandCount) : treeRiseCameraTopY(M, bandCount, rise);
    // /MFW-109
    if (stepView?.(state.camera, deltaSeconds * MS_PER_SECOND)) state.invalidate(); // MFW-173
    applyTreeRigPose(rig, CFG, topY, state.camera);
    onPoseApplied?.(state.camera);

    const light = keyLightRef.current;
    const focusY = topY - rig.depth;
    if (
      light !== null &&
      (focusY !== lightFocusY.current || lightPreset !== lightPresetApplied.current || lightPresets !== lightPresetsApplied.current)
    ) {
      const p = lightPresets[lightPreset].key.position;
      light.position.set(p[0], p[1] + focusY, p[2]);
      light.target.position.set(0, focusY, 0);
      light.target.updateMatrixWorld();
      lightFocusY.current = focusY;
      lightPresetApplied.current = lightPreset;
      lightPresetsApplied.current = lightPresets;
    }

    if (reportBands && rig.phase !== "FLIGHT") {
      const s = treeBandWithHysteresis(M, bandCount, rig.depth, band, CFG.bandSwitchHysteresis);
      if (s !== band && s !== firedBand.current) {
        firedBand.current = s;
        onBandChange(s);
      } else if (s === band) {
        firedBand.current = null;
      }
    }

    // MFW-111: the Find My mark's cue rides this one frame loop (no second useFrame).
    if (onFrame?.(performance.now(), rig.phase === "FLIGHT")) state.invalidate();
  });

  return null;
}
