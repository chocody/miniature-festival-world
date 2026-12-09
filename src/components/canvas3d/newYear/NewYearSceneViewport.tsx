"use client";

import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, type JSX, type Ref } from "react";
import { OrthographicCamera } from "three";
import { SCENE_CAMERA_FAR, SCENE_CAMERA_NEAR, SCENE_CAMERA_ZOOM } from "@/config/camera.config";
import { NEW_YEAR_HERO, NEW_YEAR_LIGHT_PRESET } from "@/config/events/newYear.hero.config";
import { LIGHT_PRESETS } from "@/config/look.config";
import { STAR_DEFAULT_DESIGN, type StarDesignId } from "@/config/starDesigns.config";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import type { CustomizeViewControl, InteractionAction, InteractionMode } from "@/core/interaction";
import { getCanvasDprRange } from "@/core/performance/renderPixelRatio";
import { useDeviceStore } from "@/store/useDeviceStore";
import { SceneLightRig } from "../SceneLightRig";
import { CANVAS_GL_OPTIONS } from "../sceneLook";
import { getSceneRenderSettings } from "../sceneRenderSettings";
import { useHeroPointerInput } from "../useHeroPointerInput";
import { useHeroView } from "../useHeroView";
import { NewYearHeroStar } from "./NewYearHeroStar";
import { applyNewYearCameraFraming, NEW_YEAR_SCENE_CANVAS_LABEL, NEW_YEAR_SCENE_SECTION_LABEL } from "./newYearHero";

/*
 * MFW-140 interim shell: the New Year 3D viewport, its own lazy chunk (FlowRoot). It is a night-coloured orthographic canvas with only
 * the customizer hero (story 17-10 adds the plaza, sculpture and sky around the same hero). It never imports the river scene
 * (canvas3d/index.tsx), the Loy Krathong or Christmas modules, the world stores or the zone streaming
 * (tests/unit/new-year-scene-import-graph.test.ts). New Year is night only (N6): the light preset is fixed, never read from the store.
 */

/** Stable `<Canvas camera>` options (module level: a re-render never re-applies them). */
const NEW_YEAR_CANVAS_CAMERA = Object.freeze({
  position: [0, 0, NEW_YEAR_HERO.cameraDistance] as [number, number, number],
  zoom: SCENE_CAMERA_ZOOM,
  near: SCENE_CAMERA_NEAR,
  far: SCENE_CAMERA_FAR,
});

export interface NewYearSceneViewportProps {
  readonly mode: InteractionMode | null;
  /** The customizer's rotate / zoom buttons (CUSTOMIZE only). */
  readonly viewControlRef?: Ref<CustomizeViewControl>;
  /** The customizer hero design; default STAR_DEFAULT_DESIGN. The store is read by FlowRoot (this chunk never imports it). */
  readonly heroDesign?: StarDesignId;
}

export function NewYearSceneViewport({ mode, viewControlRef, heroDesign }: NewYearSceneViewportProps): JSX.Element | null {
  const profiled = useDeviceStore((s) => s.profiled);
  const webglAvailable = useDeviceStore((s) => s.webglAvailable);
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const sceneShown = profiled && webglAvailable;

  const sectionRef = useRef<HTMLElement>(null);
  const cameraRef = useRef<OrthographicCamera | null>(null);
  const invalidateRef = useRef<(() => void) | null>(null);
  const framedZoomRef = useRef(SCENE_CAMERA_ZOOM);

  const hero = useHeroView(mode, viewControlRef);
  const heroAction = hero.handleAction;
  const onAction = useCallback(
    (action: InteractionAction) => {
      heroAction(action);
      const el = sectionRef.current;
      if (el) el.dataset.sceneInput = action.type; // e2e hook: the last gesture action (direct DOM write)
    },
    [heroAction],
  );
  const pointer = useHeroPointerInput(mode, onAction);

  const reframe = useCallback(() => {
    const camera = cameraRef.current;
    if (!camera) return;
    applyNewYearCameraFraming(camera, framedZoomRef.current);
    invalidateRef.current?.();
  }, []);

  // The framed zoom follows the viewport size; applied imperatively, never through React state.
  useEffect(() => {
    const el = sectionRef.current;
    if (!sceneShown || !el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[entries.length - 1]?.contentRect;
      if (!box) return;
      const next = getFramedCameraZoom({ width: box.width, height: box.height }, NEW_YEAR_HERO.frameViewSize);
      el.dataset.cameraZoom = String(next); // direct DOM write: no React re-render per resize (e2e hook)
      if (next === framedZoomRef.current) return;
      framedZoomRef.current = next;
      reframe();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [sceneShown, reframe]);

  const canvasDpr = useMemo(
    () => (sceneShown ? getCanvasDprRange(qualityTier, typeof screen === "undefined" ? 0 : screen.width * screen.height) : null),
    [sceneShown, qualityTier],
  );

  if (!sceneShown) return null;

  const settings = getSceneRenderSettings(qualityTier);

  return (
    <section
      ref={sectionRef}
      aria-label={NEW_YEAR_SCENE_SECTION_LABEL}
      className="relative h-full w-full touch-none select-none overflow-hidden"
      style={{ backgroundColor: LIGHT_PRESETS[NEW_YEAR_LIGHT_PRESET].background }}
      data-new-year-scene=""
      data-quality-tier={qualityTier}
      data-light-preset={NEW_YEAR_LIGHT_PRESET}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      data-interaction-mode={mode ?? undefined}
      onPointerDown={pointer.onPointerDown}
      onPointerMove={pointer.onPointerMove}
      onPointerUp={pointer.onPointerUp}
      onPointerCancel={pointer.onPointerCancel}
    >
      <Canvas
        key={settings.antialias ? "aa-on" : "aa-off"}
        aria-label={NEW_YEAR_SCENE_CANVAS_LABEL}
        orthographic
        camera={NEW_YEAR_CANVAS_CAMERA}
        dpr={canvasDpr ?? settings.dpr}
        gl={settings.antialias ? CANVAS_GL_OPTIONS.on : CANVAS_GL_OPTIONS.off}
        shadows={settings.shadows}
        frameloop="demand"
        onCreated={({ camera, invalidate }) => {
          cameraRef.current = camera instanceof OrthographicCamera ? camera : null;
          invalidateRef.current = invalidate;
          reframe();
        }}
      >
        <SceneLightRig
          preset={NEW_YEAR_LIGHT_PRESET}
          shadows={settings.shadows}
          shadowMapSizePx={settings.shadowMapSizePx}
          presets={LIGHT_PRESETS}
        />
        {mode === "CUSTOMIZE" && <NewYearHeroStar design={heroDesign ?? STAR_DEFAULT_DESIGN} control={hero.control} />}
      </Canvas>
    </section>
  );
}
