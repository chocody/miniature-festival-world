"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Vector3, type Camera, type DirectionalLight, type Group, type OrthographicCamera } from "three";
import { DEFAULT_VIEW_YAW_RAD, SCENE_CAMERA_FAR, SCENE_CAMERA_ZOOM } from "@/config/camera.config";
import { CHRISTMAS_FRAME_VIEW_SIZE } from "@/config/events/christmas.camera.config";
import {
  CHRISTMAS_OVERVIEW,
  CHRISTMAS_OVERVIEW_BAND_RADIUS,
  CHRISTMAS_OVERVIEW_CAMERA_FAR,
  CHRISTMAS_OVERVIEW_PULL,
  CHRISTMAS_OVERVIEW_TAP_SLOP_PX,
  CHRISTMAS_OVERVIEW_TURN_RADIUS,
  CHRISTMAS_OVERVIEW_WHEEL_GAP_MS,
} from "@/config/events/christmas.overview.config";
import { CHRISTMAS_TREE_RIG, CHRISTMAS_TREE_RISE } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { PINCH_ZOOM_MIN, WORLD_VIEW_ROTATE_STEP_RADIANS } from "@/config/interaction.config";
import {
  applyTreeDrag,
  applyTreeRigPose,
  bandAtDepth,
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
  placeTreeRigAtDepth,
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
import {
  aimTreeView,
  createOverviewPull,
  createTreeView,
  freeSceneBox,
  overviewShare,
  pullsOverviewClosed,
  pullsOverviewOpen,
  resetOverviewPull,
  stepTreeView,
  treeOverviewFrame,
  treeOverviewSpot,
} from "@/core/camera/treeOverview";
import { registerTreeTravel } from "@/core/camera/treeTravel";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import {
  getPinchZoomFactor,
  getWheelZoomScale,
  wrapAngleRad,
  type InteractionAction,
  type InteractionMode,
} from "@/core/interaction";
import { overviewBands } from "@/core/world/growingTreeLayout";
import { createTreeRayTargets } from "@/core/world/treeHang";
import { getZonePagination } from "@/services/api/zonePagination";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { useWorldStore } from "@/store/useWorldStore";
import { CHRISTMAS_TREE_BAND_METRICS } from "./christmasCamera";
import type { TreeCameraRigHandle } from "./TreeCameraRig";
import { destination, PANEL_SELECTOR, useTreeTravel } from "./useTreeTravel";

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
  /**
   * MFW-173: flies to a depth (and side) at the ordinary zoom; ends an open overview. Only the destination's band is loaded, never the
   * bands on the way. An instant cut under reduced motion.
   */
  flyToDepth: (depth: number, yawRad?: number) => void;
  /** MFW-175: ends a running flight where the camera is, as a touch does (WORLD_EXPLORE only: other steps place the camera themselves). */
  stopFlight: () => void;
  /** MFW-173: the band in the middle of the overview, from its opening until the camera is back; else null. */
  overviewBand: number | null;
  /** MFW-173: the overview is open (false on the way back). */
  overviewOpen: boolean;
  /** MFW-173: one frame of the zoom and shift (TreeCameraRig calls it before the pose); true while they move. */
  stepView: (camera: Camera, dtMs: number) => boolean;
  /** MFW-173: how far out the view is (0 = ordinary, 1 = overview). */
  getOverviewShare: () => number;
  /** MFW-173: every pointerdown on the scene, and where a pointer went up (the tap point stays in the 3D layer, A). */
  onPress: () => void;
  onPointerUpAt: (clientX: number, clientY: number) => void;
  /** MFW-173: the click of a press that began in the overview must not reach the scene (ornaments, tree, village, snow). */
  swallowsClick: () => boolean;
  /** MFW-174: the band to draw the tree around while the streamed window is not under the camera (the rail, a long flight); else null. */
  passingBand: number | null;
  /** MFW-174: one frame, after the pose: draws the tree under the camera and tells the rail what is visible. */
  trackTravel: () => void;
}

/** MFW-173: where the visitor was before the overview. */
interface OverviewReturn {
  readonly pose: TreeRigPose;
  readonly zoomFactor: number;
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
const DEG_TO_RAD = Math.PI / 180;

function writeBounds(to: { minDepth: number; maxDepth: number }, from: TreeRigBounds): void {
  to.minDepth = from.minDepth;
  to.maxDepth = from.maxDepth;
}

/**
 * MFW-103: the Christmas viewport's camera state outside the canvas — the tree rig, the zoom (framed × pinch factor), the band
 * follow, the wheel, the rotate button, the navigator travel driver and the band reports. Every rig write applies the pose at once
 * (the frame loop is on demand and unit tests run no frames). Gestures move the camera in WORLD_EXPLORE and, MFW-107, in RITUAL_RELEASE
 * with a hang band (orbit free, the depth pinned on the open band); entering CUSTOMIZE flies to the hero pose (yaw 0, the band
 * focus, zoom × 1). MFW-173: the overview (useUIStore.treeOverview) pulls back to the whole tree; while it is open the band under the
 * camera goes to `overviewBand` and never to the store, so nothing is requested until a tap, the button or a pinch brings the camera back.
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

  // MFW-173: the zoom and shift on screen, and the overview's own state (refs: a flight, a tap or a pinch changes it before a render).
  const [view] = useState(() => createTreeView(SCENE_CAMERA_ZOOM));
  const [overviewBounds] = useState(() => ({ minDepth: 0, maxDepth: 0 }));
  const overviewWanted = useUIStore((s) => s.treeOverview);
  const canOverview = mode === "WORLD_EXPLORE" && sceneShown && currentZoneId !== null;
  const canOverviewRef = useRef(canOverview);
  const overviewOpen = overviewWanted && canOverview;
  const openRef = useRef(false);
  const overviewZoomRef = useRef(SCENE_CAMERA_ZOOM);
  const returnRef = useRef<OverviewReturn | null>(null);
  const [overviewBand, setOverviewBand] = useState<number | null>(null);
  const overviewBandRef = useRef(overviewBand);
  if (overviewOpen && overviewBand === null) setOverviewBand(band);
  const prevBandRef = useRef(band);
  // MFW-174: the navigator's rail.
  const canTravel = canOverview;
  const travel = useTreeTravel({ sectionRef, active: canTravel, rig, view, bandCountRef, bandRef, openRef });
  const { heldRef, report: reportTravel, drawUnderCamera, state: travelState } = travel;
  /** The band the store moves to because the tree grew under a visitor at the newest band: not a reason to leave the overview. */
  const grownBandRef = useRef(Number.NaN);
  const [pull] = useState(createOverviewPull);
  const upPointRef = useRef({ x: Number.NaN, y: Number.NaN });
  const pressedInOverviewRef = useRef(false);

  // Latest values for the stable callbacks (first: the effects below read them in the same commit).
  useLayoutEffect(() => {
    gesturesRef.current = gestures;
    bandCountRef.current = bandCount;
    bandRef.current = band;
    boundsRef.current = bounds;
    canOverviewRef.current = canOverview;
    overviewBandRef.current = overviewBand;
  }, [gestures, bandCount, band, bounds, canOverview, overviewBand]);

  const applyPose = useCallback(() => {
    const camera = cameraRef.current;
    if (camera) applyTreeRigPose(rig, CFG, treeRiseCameraTopY(M, bandCountRef.current, rise), camera);
    reportTravel();
    invalidateRef.current?.();
  }, [rig, rise, reportTravel]);

  /** Writes the zoom, the shift and the far plane on the camera. */
  const applyView = useCallback(
    (camera: OrthographicCamera | null) => {
      if (camera) {
        camera.zoom = view.zoom;
        // A 1 × 1 full view makes the shift a share of the canvas, whatever its size.
        if (view.shiftX !== 0 || view.shiftY !== 0) camera.setViewOffset(1, 1, view.shiftX, view.shiftY, 1, 1);
        else if (camera.view?.enabled) camera.clearViewOffset();
        camera.far = openRef.current || view.moving ? CHRISTMAS_OVERVIEW_CAMERA_FAR : SCENE_CAMERA_FAR;
        camera.updateProjectionMatrix();
      }
      if (!openRef.current && !view.moving) setOverviewBand(null);
      const el = sectionRef.current;
      if (el) el.dataset.treeOverview = openRef.current ? (view.moving ? "opening" : "open") : view.moving ? "closing" : "closed";
    },
    [view, sectionRef],
  );

  /** Aims the view at the overview's frame or the ordinary zoom. `animate` false: at once, unless it is already moving. */
  const aimView = useCallback(
    (animate: boolean) => {
      const moves = (animate || view.moving) && !useDeviceStore.getState().reducedMotion;
      const el = sectionRef.current;
      if (openRef.current && el) {
        const scene = el.getBoundingClientRect();
        const panel = document.querySelector(PANEL_SELECTOR)?.getBoundingClientRect() ?? null;
        const frame = treeOverviewFrame(
          M,
          bandCountRef.current,
          scene,
          freeSceneBox(scene, panel),
          framedZoomRef.current,
          CFG.elevationDeg,
          CHRISTMAS_OVERVIEW,
        );
        writeBounds(overviewBounds, frame);
        overviewZoomRef.current = frame.zoom;
        aimTreeView(view, frame.zoom, frame.shiftX, frame.shiftY, moves);
      } else {
        aimTreeView(view, framedZoomRef.current * zoomFactorRef.current, 0, 0, moves);
      }
      applyView(cameraRef.current);
      invalidateRef.current?.();
    },
    [view, overviewBounds, sectionRef, applyView],
  );
  const applyZoom = useCallback(() => aimView(false), [aimView]);

  const stepView = useCallback(
    (camera: Camera, dtMs: number) => {
      if (!view.moving) return false;
      const moving = stepTreeView(view, dtMs, CHRISTMAS_TREE_RISE);
      applyView(camera as OrthographicCamera);
      return moving;
    },
    [view, applyView],
  );
  const getOverviewShare = useCallback(
    () => overviewShare(view.zoom, framedZoomRef.current * zoomFactorRef.current, overviewZoomRef.current),
    [view],
  );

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

  /** The nearest depth the overview may show. */
  const overviewDepth = useCallback(
    (depth: number) => Math.min(Math.max(depth, overviewBounds.minDepth), overviewBounds.maxDepth),
    [overviewBounds],
  );

  /** Leaves the overview for a pose (the visitor's place, a tapped spot, an ornament). The destination's band is the only one loaded. */
  const leaveOverviewTo = useCallback(
    (pose: TreeRigPose, zoomFactor: number) => {
      openRef.current = false;
      returnRef.current = null;
      zoomFactorRef.current = zoomFactor;
      aimView(true);
      flyTo(pose);
      getZonePagination().setCurrentStretch(bandAtDepth(M, bandCountRef.current, pose.depth)); // a no-op when it is there already
      useUIStore.getState().setTreeOverview(false);
    },
    [aimView, flyTo],
  );
  /** Every flight to a place on the tree goes through here: from the overview it dives in. */
  const goTo = useCallback(
    (pose: TreeRigPose) => {
      if (openRef.current) leaveOverviewTo(pose, 1);
      else flyTo(pose);
    },
    [leaveOverviewTo, flyTo],
  );

  // MFW-173: the store's flag opens and closes the overview (openRef is already false when a dive closed it).
  useLayoutEffect(() => {
    if (overviewOpen === openRef.current) return;
    if (overviewOpen) {
      const pose = destination(rig);
      returnRef.current = { pose, zoomFactor: zoomFactorRef.current };
      openRef.current = true;
      onUserMove?.();
      aimView(true);
      flyTo({ yawRad: pose.yawRad, depth: overviewDepth(pose.depth) });
      return;
    }
    const back = returnRef.current;
    if (mode === "WORLD_EXPLORE" && back !== null) {
      leaveOverviewTo(back.pose, back.zoomFactor);
      return;
    }
    // Another step took over: its own effects place the camera.
    openRef.current = false;
    returnRef.current = null;
    aimTreeView(view, view.zoom, 0, 0, false);
    applyZoom();
  }, [overviewOpen, mode, rig, view, onUserMove, aimView, applyZoom, flyTo, overviewDepth, leaveOverviewTo]);

  // Band follow: the first known band is a cut; afterwards growth keeps the depth and an outside band change flies there.
  useLayoutEffect(() => {
    // MFW-109: the band count of the previous commit (NaN while no band is known: entering the world is never a growth).
    const prevBandCount = prevBandCountRef.current;
    prevBandCountRef.current = currentZoneId === null ? Number.NaN : bandCount;
    // /MFW-109
    const prevBand = prevBandRef.current;
    prevBandRef.current = band;
    if (currentZoneId === null) {
      cutTreeRise(rise); // MFW-109
      cutTreeRigTo(rig, { yawRad: rig.yawRad, depth: bandFocusDepth(M, bandCount, bandCount) });
    } else if (!knownBandRef.current) {
      knownBandRef.current = true;
      cutTreeRigTo(rig, { yawRad: rig.yawRad, depth: bandFocusDepth(M, bandCount, band) });
    } else if (openRef.current) {
      // MFW-173: in the overview a growing tree rises out of a still plaza while the camera pulls back to the new height.
      const { yawRad, depth } = destination(rig);
      if (bandCount > prevBandCount) {
        const rises = treeGrowthRise(M, prevBandCount, bandCount);
        startTreeRise(rise, rises, false, useDeviceStore.getState().reducedMotion);
        cutTreeRigTo(rig, { yawRad: rig.yawRad, depth: rig.depth + rises });
        aimView(true);
        flyTo({ yawRad, depth: overviewDepth(depth + rises) });
        const back = returnRef.current;
        if (prevBand === prevBandCount && back !== null) {
          // As outside the overview, a visitor at the newest band stays at the newest band.
          returnRef.current = { ...back, pose: { ...back.pose, depth: bandFocusDepth(M, bandCount, bandCount) } };
          grownBandRef.current = bandCount;
          getZonePagination().setCurrentStretch(bandCount);
        }
      } else if (bandCount < prevBandCount) {
        cutTreeRise(rise);
        aimView(true);
        flyTo({ yawRad, depth: overviewDepth(depth) });
      }
      // Something else chose a band (Find My loads the ornament's): go there.
      if (band !== prevBand && band !== grownBandRef.current) goTo(getTreeBandPose(rig, M, bandCount, band));
    } else {
      // MFW-109: a growth raises the tree (a spring; none under reduced motion). A newest-band viewer is held in world space and
      // ends on the new newest band; anyone else keeps their depth and the camera rides the rise. A shrink cuts any rise.
      let followsNewest = false;
      const held = heldRef.current; // MFW-174: the rail keeps the camera, whatever happens to the tree
      if (bandCount > prevBandCount) {
        const outcome = held ? null : applyTreeGrowthToRig(rig, M, prevBandCount, bandCount);
        followsNewest = outcome?.followsNewest ?? false;
        startTreeRise(rise, treeGrowthRise(M, prevBandCount, bandCount), !followsNewest, useDeviceStore.getState().reducedMotion);
        if (outcome?.flyTo) flyTo(outcome.flyTo);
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
        if (!held && !followsNewest && treeBandWithHysteresis(M, bandCount, depth, band, CFG.bandSwitchHysteresis) !== band) {
          flyTo(getTreeBandPose(rig, M, bandCount, band));
        }
      }
    }
    applyPose();
  }, [bandCount, band, currentZoneId, hangBand, rig, rise, bounds, flyTo, applyPose, aimView, overviewDepth, goTo, heldRef]);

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

  /** A pinch or the wheel. `canPull`: this gesture may open the overview when it goes on past the closest-out zoom. */
  const zoomBy = useCallback(
    (scale: number, canPull: boolean) => {
      if (pull.latched || heldRef.current) return; // the rest of the gesture that opened or closed the overview, or the rail has the camera
      if (openRef.current) {
        if (pullsOverviewClosed(pull, scale, CHRISTMAS_OVERVIEW_PULL)) useUIStore.getState().setTreeOverview(false);
        return;
      }
      const opens =
        canPull &&
        canOverviewRef.current &&
        pullsOverviewOpen(pull, (zoomFactorRef.current * scale) / PINCH_ZOOM_MIN, CHRISTMAS_OVERVIEW_PULL);
      zoomFactorRef.current = getPinchZoomFactor(zoomFactorRef.current, scale);
      applyZoom();
      if (opens) useUIStore.getState().setTreeOverview(true);
    },
    [pull, applyZoom, heldRef],
  );

  /** A tap in the overview: the camera dives to the spot under it. */
  const diveAtTap = useCallback(() => {
    const camera = cameraRef.current;
    const el = sectionRef.current;
    if (!camera || !el) return;
    const box = el.getBoundingClientRect();
    const { x, y } = upPointRef.current;
    const ndcX = ((x - box.left) / box.width) * 2 - 1;
    const ndcY = 1 - ((y - box.top) / box.height) * 2;
    const from = new Vector3(ndcX, ndcY, -1).unproject(camera);
    const along = new Vector3(ndcX, ndcY, 1).unproject(camera).sub(from);
    const n = bandCountRef.current;
    const shown = overviewBands(overviewBandRef.current ?? n, n, CHRISTMAS_OVERVIEW_BAND_RADIUS);
    const spot = treeOverviewSpot(
      CHRISTMAS_TREE,
      M,
      createTreeRayTargets(CHRISTMAS_TREE, n, shown),
      { ox: from.x, oy: from.y - rise.offset, oz: from.z, dx: along.x, dy: along.y, dz: along.z },
      CHRISTMAS_OVERVIEW_TAP_SLOP_PX / view.zoom,
    );
    if (spot === null) return;
    const { minDepth, maxDepth } = boundsRef.current;
    const yawRad = rig.yawRad + wrapAngleRad(spot.angleDeg * DEG_TO_RAD - rig.yawRad);
    leaveOverviewTo({ yawRad, depth: Math.min(Math.max(spot.depth, minDepth), maxDepth) }, 1);
  }, [sectionRef, rig, rise, view, leaveOverviewTo]);

  const onAction = useCallback(
    (action: InteractionAction) => {
      const el = sectionRef.current;
      if (el) el.dataset.sceneInput = action.type;
      if (!gesturesRef.current || heldRef.current) return; // MFW-174: one hand on the rail, the other cannot turn the tree
      switch (action.type) {
        case "PAN_RIVER":
          onUserMove?.();
          applyTreeDrag(
            rig,
            openRef.current ? (action.deltaX * CFG.orbitDragRadius) / CHRISTMAS_OVERVIEW_TURN_RADIUS : action.deltaX,
            action.deltaY,
            view.zoom,
            action.time,
            openRef.current ? overviewBounds : boundsRef.current,
            CFG,
          );
          applyPose();
          break;
        case "PAN_END":
          // Read the store now: the separator keeps the first onAction it was created with.
          endTreeDrag(rig, action.time, openRef.current ? overviewBounds : boundsRef.current, useDeviceStore.getState().reducedMotion);
          applyPose();
          break;
        case "PINCH_ZOOM":
          zoomBy(action.scale, true);
          break;
        case "TAP_INTERACT":
          if (openRef.current) diveAtTap();
          break;
        case "ROTATE_VIEW":
          // MFW-173: the fingers that opened or closed the overview, or its flight, keep the camera.
          if (pull.latched || (openRef.current && rig.phase === "FLIGHT")) break;
          onUserMove?.();
          twistTreeRig(rig, action.deltaRad);
          applyPose();
          break;
        default:
          break;
      }
    },
    [sectionRef, rig, view, pull, overviewBounds, applyPose, zoomBy, diveAtTap, onUserMove, heldRef],
  );

  /** MFW-173: a new screen size gives the overview new bounds: at once, no flight. */
  const reframe = useCallback(() => {
    if (!openRef.current) return;
    cutTreeRigTo(rig, { yawRad: destination(rig).yawRad, depth: overviewDepth(rig.depth) });
    applyPose();
  }, [rig, applyPose, overviewDepth]);

  // The framed zoom follows the viewport size; applied imperatively, never through React state.
  useEffect(() => {
    const el = sectionRef.current;
    if (!sceneShown || !el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[entries.length - 1]?.contentRect;
      if (!box) return;
      const next = getFramedCameraZoom({ width: box.width, height: box.height }, CHRISTMAS_FRAME_VIEW_SIZE);
      el.dataset.cameraZoom = String(next); // direct DOM write: no React re-render per resize (e2e hook)
      if (next === framedZoomRef.current && !openRef.current) return; // the overview also depends on the free box
      framedZoomRef.current = next;
      applyZoom();
      reframe();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [sceneShown, sectionRef, applyZoom, reframe]);

  // Wheel / trackpad pinch zooms in WORLD_EXPLORE. Native and non-passive: React's onWheel cannot preventDefault().
  useEffect(() => {
    const el = sectionRef.current;
    if (!sceneShown || !gestures || !el) return;
    let lastWheel = Number.NEGATIVE_INFINITY;
    let canPull = false;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      // MFW-173: only a turn of the wheel that starts at the closest-out zoom opens the overview, never the tail of a long scroll.
      if (event.timeStamp - lastWheel > CHRISTMAS_OVERVIEW_WHEEL_GAP_MS) {
        resetOverviewPull(pull);
        canPull = zoomFactorRef.current <= PINCH_ZOOM_MIN;
      }
      lastWheel = event.timeStamp;
      const scale = getWheelZoomScale(event.deltaY, event.deltaMode, el.clientHeight);
      if (scale !== 1) zoomBy(scale, canPull);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [sceneShown, gestures, sectionRef, pull, zoomBy]);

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
      const to = getTreeTravelStepPose(rig, M, bandCountRef.current, delta);
      flyTo(openRef.current ? { ...to, depth: overviewDepth(to.depth) } : to);
    });
  }, [sceneShown, mode, rig, flyTo, overviewDepth, onUserMove]);

  // MFW-173: in the overview the band under the camera only moves the drawn window; the store's band, and so the network, stays quiet.
  const onBandChange = useCallback((b: number) => {
    if (openRef.current) setOverviewBand(b);
    else if (!heldRef.current) getZonePagination().setCurrentStretch(b); // MFW-174: the rail lets go first
  }, [heldRef]);
  const getCamera = useCallback(() => cameraRef.current, []);

  // MFW-111: Find My builds on the band-follow flight loadZone started (same spring, retargeted; the shorter way round).
  const flyToTreeSlot = useCallback(
    (b: number, angleDeg: number) => goTo(getTreeFindMyPose(rig, M, bandCountRef.current, b, angleDeg)),
    [rig, goTo],
  );
  const flyToDepth = useCallback(
    (depth: number, yawRad: number = destination(rig).yawRad) => {
      const { minDepth, maxDepth } = boundsRef.current;
      if (Number.isFinite(depth)) goTo({ yawRad, depth: Math.min(Math.max(depth, minDepth), maxDepth) });
    },
    [rig, goTo],
  );
  const stopFlight = useCallback(() => {
    if (!canOverviewRef.current || rig.phase !== "FLIGHT") return;
    twistTreeRig(rig, 0);
    endTreeDrag(rig, null, boundsRef.current, useDeviceStore.getState().reducedMotion);
    applyPose();
  }, [rig, applyPose]);

  // MFW-174: the rail of the navigator. A layout effect: it is there before the first paint of the navigator.
  useLayoutEffect(() => {
    if (!canTravel) return;
    const clamp = (depth: number) => Math.min(Math.max(depth, boundsRef.current.minDepth), boundsRef.current.maxDepth);
    const release = () => {
      if (!heldRef.current) return;
      heldRef.current = false;
      const b = bandAtDepth(M, bandCountRef.current, destination(rig).depth);
      if (useUIStore.getState().treeOverview) grownBandRef.current = b; // the overview opened under the finger: it stays
      getZonePagination().setCurrentStretch(b);
      reportTravel();
    };
    const unregister = registerTreeTravel({
      metrics: M,
      view: travelState.view,
      destination: () => destination(rig).depth,
      subscribe(listener) {
        travelState.listeners.add(listener);
        return () => travelState.listeners.delete(listener);
      },
      hold(depth, fly) {
        if (openRef.current || !Number.isFinite(depth)) return;
        onUserMove?.();
        heldRef.current = true;
        if (fly) {
          flyTo({ yawRad: destination(rig).yawRad, depth: clamp(depth) });
        } else {
          placeTreeRigAtDepth(rig, clamp(depth));
          applyPose();
        }
        drawUnderCamera();
      },
      release,
      flyTo(depth) {
        onUserMove?.();
        flyToDepth(depth);
      },
    });
    return () => {
      release();
      unregister();
    };
  }, [canTravel, rig, travelState, heldRef, onUserMove, flyTo, flyToDepth, applyPose, drawUnderCamera, reportTravel]);
  const trackTravel = useCallback(() => {
    drawUnderCamera();
    reportTravel();
  }, [drawUnderCamera, reportTravel]);

  const onPress = useCallback(() => {
    pressedInOverviewRef.current = openRef.current;
    resetOverviewPull(pull);
  }, [pull]);
  const onPointerUpAt = useCallback((x: number, y: number) => {
    upPointRef.current.x = x;
    upPointRef.current.y = y;
  }, []);
  const swallowsClick = useCallback(() => pressedInOverviewRef.current, []);

  return {
    getRig,
    rigHandleRef,
    keyLightRef,
    bounds: overviewOpen ? overviewBounds : bounds,
    onAction,
    onCameraCreated,
    onBandChange,
    getCamera,
    getRise, // MFW-109
    riseGroupRef, // MFW-109
    flyToTreeSlot, // MFW-111
    stopFlight, // MFW-175
    // MFW-173
    flyToDepth,
    overviewBand,
    overviewOpen,
    stepView,
    getOverviewShare,
    onPress,
    onPointerUpAt,
    swallowsClick,
    // MFW-174
    passingBand: travel.passingBand === band ? null : travel.passingBand,
    trackTravel,
  };
}
