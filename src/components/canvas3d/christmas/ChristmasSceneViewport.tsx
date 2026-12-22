"use client";

import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, type JSX, type PointerEvent, type Ref, type RefObject } from "react";
import { OrthographicCamera, type InstancedMesh } from "three";
import { SCENE_CAMERA_FAR, SCENE_CAMERA_NEAR, SCENE_CAMERA_ZOOM } from "@/config/camera.config";
import { CHRISTMAS_LIGHT_PRESETS } from "@/config/events/christmas.look.config";
import { CHRISTMAS_OVERVIEW_BAND_RADIUS, CHRISTMAS_OVERVIEW_FAR_AT } from "@/config/events/christmas.overview.config";
import { CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ORNAMENT_DEFAULT_DESIGN, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { useResolvedLightPreset } from "@/components/ui/useResolvedLightPreset";
import {
  capturesOnPointerDown,
  createInputSeparator,
  isCameraLocked,
  type CustomizeViewControl,
  type InputSeparator,
  type InteractionAction,
  type InteractionMode,
  type PointerSample,
} from "@/core/interaction";
import type { NormalizedCylindricalCoord } from "@/core/coordinates/CylindricalCoord";
import { getCanvasDprRange } from "@/core/performance/renderPixelRatio";
import type { TreeSlot } from "@/core/ritual/ritualStateMachine";
import { growingTreeLayout, growingTreeView } from "@/core/world/growingTreeLayout";
import { getZonePagination } from "@/services/api/zonePagination";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { useWorldStore } from "@/store/useWorldStore";
import { SceneLightRig } from "../SceneLightRig";
import { fillPointSample, pointSample } from "../useHeroPointerInput";
import { useHeroView } from "../useHeroView";
import { CANVAS_GL_OPTIONS } from "../sceneLook";
import { getSceneRenderSettings } from "../sceneRenderSettings";
import { CHRISTMAS_CAMERA_OFFSET } from "./christmasCamera";
import { ChristmasGuidingStar, type ChristmasGuidingStarHandle, type GuidingStarFrameTick } from "./ChristmasGuidingStar"; // MFW-170
import { ChristmasHangMesh, type ChristmasHangMeshHandle } from "./ChristmasHangMesh";
import { ChristmasHangMotion, type HangFrameTick } from "./ChristmasHangMotion";
import { ChristmasHeroOrnament } from "./ChristmasHeroOrnament";
import { ChristmasOwnPoints, type OwnPointsFrameTick } from "./ChristmasOwnPoints"; // MFW-173
import { ChristmasSnow, type SnowFrameTick } from "./ChristmasSnow"; // MFW-123
import { CHRISTMAS_SCENE_CANVAS_LABEL, CHRISTMAS_SCENE_SECTION_LABEL } from "./christmasSceneNames";
import { ChristmasTreeLights, type ChristmasTreeLightsHandle, type TreeLightFrameTick } from "./ChristmasTreeLights"; // MFW-169
import { ChristmasTreeScene } from "./ChristmasTreeScene";
import type { ChristmasOrnamentInspectProps } from "./ornamentInspect";
import type { ChristmasOrnamentMarkProps, OrnamentFrameTick } from "./ornamentMark";
import { TreeCameraRig } from "./TreeCameraRig";
import { useChristmasFindMy } from "./useChristmasFindMy";
import { useGiftCancel, useGiftFlight, type ChristmasGiftProps } from "./useGiftFlight"; // MFW-175
// MFW-114
import { ChristmasVillageTaps, useChristmasVillageTaps } from "./ChristmasVillageTaps";
import { useTreeCamera } from "./useTreeCamera";
import { hangMeshWanted, useOpenHangBand, useTreeHang } from "./useTreeHang";

/*
 * MFW-100: the Christmas 3D viewport, its own lazy chunk (FlowRoot). It reuses the shared render settings, light rig and input
 * separator, and never imports the river scene (canvas3d/index.tsx), models/loyKrathong/ or the `@/core/world` barrel
 * (tests/unit/christmas-scene-import-graph.test.ts). MFW-106: in CUSTOMIZE the chosen ornament is a full-LOD hero in front of the tree
 * (drag / pinch / buttons rotate and zoom it). MFW-103: the tree camera rig (useTreeCamera + TreeCameraRig) orbits and travels in
 * WORLD_EXPLORE and returns to the hero framing in CUSTOMIZE. MFW-107: hang mode in RITUAL_RELEASE — the camera stays on the open band
 * (a virtual band N + 1 when band N is full: a display override, never stored), orbits freely, and a ghost shows the slot a tap or
 * the hang button hangs on; the one hang mesh then shows the landing and the visitor's own ornament. MFW-108: the ornament flies to its
 * slot, sparkles and swings (ChristmasHangMotion, ticked by the rig's frame); a save the server moved to another band moves the hang
 * band there (the tree grows at once and the camera follows).
 */

/** Stable `<Canvas camera>` options (module level: a re-render never re-applies them). */
const CHRISTMAS_CANVAS_CAMERA = Object.freeze({
  position: [...CHRISTMAS_CAMERA_OFFSET] as [number, number, number],
  zoom: SCENE_CAMERA_ZOOM,
  near: SCENE_CAMERA_NEAR,
  far: SCENE_CAMERA_FAR,
});

export interface ChristmasSceneViewportProps {
  readonly mode: InteractionMode | null;
  /** The customizer's rotate / zoom buttons (CUSTOMIZE only). */
  readonly viewControlRef?: Ref<CustomizeViewControl>;
  /** The customizer hero design; default ORNAMENT_DEFAULT_DESIGN. The store is read by FlowRoot (this chunk never imports it). */
  readonly heroDesign?: OrnamentDesignId;
  /** MFW-107: the current hang ghost slot (null without one), read by the hang button through FlowRoot. */
  readonly hangGhostRef?: RefObject<TreeSlot | null>;
  /** MFW-107: a tap on the tree resolved to a free slot (RITUAL_RELEASE). Only the parametric slot leaves the 3D layer (A). */
  readonly onHang?: (slot: TreeSlot) => void;
  /** MFW-107: fired when a hang ghost appears (true) or goes (false); the tree's hang button waits for it. */
  readonly onHangGhostReady?: (ready: boolean) => void;
  /** MFW-112: ornament tap-to-inspect, passed by FlowRoot only in WORLD_EXPLORE (hang mode never gets it). */
  readonly ornamentInspect?: ChristmasOrnamentInspectProps;
  /** MFW-175: the flight to a gift's ornament, passed by FlowRoot only in WORLD_EXPLORE. */
  readonly gift?: ChristmasGiftProps;
}

export function ChristmasSceneViewport({
  mode,
  viewControlRef,
  heroDesign,
  hangGhostRef,
  onHang,
  onHangGhostReady,
  ornamentInspect,
  gift,
}: ChristmasSceneViewportProps): JSX.Element | null {
  const profiled = useDeviceStore((s) => s.profiled);
  const webglAvailable = useDeviceStore((s) => s.webglAvailable);
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const zoneCount = useWorldStore((s) => s.zoneCount);
  const currentZoneId = useWorldStore((s) => s.currentZoneId);
  const streamedZoneItems = useWorldStore((s) => s.streamedZoneItems);
  const ritual = useUIStore((s) => s.ritual);
  const lightPreset = useResolvedLightPreset();
  const sceneShown = profiled && webglAvailable;

  const storeView = useMemo(() => growingTreeView(CHRISTMAS_TREE, zoneCount, currentZoneId), [zoneCount, currentZoneId]);
  // MFW-107: while hanging the view is the open band (a virtual band N + 1 shows one more band); never written to the store.
  // MFW-108: a save on another band (server move) moves the hang band there.
  const hang = useOpenHangBand(mode, storeView.bandCount, streamedZoneItems, ritual.phase, ritual.saved?.zoneId ?? null);
  const view = useMemo(
    () =>
      hang === null
        ? storeView
        : hang.virtual
          ? { bandCount: hang.band, band: hang.band }
          : { bandCount: storeView.bandCount, band: hang.band },
    [hang, storeView],
  );
  const { bandCount, band } = view;
  const sectionRef = useRef<HTMLElement>(null);
  // MFW-170: a small star leads the way to an ornament (Find My) and goes when the visitor takes the camera.
  const guidingStarRef = useRef<ChristmasGuidingStarHandle | null>(null);
  const guidingStarTickRef = useRef<GuidingStarFrameTick | null>(null);
  const { cancelGift, leadingRef } = useGiftCancel(gift); // MFW-175: whoever takes the camera or the star ends a gift
  const leadStarTo = useCallback(
    (coord: NormalizedCylindricalCoord) => {
      cancelGift();
      guidingStarRef.current?.leadTo(coord);
    },
    [cancelGift],
  );
  const onUserMove = useCallback(() => {
    cancelGift();
    guidingStarRef.current?.cancel();
  }, [cancelGift]);
  const cam = useTreeCamera({ sectionRef, mode, bandCount, band, currentZoneId, sceneShown, hangBand: hang?.band ?? null, onUserMove });
  // MFW-173: an overview adds the bands around its middle as plain tiers; the streamed window stays the visitor's.
  // MFW-174: while the rail or a long flight passes bands, the tiers under the camera are drawn, without their ornaments.
  const { overviewBand, overviewOpen, passingBand } = cam;
  const layout = useMemo(
    () =>
      growingTreeLayout(
        CHRISTMAS_TREE,
        { bandCount, band },
        ZONE_STREAM_LOAD_RADIUS,
        CHRISTMAS_STAR_HEIGHT,
        overviewBand === null ? null : { band: overviewBand, radius: CHRISTMAS_OVERVIEW_BAND_RADIUS, open: overviewOpen },
        passingBand,
      ),
    [bandCount, band, overviewBand, overviewOpen, passingBand],
  );
  const focusY = layout.focusY; // the CUSTOMIZE hero sits on the camera axis above this focus (MFW-106)
  const ownPointsTickRef = useRef<OwnPointsFrameTick | null>(null);
  const plainSkirtRef = useRef<InstancedMesh | null>(null);
  const { getOverviewShare, getCamera, trackTravel } = cam;

  // MFW-111: Find My flies to the ornament (band + yaw, the shorter way) and marks it; the mark's cue rides TreeCameraRig's frame.
  const findMy = useChristmasFindMy({ mode, sceneShown, flyToTreeSlot: cam.flyToTreeSlot, leadStarTo });
  const canvasKey = getSceneRenderSettings(qualityTier).antialias ? "aa-on" : "aa-off";
  useGiftFlight({ gift, leadingRef, guidingStarRef, flyToTreeSlot: cam.flyToTreeSlot, stopFlight: cam.stopFlight, canvasKey }); // MFW-175
  const ornamentTickRef = useRef<OrnamentFrameTick | null>(null);
  const hangTickRef = useRef<HangFrameTick | null>(null); // MFW-108
  const snowTickRef = useRef<SnowFrameTick | null>(null); // MFW-123
  // MFW-114: village taps (houses, pines, lamps, empty snow) reuse the pooled reactions; their tick rides the rig's frame too.
  // MFW-169: a tap on the tree body sends a wave up the fairy lights (WORLD_EXPLORE only, like every plaza tap).
  const treeLightsRef = useRef<ChristmasTreeLightsHandle | null>(null);
  const treeLightsTickRef = useRef<TreeLightFrameTick | null>(null);
  const onTreeTapped = useCallback(() => treeLightsRef.current?.startWave(), []);
  const villageTaps = useChristmasVillageTaps(mode, sectionRef, onTreeTapped);
  const { tickRef: villageTickRef, plazaTaps, pineMeshes } = villageTaps;
  // /MFW-114
  // All ticks run every frame (no short-circuit); any of them asks for another frame.
  const onRigFrame = useCallback(
    (nowMs: number, flying: boolean) => {
      trackTravel(); // MFW-174: first, it may change what this frame draws
      const g = guidingStarTickRef.current?.(nowMs, flying) ?? false; // MFW-170
      // The mark waits for the star: its bounce starts when the star lands.
      const a = ornamentTickRef.current?.(nowMs, flying || (guidingStarRef.current?.isLeading() ?? false)) ?? false;
      const b = hangTickRef.current?.(nowMs) ?? false;
      const c = villageTickRef.current?.() ?? false;
      const s = snowTickRef.current?.(nowMs) ?? false; // MFW-123
      const l = treeLightsTickRef.current?.(nowMs) ?? false; // MFW-169
      // MFW-173: both only follow the view, which asks for its own frames.
      const share = getOverviewShare();
      const far = share > CHRISTMAS_OVERVIEW_FAR_AT;
      treeLightsRef.current?.setFar(far);
      if (plainSkirtRef.current) plainSkirtRef.current.visible = far;
      ownPointsTickRef.current?.(getCamera()?.zoom ?? 1, share);
      return a || b || c || s || l || g;
    },
    [villageTickRef, getOverviewShare, getCamera, trackTravel],
  );
  const ornamentMark = useMemo<ChristmasOrnamentMarkProps>(
    () => ({ markedId: findMy.markedId, requestId: findMy.requestId, tickRef: ornamentTickRef }),
    [findMy.markedId, findMy.requestId],
  );
  const hangMeshRef = useRef<ChristmasHangMeshHandle | null>(null);
  const hangControls = useTreeHang({
    sectionRef,
    mode,
    hang,
    displayBandCount: bandCount,
    getCamera: cam.getCamera,
    meshRef: hangMeshRef,
    ghostRef: hangGhostRef,
    onHang,
    onGhostReady: onHangGhostReady,
  });
  // Hang mode needs band N (the newest band) in the stream: a visitor who travelled away before creating brings it back, so the open
  // band resolves and the camera flies there (otherwise the ghost never appears; the panel's bounded wait is the last resort).
  const newestBand = storeView.bandCount;
  const bringNewestBand =
    sceneShown &&
    mode === "RITUAL_RELEASE" &&
    ritual.phase === "IDLE" &&
    zoneCount !== null &&
    currentZoneId !== null &&
    currentZoneId !== newestBand &&
    streamedZoneItems[newestBand] === undefined;
  useEffect(() => {
    if (bringNewestBand) getZonePagination().setCurrentStretch(newestBand);
  }, [bringNewestBand, newestBand]);
  // Perf: the hang mesh and its own ornament assets mount only when there is something to show.
  const showHangMesh = hangMeshWanted(mode, ritual, bandCount, streamedZoneItems);
  const moveSampleRef = useRef<PointerSample | null>(null);
  const inputSeparatorRef = useRef<{ mode: InteractionMode; input: InputSeparator } | null>(null);

  // The tree streams the bands of ZONE_STREAM_LOAD_RADIUS on each side while the scene is mounted (0 after).
  useEffect(() => {
    if (!sceneShown) return;
    const pagination = getZonePagination();
    pagination.setStreamRadius(ZONE_STREAM_LOAD_RADIUS);
    return () => pagination.setStreamRadius(0);
  }, [sceneShown]);

  const hero = useHeroView(mode, viewControlRef);
  const camOnAction = cam.onAction;
  const hangOnAction = hangControls.onAction;
  // CUSTOMIZE gestures turn / zoom the hero (MFW-106); WORLD_EXPLORE gestures move the tree camera (MFW-103); in RITUAL_RELEASE they
  // move the camera and a tap hangs (MFW-107). Each gates itself.
  const onAction = useCallback(
    (action: InteractionAction) => {
      hero.handleAction(action);
      camOnAction(action);
      hangOnAction(action);
    },
    [hero, camOnAction, hangOnAction],
  );

  const canvasDpr = useMemo(
    () => (sceneShown ? getCanvasDprRange(qualityTier, typeof screen === "undefined" ? 0 : screen.width * screen.height) : null),
    [sceneShown, qualityTier],
  );

  if (!sceneShown) return null;

  // MFW-107: hang mode reuses the WORLD_EXPLORE gestures (orbit, pinch, tap); the separator cache stays keyed by the real mode.
  const gestureMode: InteractionMode | null = mode === "RITUAL_RELEASE" ? "WORLD_EXPLORE" : mode;

  function handlePointerDown(event: PointerEvent<HTMLElement>) {
    if (!mode || !gestureMode) return;
    hangControls.measure();
    cam.onPress(); // MFW-173
    if (inputSeparatorRef.current?.mode !== mode) {
      inputSeparatorRef.current = { mode, input: createInputSeparator(gestureMode, onAction) };
    }
    inputSeparatorRef.current.input.pointerDown(pointSample(event));
    if (capturesOnPointerDown(gestureMode)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    } else if (
      gestureMode === "WORLD_EXPLORE" && // MFW-107: also while hanging (the same orbit / tap gestures)
      event.target instanceof Element &&
      event.target !== event.currentTarget
    ) {
      // Capture on the pressed element (the canvas), never on the section (MFW-59: a tap's click must still reach
      // the canvas so R3F sees it). Moves and the release keep bubbling to the section over HUD overlays or off-window.
      try {
        event.target.setPointerCapture(event.pointerId);
      } catch {
        // the pointer is no longer active: nothing to capture
      }
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "mouse" && event.buttons === 0) hangControls.onHover(event.clientX, event.clientY);
    if (inputSeparatorRef.current?.mode !== mode) return;
    const { input } = inputSeparatorRef.current;
    const sample = (moveSampleRef.current ??= { pointerId: 0, x: 0, y: 0, time: 0, target: null });
    input.pointerMove(fillPointSample(event, sample));
    if (
      gestureMode === "WORLD_EXPLORE" &&
      input.isDragging(event.pointerId) &&
      !event.currentTarget.hasPointerCapture(event.pointerId)
    ) {
      try {
        event.currentTarget.setPointerCapture(event.pointerId); // the drag keeps tracking outside the viewport
      } catch {
        // the pointer is no longer active (e.g. released between events): nothing to capture
      }
    }
  }

  function handlePointerUp(event: PointerEvent<HTMLElement>) {
    if (inputSeparatorRef.current?.mode !== mode) return;
    hangControls.onPointerUpAt(event.clientX, event.clientY); // the tap point stays in the 3D layer (A)
    cam.onPointerUpAt(event.clientX, event.clientY); // MFW-173: likewise
    inputSeparatorRef.current.input.pointerUp(pointSample(event));
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function handlePointerCancel(event: PointerEvent<HTMLElement>) {
    if (inputSeparatorRef.current?.mode === mode) inputSeparatorRef.current.input.pointerCancel(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  const settings = getSceneRenderSettings(qualityTier);

  return (
    <section
      ref={sectionRef}
      aria-label={CHRISTMAS_SCENE_SECTION_LABEL}
      className="relative h-full w-full touch-none select-none overflow-hidden"
      style={{ backgroundColor: CHRISTMAS_LIGHT_PRESETS[lightPreset].background }}
      data-christmas-scene=""
      data-tree-band-count={layout.bandCount}
      data-tree-current-band={layout.band}
      data-tree-mounted-bands={layout.mountedBands.join(",")}
      data-tree-plain-bands={layout.plainBands.length > 0 ? layout.plainBands.join(",") : undefined}
      data-tree-passing-band={passingBand ?? undefined}
      data-quality-tier={qualityTier}
      data-light-preset={lightPreset}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      data-interaction-mode={mode ?? undefined}
      data-camera-locked={mode ? String(isCameraLocked(mode, "TREE")) : undefined}
      data-hang-band={hang?.band}
      data-hang-band-virtual={hang ? String(hang.virtual) : undefined}
      onPointerEnter={hangControls.measure}
      onPointerLeave={hangControls.onHoverEnd}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      // MFW-173: a tap in the overview only dives; its click never reaches the ornaments, the tree, the village or the snow.
      onClickCapture={(event) => {
        if (cam.swallowsClick()) event.stopPropagation();
      }}
    >
      <Canvas
        key={canvasKey}
        aria-label={CHRISTMAS_SCENE_CANVAS_LABEL}
        orthographic
        camera={CHRISTMAS_CANVAS_CAMERA}
        dpr={canvasDpr ?? settings.dpr}
        gl={settings.antialias ? CANVAS_GL_OPTIONS.on : CANVAS_GL_OPTIONS.off}
        shadows={settings.shadows}
        frameloop="demand"
        onCreated={({ camera, invalidate }) => cam.onCameraCreated(camera instanceof OrthographicCamera ? camera : null, invalidate)}
      >
        <SceneLightRig
          preset={lightPreset}
          shadows={settings.shadows}
          shadowMapSizePx={settings.shadowMapSizePx}
          keyLightRef={cam.keyLightRef}
          presets={CHRISTMAS_LIGHT_PRESETS}
        />
        <TreeCameraRig
          getRig={cam.getRig}
          bounds={cam.bounds}
          bandCount={bandCount}
          band={overviewOpen ? (overviewBand ?? band) : band}
          reportBands={currentZoneId !== null}
          stepView={cam.stepView} // MFW-173
          onBandChange={cam.onBandChange}
          reducedMotion={reducedMotion}
          handleRef={cam.rigHandleRef}
          keyLightRef={cam.keyLightRef}
          lightPreset={lightPreset}
          lightPresets={CHRISTMAS_LIGHT_PRESETS}
          onPoseApplied={hangControls.onPoseApplied}
          getRise={cam.getRise} // MFW-109
          riseGroupRef={cam.riseGroupRef} // MFW-109
          onFrame={onRigFrame} // MFW-111
        />
        {/* MFW-109: the hang mesh is a child of the tree's rise group (it rises with the tree). */}
        <ChristmasTreeScene
          layout={layout}
          overview={overviewOpen}
          plainSkirtRef={plainSkirtRef}
          shadows={settings.shadows}
          ornamentInspect={mode === "WORLD_EXPLORE" ? ornamentInspect : undefined}
          riseGroupRef={cam.riseGroupRef}
          ornamentMark={ornamentMark}
          plazaTaps={plazaTaps} // MFW-114
          pineMeshes={pineMeshes} // MFW-114
        >
          {showHangMesh && (
            <ChristmasHangMesh design={heroDesign ?? ORNAMENT_DEFAULT_DESIGN} bandCount={bandCount} handleRef={hangMeshRef} />
          )}
          {/* MFW-108: the hang flight / swing / sparkle (always mounted: its pools and mesh live per canvas and tier). */}
          <ChristmasHangMotion mode={mode} bandCount={bandCount} meshRef={hangMeshRef} tickRef={hangTickRef} sectionRef={sectionRef} />
          {/* MFW-169: the fairy lights rise with the tree too. */}
          <ChristmasTreeLights
            layout={layout}
            lightPreset={lightPreset}
            getCamera={cam.getCamera}
            handleRef={treeLightsRef}
            tickRef={treeLightsTickRef}
            sectionRef={sectionRef}
          />
          {/* MFW-173: this device's own ornaments, only while the overview shows. */}
          {overviewBand !== null && <ChristmasOwnPoints bandCount={bandCount} lightPreset={lightPreset} tickRef={ownPointsTickRef} />}
          {/* MFW-170: the star that leads the way to an ornament. */}
          <ChristmasGuidingStar
            enabled={mode === "WORLD_EXPLORE"}
            bandCount={bandCount}
            lightPreset={lightPreset}
            getRig={cam.getRig}
            getRise={cam.getRise}
            getCamera={cam.getCamera}
            handleRef={guidingStarRef}
            tickRef={guidingStarTickRef}
            sectionRef={sectionRef}
          />
        </ChristmasTreeScene>
        {/* MFW-114: at the Canvas root (tap points are in the ground's parent space, the scene), not in the rise group. */}
        <ChristmasVillageTaps control={villageTaps} baseMounted={layout.baseMounted} />
        {/* MFW-123: the snowfall at the Canvas root, not in the rise group (the ground never moves). MFW-173: it makes room for plain bands. */}
        <ChristmasSnow visible={layout.baseMounted && layout.plainBands.length === 0} lightPreset={lightPreset} tickRef={snowTickRef} sectionRef={sectionRef} />
        {mode === "CUSTOMIZE" && <ChristmasHeroOrnament design={heroDesign ?? ORNAMENT_DEFAULT_DESIGN} focusY={focusY} control={hero.control} />}
      </Canvas>
    </section>
  );
}
