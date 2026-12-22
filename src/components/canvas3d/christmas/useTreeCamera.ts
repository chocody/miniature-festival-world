"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { DirectionalLight, Group, OrthographicCamera } from "three";
import { DEFAULT_VIEW_YAW_RAD, SCENE_CAMERA_ZOOM } from "@/config/camera.config";
import { CHRISTMAS_FRAME_VIEW_SIZE } from "@/config/events/christmas.camera.config";
import { CHRISTMAS_TREE_RIG } from "@/config/events/christmas.scene.config";
import { WORLD_VIEW_ROTATE_STEP_RADIANS } from "@/config/interaction.config";
import {
  applyTreeDrag,
  applyTreeRigPose,
  bandFocusDepth,
  clampTreeRigDepth,
  createTreeRigState,
  cutTreeRigTo,
  endTreeDrag,
  getTreeBandPose,
  getTreeCustomizePose,
  getTreeFindMyPose,
  getTreeRotateStepPose,
  getTreeTravelStepPose,
  treeBandWithHysteresis,
  treeHangBounds,
  treeRigBounds,
  twistTreeRig,
  type TreeRigBounds,
  type TreeRigPose,
  type TreeRigState,
} from "@/core/camera/treeRig";
import {
  applyTreeGrowthToRig,
  createTreeRiseState,
  cutTreeRise,
  startTreeRise,
  treeGrowthRise,
  treeRiseCameraTopY,
  type TreeRiseState,
} from "@/core/camera/treeGrowth";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import {
  getPinchZoomFactor,
  getWheelZoomScale,
  wrapAngleRad,
  type InteractionAction,
  type InteractionMode,
} from "@/core/interaction";
import { getZonePagination } from "@/services/api/zonePagination";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { useWorldStore } from "@/store/useWorldStore";
import { CHRISTMAS_TREE_BAND_METRICS } from "./christmasCamera";
import type { TreeCameraRigHandle } from "./TreeCameraRig";

export interface TreeCameraControls {
  getRig: () => TreeRigState;
  rigHandleRef: RefObject<TreeCameraRigHandle | null>;
  keyLightRef: RefObject<DirectionalLight | null>;
  bounds: TreeRigBounds;
  /** Stable: the input separator's callback (gestures move the camera in WORLD_EXPLORE and while hanging, MFW-107). */
  onAction: (a: InteractionAction) => void;
  onCameraCreated: (camera: OrthographicCamera | null, invalidate: () => void) => void;
  onBandChange: (band: number) => void;
  /** MFW-107: the canvas camera (null before the canvas is created); the hang ghost and taps cast rays from it. */
  getCamera: () => OrthographicCamera | null;
  /** MFW-109: the tree rise after a growth (stable); TreeCameraRig steps it. */
  getRise: () => TreeRiseState;
  /** MFW-109: the tree-anchored group that rises (ChristmasTreeScene's rise group). */
  riseGroupRef: RefObject<Group | null>;
  /** MFW-111: flies to the Find My pose of an ornament (getTreeFindMyPose with the current bandCount); an instant cut under reduced motion (the rig handle cuts). */
  flyToTreeSlot: (band: number, angleDeg: number) => void;
}

export interface UseTreeCameraArgs {
  sectionRef: RefObject<HTMLElement | null>;
  mode: InteractionMode | null;
  bandCount: number;
  band: number;
  currentZoneId: number | null;
  sceneShown: boolean;
  /** MFW-107: the open hang band; non-null only in RITUAL_RELEASE with a hang band (orbit free, depth pinned on its focus). */
  hangBand: number | null;
  /** MFW-170: the visitor moved the camera (a drag, a twist, the rotate button, the navigator); stable. The guiding star goes then. */
  onUserMove?: () => void;
}

const M = CHRISTMAS_TREE_BAND_METRICS;
const CFG = CHRISTMAS_TREE_RIG;
/** Technical: the CUSTOMIZE hero pose is "already there" within this yaw (radians) — float noise of a wrapped yaw. */
const HERO_YAW_EPSILON_RAD = 1e-9;

/**
 * MFW-103: the Christmas viewport's camera state outside the canvas — the tree rig, the zoom (framed × pinch factor), the band
 * follow, the wheel, the rotate button, the navigator travel driver and the band reports. Every rig write applies the pose at once
 * (the frame loop is on demand and unit tests run no frames). Gestures move the camera in WORLD_EXPLORE and, MFW-107, in RITUAL_RELEASE
 * with a hang band (orbit free, the depth pinned on the open band); entering CUSTOMIZE flies to the hero pose (yaw 0, the band
 * focus, zoom × 1).
 */
export function useTreeCamera({
  sectionRef,
  mode,
  bandCount,
  band,
  currentZoneId,
  sceneShown,
  hangBand,
  onUserMove,
}: UseTreeCameraArgs): TreeCameraControls {
  const cameraRef = useRef<OrthographicCamera | null>(null);
  const invalidateRef = useRef<(() => void) | null>(null);
  // MFW-107: gestures move the camera in WORLD_EXPLORE and while hanging (RITUAL_RELEASE with a hang band).
  const gestures = mode === "WORLD_EXPLORE" || (mode === "RITUAL_RELEASE" && hangBand !== null);
  const gesturesRef = useRef(gestures);
  const framedZoomRef = useRef(SCENE_CAMERA_ZOOM);
  const zoomFactorRef = useRef(1);
  const knownBandRef = useRef(false);
  const rigHandleRef = useRef<TreeCameraRigHandle | null>(null);
  const keyLightRef = useRef<DirectionalLight | null>(null);
  const [rig] = useState(() => createTreeRigState(bandFocusDepth(M, bandCount, band)));
  const getRig = useCallback(() => rig, [rig]);
  // MFW-109: the tree rise (render-only) and the band count of the last band-follow commit (NaN: no known band).
  const [rise] = useState(createTreeRiseState);
  const getRise = useCallback(() => rise, [rise]);
  const riseGroupRef = useRef<Group | null>(null);
  const prevBandCountRef = useRef(Number.NaN);
  const verticalTravelLocked = useWorldStore((s) => s.verticalTravelLocked);
  const bounds = useMemo(
    () => (hangBand !== null && verticalTravelLocked ? treeHangBounds(M, bandCount, hangBand) : treeRigBounds(M, bandCount)),
    [bandCount, hangBand, verticalTravelLocked],
  );
  const bandCountRef = useRef(bandCount);
  const bandRef = useRef(band);
  const boundsRef = useRef(bounds);

  // Latest values for the stable callbacks (first: the effects below read them in the same commit).
  useLayoutEffect(() => {
    gesturesRef.current = gestures;
    bandCountRef.current = bandCount;
    bandRef.current = band;
    boundsRef.current = bounds;
  }, [gestures, bandCount, band, bounds]);

  const applyPose = useCallback(() => {
    const camera = cameraRef.current;
    if (camera) applyTreeRigPose(rig, CFG, treeRiseCameraTopY(M, bandCountRef.current, rise), camera);
    invalidateRef.current?.();
  }, [rig, rise]);

  const applyZoom = useCallback(() => {
    const camera = cameraRef.current;
    if (camera) {
      camera.zoom = framedZoomRef.current * zoomFactorRef.current;
      camera.updateProjectionMatrix();
    }
    invalidateRef.current?.();
  }, []);

  const onCameraCreated = useCallback(
    (camera: OrthographicCamera | null, invalidate: () => void) => {
      cameraRef.current = camera;
      invalidateRef.current = invalidate;
      applyPose();
      applyZoom();
    },
    [applyPose, applyZoom],
  );

  /** Flies through the canvas rig; cuts while it is not mounted yet (R3F mounts children asynchronously). */
  const flyTo = useCallback(
    (pose: TreeRigPose) => {
      const handle = rigHandleRef.current;
      if (handle) handle.flyTo(pose);
      else cutTreeRigTo(rig, pose);
      applyPose();
    },
    [rig, applyPose],
  );

  // Band follow: the first known band is a cut; afterwards growth keeps the depth and an outside band change flies there.
  useLayoutEffect(() => {
    // MFW-109: the band count of the previous commit (NaN while no band is known: entering the world is never a growth).
    const prevBandCount = prevBandCountRef.current;
    prevBandCountRef.current = currentZoneId === null ? Number.NaN : bandCount;
    // /MFW-109
    if (currentZoneId === null) {
      cutTreeRise(rise); // MFW-109
      cutTreeRigTo(rig, { yawRad: rig.yawRad, depth: bandFocusDepth(M, bandCount, bandCount) });
    } else if (!knownBandRef.current) {
      knownBandRef.current = true;
      cutTreeRigTo(rig, { yawRad: rig.yawRad, depth: bandFocusDepth(M, bandCount, band) });
    } else {
      // MFW-109: a growth raises the tree (a spring; none under reduced motion). A newest-band viewer is held in world space and
      // ends on the new newest band; anyone else keeps their depth and the camera rides the rise. A shrink cuts any rise.
      let followsNewest = false;
      if (bandCount > prevBandCount) {
        const outcome = applyTreeGrowthToRig(rig, M, prevBandCount, bandCount);
        followsNewest = outcome.followsNewest;
        startTreeRise(rise, treeGrowthRise(M, prevBandCount, bandCount), !followsNewest, useDeviceStore.getState().reducedMotion);
        if (outcome.flyTo) flyTo(outcome.flyTo);
        // = onBandChange (the store clamps it while the band is virtual).
        if (followsNewest) getZonePagination().setCurrentStretch(bandCount);
      } else if (bandCount < prevBandCount) {
        cutTreeRise(rise);
      }
      // /MFW-109
      if (hangBand !== null) {
        // MFW-107: hanging keeps the camera on the open band's focus (flyTo cuts under reduced motion).
        const depth = rig.phase === "FLIGHT" ? rig.targetDepth : rig.depth;
        if (depth !== bandFocusDepth(M, bandCount, hangBand)) flyTo(getTreeBandPose(rig, M, bandCount, hangBand));
      } else {
        clampTreeRigDepth(rig, bounds);
        const depth = rig.phase === "FLIGHT" ? rig.targetDepth : rig.depth;
        // MFW-109: not in a commit where the viewer follows the newest band (the store has not caught up yet).
        if (!followsNewest && treeBandWithHysteresis(M, bandCount, depth, band, CFG.bandSwitchHysteresis) !== band) {
          flyTo(getTreeBandPose(rig, M, bandCount, band));
        }
      }
    }
    applyPose();
  }, [bandCount, band, currentZoneId, hangBand, rig, rise, bounds, flyTo, applyPose]);

  // Entering CUSTOMIZE: zoom × 1 and the hero pose (yaw 0 the short way, the band focus).
  useLayoutEffect(() => {
    if (mode !== "CUSTOMIZE") return;
    zoomFactorRef.current = 1;
    applyZoom();
    const to = getTreeCustomizePose(rig, M, bandCountRef.current, bandRef.current);
    const there =
      rig.phase !== "FLIGHT" &&
      Math.abs(wrapAngleRad(rig.yawRad - DEFAULT_VIEW_YAW_RAD)) <= HERO_YAW_EPSILON_RAD &&
      rig.depth === to.depth;
    if (!there) flyTo(to);
  }, [mode, rig, applyZoom, flyTo]);

  const onAction = useCallback(
    (action: InteractionAction) => {
      const el = sectionRef.current;
      if (el) el.dataset.sceneInput = action.type;
      if (!gesturesRef.current) return;
      switch (action.type) {
        case "PAN_RIVER":
          onUserMove?.();
          applyTreeDrag(
            rig,
            action.deltaX,
            action.deltaY,
            framedZoomRef.current * zoomFactorRef.current,
            action.time,
            boundsRef.current,
            CFG,
          );
          applyPose();
          break;
        case "PAN_END":
          // Read the store now: the separator keeps the first onAction it was created with.
          endTreeDrag(rig, action.time, boundsRef.current, useDeviceStore.getState().reducedMotion);
          applyPose();
          break;
        case "PINCH_ZOOM":
          zoomFactorRef.current = getPinchZoomFactor(zoomFactorRef.current, action.scale);
          applyZoom();
          break;
        case "ROTATE_VIEW":
          onUserMove?.();
          twistTreeRig(rig, action.deltaRad);
          applyPose();
          break;
        default:
          break;
      }
    },
    [sectionRef, rig, applyPose, applyZoom, onUserMove],
  );

  // The framed zoom follows the viewport size; applied imperatively, never through React state.
  useEffect(() => {
    const el = sectionRef.current;
    if (!sceneShown || !el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[entries.length - 1]?.contentRect;
      if (!box) return;
      const next = getFramedCameraZoom({ width: box.width, height: box.height }, CHRISTMAS_FRAME_VIEW_SIZE);
      el.dataset.cameraZoom = String(next); // direct DOM write: no React re-render per resize (e2e hook)
      if (next === framedZoomRef.current) return;
      framedZoomRef.current = next;
      applyZoom();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [sceneShown, sectionRef, applyZoom]);

  // Wheel / trackpad pinch zooms in WORLD_EXPLORE. Native and non-passive: React's onWheel cannot preventDefault().
  useEffect(() => {
    const el = sectionRef.current;
    if (!sceneShown || !gestures || !el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const scale = getWheelZoomScale(event.deltaY, event.deltaMode, el.clientHeight);
      if (scale === 1) return;
      zoomFactorRef.current = getPinchZoomFactor(zoomFactorRef.current, scale);
      applyZoom();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [sceneShown, gestures, sectionRef, applyZoom]);

  // The HUD rotate button bumps viewRotateRequestId; the seen id starts at mount, so a remount never rotates.
  const viewRotateRequestId = useUIStore((s) => s.viewRotateRequestId);
  const seenViewRotateIdRef = useRef(viewRotateRequestId);
  useEffect(() => {
    if (seenViewRotateIdRef.current === viewRotateRequestId) return;
    seenViewRotateIdRef.current = viewRotateRequestId;
    if (!sceneShown || mode !== "WORLD_EXPLORE") return;
    onUserMove?.();
    const handle = rigHandleRef.current;
    if (handle) handle.rotateBy(WORLD_VIEW_ROTATE_STEP_RADIANS);
    else cutTreeRigTo(rig, getTreeRotateStepPose(rig, WORLD_VIEW_ROTATE_STEP_RADIANS));
    applyPose();
  }, [viewRotateRequestId, sceneShown, mode, rig, applyPose, onUserMove]);

  // The navigator's ‹ › move the camera one band along the trunk (reduced motion: an instant cut).
  useEffect(() => {
    if (!sceneShown || mode !== "WORLD_EXPLORE") return;
    return getZonePagination().registerTravelDriver((delta) => {
      onUserMove?.();
      flyTo(getTreeTravelStepPose(rig, M, bandCountRef.current, delta));
    });
  }, [sceneShown, mode, rig, flyTo, onUserMove]);

  const onBandChange = useCallback((b: number) => getZonePagination().setCurrentStretch(b), []);
  const getCamera = useCallback(() => cameraRef.current, []);

  // MFW-111: Find My builds on the band-follow flight loadZone started (same spring, retargeted; the shorter way round).
  const flyToTreeSlot = useCallback(
    (b: number, angleDeg: number) => flyTo(getTreeFindMyPose(rig, M, bandCountRef.current, b, angleDeg)),
    [rig, flyTo],
  );

  return {
    getRig,
    rigHandleRef,
    keyLightRef,
    bounds,
    onAction,
    onCameraCreated,
    onBandChange,
    getCamera,
    getRise, // MFW-109
    riseGroupRef, // MFW-109
    flyToTreeSlot, // MFW-111
  };
}
