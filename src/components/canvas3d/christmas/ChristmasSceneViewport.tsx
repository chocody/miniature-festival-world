"use client";

import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, type JSX, type PointerEvent, type Ref } from "react";
import { OrthographicCamera } from "three";
import { SCENE_CAMERA_FAR, SCENE_CAMERA_NEAR, SCENE_CAMERA_ZOOM } from "@/config/camera.config";
import { CHRISTMAS_LIGHT_PRESETS } from "@/config/events/christmas.look.config";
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
import { getCanvasDprRange } from "@/core/performance/renderPixelRatio";
import { growingTreeLayout, growingTreeView } from "@/core/world/growingTreeLayout";
import { getZonePagination } from "@/services/api/zonePagination";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { SceneLightRig } from "../SceneLightRig";
import { CANVAS_GL_OPTIONS } from "../sceneLook";
import { getSceneRenderSettings } from "../sceneRenderSettings";
import { CHRISTMAS_CAMERA_OFFSET } from "./christmasCamera";
import { ChristmasHeroOrnament } from "./ChristmasHeroOrnament";
import { CHRISTMAS_SCENE_CANVAS_LABEL, CHRISTMAS_SCENE_SECTION_LABEL } from "./christmasSceneNames";
import { ChristmasTreeScene } from "./ChristmasTreeScene";
import { TreeCameraRig } from "./TreeCameraRig";
import { useChristmasHeroView } from "./useChristmasHeroView";
import { useTreeCamera } from "./useTreeCamera";

/*
 * MFW-100: the Christmas 3D viewport, its own lazy chunk (FlowRoot). It reuses the shared render settings, light rig and input
 * separator, and never imports the river scene (canvas3d/index.tsx), models/loyKrathong/ or the `@/core/world` barrel
 * (tests/unit/christmas-scene-import-graph.test.ts). MFW-106: in CUSTOMIZE the chosen ornament is a full-LOD hero in front of the tree
 * (drag / pinch / buttons rotate and zoom it). MFW-103: the tree camera rig (useTreeCamera + TreeCameraRig) orbits and travels in
 * WORLD_EXPLORE and returns to the hero framing in CUSTOMIZE; hang mode is a later L16 card.
 */

/** Stable `<Canvas camera>` options (module level: a re-render never re-applies them). */
const CHRISTMAS_CANVAS_CAMERA = Object.freeze({
  position: [...CHRISTMAS_CAMERA_OFFSET] as [number, number, number],
  zoom: SCENE_CAMERA_ZOOM,
  near: SCENE_CAMERA_NEAR,
  far: SCENE_CAMERA_FAR,
});

function pointSample(event: PointerEvent<HTMLElement>): PointerSample {
  return { pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, target: null };
}

/** Fills a reused sample (pointer moves: no allocation per event). The separator never retains it. */
function fillPointSample(event: PointerEvent<HTMLElement>, out: PointerSample): PointerSample {
  out.pointerId = event.pointerId;
  out.x = event.clientX;
  out.y = event.clientY;
  out.time = event.timeStamp;
  out.target = null;
  return out;
}

export interface ChristmasSceneViewportProps {
  readonly mode: InteractionMode | null;
  /** The customizer's rotate / zoom buttons (CUSTOMIZE only). */
  readonly viewControlRef?: Ref<CustomizeViewControl>;
  /** The customizer hero design; default ORNAMENT_DEFAULT_DESIGN. The store is read by FlowRoot (this chunk never imports it). */
  readonly heroDesign?: OrnamentDesignId;
}

export function ChristmasSceneViewport({ mode, viewControlRef, heroDesign }: ChristmasSceneViewportProps): JSX.Element | null {
  const profiled = useDeviceStore((s) => s.profiled);
  const webglAvailable = useDeviceStore((s) => s.webglAvailable);
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const zoneCount = useWorldStore((s) => s.zoneCount);
  const currentZoneId = useWorldStore((s) => s.currentZoneId);
  const lightPreset = useResolvedLightPreset();
  const sceneShown = profiled && webglAvailable;

  const view = useMemo(() => growingTreeView(CHRISTMAS_TREE, zoneCount, currentZoneId), [zoneCount, currentZoneId]);
  const { bandCount, band } = view;
  const layout = useMemo(
    () => growingTreeLayout(CHRISTMAS_TREE, { bandCount, band }, ZONE_STREAM_LOAD_RADIUS, CHRISTMAS_STAR_HEIGHT),
    [bandCount, band],
  );
  const focusY = layout.focusY; // the CUSTOMIZE hero sits on the camera axis above this focus (MFW-106)

  const sectionRef = useRef<HTMLElement>(null);
  const cam = useTreeCamera({ sectionRef, mode, bandCount, band, currentZoneId, sceneShown });
  const moveSampleRef = useRef<PointerSample | null>(null);
  const inputSeparatorRef = useRef<{ mode: InteractionMode; input: InputSeparator } | null>(null);

  // The tree streams the bands of ZONE_STREAM_LOAD_RADIUS on each side while the scene is mounted (0 after).
  useEffect(() => {
    if (!sceneShown) return;
    const pagination = getZonePagination();
    pagination.setStreamRadius(ZONE_STREAM_LOAD_RADIUS);
    return () => pagination.setStreamRadius(0);
  }, [sceneShown]);

  const hero = useChristmasHeroView(mode, viewControlRef);
  const camOnAction = cam.onAction;
  // CUSTOMIZE gestures turn / zoom the hero (MFW-106); WORLD_EXPLORE gestures move the tree camera (MFW-103). Each gates itself.
  const onAction = useCallback(
    (action: InteractionAction) => {
      hero.handleAction(action);
      camOnAction(action);
    },
    [hero, camOnAction],
  );

  const canvasDpr = useMemo(
    () => (sceneShown ? getCanvasDprRange(qualityTier, typeof screen === "undefined" ? 0 : screen.width * screen.height) : null),
    [sceneShown, qualityTier],
  );

  if (!sceneShown) return null;

  function handlePointerDown(event: PointerEvent<HTMLElement>) {
    if (!mode) return;
    if (inputSeparatorRef.current?.mode !== mode) {
      inputSeparatorRef.current = { mode, input: createInputSeparator(mode, onAction) };
    }
    inputSeparatorRef.current.input.pointerDown(pointSample(event));
    if (capturesOnPointerDown(mode)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    } else if (mode === "WORLD_EXPLORE" && event.target instanceof Element && event.target !== event.currentTarget) {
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
    if (inputSeparatorRef.current?.mode !== mode) return;
    const { input } = inputSeparatorRef.current;
    const sample = (moveSampleRef.current ??= { pointerId: 0, x: 0, y: 0, time: 0, target: null });
    input.pointerMove(fillPointSample(event, sample));
    if (mode === "WORLD_EXPLORE" && input.isDragging(event.pointerId) && !event.currentTarget.hasPointerCapture(event.pointerId)) {
      try {
        event.currentTarget.setPointerCapture(event.pointerId); // the drag keeps tracking outside the viewport
      } catch {
        // the pointer is no longer active (e.g. released between events): nothing to capture
      }
    }
  }

  function handlePointerUp(event: PointerEvent<HTMLElement>) {
    if (inputSeparatorRef.current?.mode !== mode) return;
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
      data-quality-tier={qualityTier}
      data-light-preset={lightPreset}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      data-interaction-mode={mode ?? undefined}
      data-camera-locked={mode ? String(isCameraLocked(mode, "TREE")) : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
    >
      <Canvas
        key={settings.antialias ? "aa-on" : "aa-off"}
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
          band={band}
          reportBands={currentZoneId !== null}
          onBandChange={cam.onBandChange}
          reducedMotion={reducedMotion}
          handleRef={cam.rigHandleRef}
          keyLightRef={cam.keyLightRef}
          lightPreset={lightPreset}
          lightPresets={CHRISTMAS_LIGHT_PRESETS}
        />
        <ChristmasTreeScene layout={layout} shadows={settings.shadows} />
        {mode === "CUSTOMIZE" && <ChristmasHeroOrnament design={heroDesign ?? ORNAMENT_DEFAULT_DESIGN} focusY={focusY} control={hero.control} />}
      </Canvas>
    </section>
  );
}
