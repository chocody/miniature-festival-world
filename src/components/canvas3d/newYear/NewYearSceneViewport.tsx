"use client";

import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type JSX, type PointerEvent, type Ref, type RefObject } from "react";
import { OrthographicCamera, type InstancedMesh } from "three";
import { SCENE_CAMERA_FAR, SCENE_CAMERA_NEAR, SCENE_CAMERA_ZOOM } from "@/config/camera.config";
import { NEW_YEAR_LIGHT_PRESET, NEW_YEAR_LIGHT_PRESETS } from "@/config/events/newYear.look.config";
import { NEW_YEAR_SKY_BACKDROP } from "@/config/events/newYear.scene.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { STAR_DEFAULT_DESIGN, type StarDesignId } from "@/config/starDesigns.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import type { CustomizeViewControl, InteractionAction, InteractionMode } from "@/core/interaction";
import { getCanvasDprRange } from "@/core/performance/renderPixelRatio";
import { isSkyZoomMoving, skyZoomFactor } from "@/core/camera/skyFindMy";
import { skyRigView } from "@/core/camera/skyRig";
import type { SkySlot } from "@/core/ritual/ritualStateMachine";
import type { WishFlightProps } from "@/core/world/wishFlight";
import { sendMeshWanted, sendView, skyGhostKey } from "@/core/world/skySend";
import { skyBackdropLayout } from "@/core/world/skyBackdrop";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { useWorldStore } from "@/store/useWorldStore";
import { SceneLightRig } from "../SceneLightRig";
import { CANVAS_GL_OPTIONS } from "../sceneLook";
import { getSceneRenderSettings } from "../sceneRenderSettings";
import { useHeroPointerInput } from "../useHeroPointerInput";
import { useHeroView } from "../useHeroView";
import { NewYearConstellations } from "./NewYearConstellations";
import { NewYearEnvironment } from "./NewYearEnvironment";
import { NewYearHeroStar } from "./NewYearHeroStar";
import { NewYearPlazaFx, type NewYearPlazaFxTick } from "./NewYearPlazaFx";
import { NewYearShootingStar, type NewYearShootingStarHandle, type NewYearShootingStarProps, type NewYearShootingStarTick } from "./NewYearShootingStar";
import { NewYearSendGhost, type NewYearSendGhostHandle } from "./NewYearSendGhost";
import { NewYearStarFlight, type NewYearStarFlightTick } from "./NewYearStarFlight";
import { NewYearStars, type NewYearStarsTick } from "./NewYearStars";
import type { NewYearStarInspectProps } from "./starInspect";
import { NewYearVillage } from "./NewYearVillage";
import { applyNewYearCameraPose, applyNewYearSkyPose, newYearCameraPose, newYearSkyLift, NEW_YEAR_SHELL_POSE } from "./newYearCamera";
import { NEW_YEAR_SCENE_CANVAS_LABEL, NEW_YEAR_SCENE_SECTION_LABEL } from "./newYearHero";
import { SkyCameraRig } from "./SkyCameraRig";
import { useSkyCamera } from "./useSkyCamera";
import { useOpenSkyZone, useSkySend } from "./useSkySend";
import { NewYearStarMarkContext } from "./NewYearStarMark";
import type { NewYearStarMarkProps, NewYearStarMarkTick } from "./starMark";
import { useCountdownSky, type CountdownSkyProps } from "./useCountdownSky";
import { useNewYearFindMy } from "./useNewYearFindMy";
import { useNewYearWishFlight } from "./useNewYearWishFlight";
import { usePlazaTurn } from "./usePlazaTurn";
import { useShootingStarTap } from "./useShootingStarTap";

/*
 * The New Year 3D viewport, its own lazy chunk (FlowRoot; MFW-140). MFW-135 (story 17-10): a static night scene shell — the
 * snow-free plaza, the clay "2027" on its plinth and the sky backdrop over the streamed zone window (placed by the 17-4 model) — in
 * every mode, plus the customizer hero in CUSTOMIZE. Two static camera poses (HERO in CUSTOMIZE, SHELL elsewhere; an instant cut, so
 * reduced motion needs no branch). MFW-137 (17-12): outside CUSTOMIZE the sky camera rig (SkyCameraRig, useSkyCamera) travels up through the zones; its default view is the SHELL pose. It reuses the shared shell helpers (SceneLightRig, sceneLook,
 * sceneRenderSettings, geometry, viewportFraming, renderPixelRatio) and never imports the river scene (canvas3d/index.tsx), the Loy
 * Krathong or Christmas scenes, models or configs, or the `@/core/world` barrel (tests/unit/new-year-scene-import-graph.test.ts).
 * New Year is night only (N6): the light preset is fixed, never read from the store. MFW-149 (17-24): the plaza effects
 * (NewYearPlazaFx: four firework launchpads, the glowing "2027" and its confetti) ride the rig's frame through `onFrame`; taps only
 * in WORLD_EXPLORE. MFW-138 (17-13): the wish stars of the streamed zones (NewYearStars, in every mode) twinkle through a second
 * tick that `onSceneFrame` runs after the plaza fx tick, both every frame (no short-circuit). MFW-141 (17-16): in RITUAL_RELEASE the
 * camera holds the open zone (sendView), a ghost star marks the slot the star will take, and a tap or an upward flick (useSkySend)
 * moves the ghost or sends at it; only the parametric slot leaves the scene (A). MFW-143 (17-18): the wish stars, the background stars and
 * the ghost sit in the environment's rise group, which springs up by one row pitch per zone added (SkyCameraRig steps it). MFW-176 (17-36):
 * a shooting star crosses the free sky now and then (NewYearShootingStar); a tap on it flies to someone's wish (useNewYearWishFlight).
 * MFW-179 (17-39): the countdown digits, a DOM layer, move with the sky (useCountdownSky, after the rig has placed the camera).
 */

/** Stable `<Canvas camera>` options (module level: a re-render never re-applies them). */
const NEW_YEAR_CANVAS_CAMERA = Object.freeze({
  position: [0, 0, NEW_YEAR_SHELL_POSE.distance] as [number, number, number],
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
  /** MFW-172: the "2027" sign is lit; FlowRoot takes it from the countdown's phase. */
  readonly signLit?: boolean;
  /** MFW-148: when the midnight firework show began on the device clock (null = no show); FlowRoot takes it from the countdown. */
  readonly fireworkShowAtMs?: number | null;
  /** MFW-179: the layer of the countdown digits, which moves with the sky (FlowRoot shares it with NewYearCountdown). */
  readonly countdownSky?: CountdownSkyProps;
  /** MFW-145: the star tap and bubble anchor, used in WORLD_EXPLORE only (FlowRoot builds it; undefined = no tap plane). */
  readonly starInspect?: NewYearStarInspectProps;
  /** MFW-176: the shooting star, and the flight to the wish it brings; used in WORLD_EXPLORE only (FlowRoot builds both). */
  readonly shootingStar?: NewYearShootingStarProps;
  readonly wishFlight?: WishFlightProps;
  /** MFW-141: the send ghost slot, read by the ส่งดาว button via FlowRoot. */
  readonly sendGhostRef?: RefObject<SkySlot | null>;
  /** MFW-141: an upward flick at the ghost; only the slot leaves the scene (A). */
  readonly onSend?: (slot: SkySlot) => void;
  /** MFW-141: fired on each change of "a send ghost exists". */
  readonly onSendGhostReady?: (ready: boolean) => void;
}

export function NewYearSceneViewport({
  mode,
  viewControlRef,
  heroDesign,
  signLit = false,
  fireworkShowAtMs = null,
  countdownSky,
  starInspect,
  shootingStar,
  wishFlight,
  sendGhostRef,
  onSend,
  onSendGhostReady,
}: NewYearSceneViewportProps): JSX.Element | null {
  const profiled = useDeviceStore((s) => s.profiled);
  const webglAvailable = useDeviceStore((s) => s.webglAvailable);
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const sceneShown = profiled && webglAvailable;
  const storeZoneCount = useWorldStore((s) => s.zoneCount);
  const currentZoneId = useWorldStore((s) => s.currentZoneId);
  const streamedZoneItems = useWorldStore((s) => s.streamedZoneItems);
  const ritual = useUIStore((s) => s.ritual);
  const ritualPhase = ritual.phase;
  const baseView = useMemo(() => skyRigView(NEW_YEAR_SKY, storeZoneCount, currentZoneId), [storeZoneCount, currentZoneId]);
  // MFW-141: in RITUAL_RELEASE the camera holds the open zone (a virtual N + 1 is a display override, never stored).
  const open = useOpenSkyZone({
    mode,
    sceneShown,
    zoneCount: storeZoneCount === null ? null : baseView.zoneCount,
    currentZoneId,
    streamed: streamedZoneItems,
    ritualPhase,
    savedZoneId: ritual.saved?.zoneId ?? null,
  });
  const view = useMemo(() => sendView(baseView, open), [baseView, open]);
  const skyLayout = useMemo(
    () => skyBackdropLayout(NEW_YEAR_SKY, NEW_YEAR_SKY_BACKDROP, view.zoneCount, view.zone, ZONE_STREAM_LOAD_RADIUS),
    [view],
  );
  const pose = newYearCameraPose(mode);
  const poseRef = useRef(pose);

  const sectionRef = useRef<HTMLElement>(null);
  const cameraRef = useRef<OrthographicCamera | null>(null);
  const invalidateRef = useRef<(() => void) | null>(null);
  const lastBoxRef = useRef<{ width: number; height: number } | null>(null);
  // MFW-149: the plaza effects ride SkyCameraRig's frame (the canvas's one frame loop); the "2027" mesh for the glow.
  const sculptureRef = useRef<InstancedMesh | null>(null);
  const lampPoolsRef = useRef<InstancedMesh | null>(null);
  const backgroundStarsRef = useRef<InstancedMesh | null>(null);
  const plazaFxTickRef = useRef<NewYearPlazaFxTick | null>(null);
  /** MFW-166: the village pine clumps (NewYearVillage sets it; the plaza fx shake writes it). */
  const pineClumpsRef = useRef<InstancedMesh | null>(null);
  // MFW-138: the wish-star twinkle rides the same frame; both ticks run every frame (no short-circuit).
  const starsTickRef = useRef<NewYearStarsTick | null>(null);
  // MFW-144: the Find My star mark runs last, so it beats the twinkle.
  const starMarkTickRef = useRef<NewYearStarMarkTick | null>(null);
  // MFW-142: the star flight (rise, trail, twinkle) and the handle of the ghost mesh it moves.
  const starFlightTickRef = useRef<NewYearStarFlightTick | null>(null);
  const sendGhostHandleRef = useRef<NewYearSendGhostHandle | null>(null);
  // MFW-176: the shooting star and its tap.
  const shootingStarTickRef = useRef<NewYearShootingStarTick | null>(null);
  const shootingStarHandleRef = useRef<NewYearShootingStarHandle | null>(null);
  const starTap = useShootingStarTap(shootingStarHandleRef);
  const zoneCountRef = useRef(view.zoneCount);
  const requestFrame = useCallback(() => invalidateRef.current?.(), []);
  /** The framed zoom of the current pose; the Find My zoom multiplies it. */
  const framedZoomRef = useRef(SCENE_CAMERA_ZOOM);
  const getFramedZoom = useCallback(() => framedZoomRef.current, []);
  const getZoom = useCallback(() => cameraRef.current?.zoom ?? SCENE_CAMERA_ZOOM, []);
  const getCamera = useCallback(() => cameraRef.current, []);
  const getSkyLift = useCallback(() => newYearSkyLift(cameraRef.current, poseRef.current), []);
  // MFW-167: a sideways pan that starts on the plaza turns it (stepped in the scene frame below).
  const turn = usePlazaTurn({ mode, getCamera, getZoom, requestFrame, sectionRef });
  const turnTick = turn.tick;
  const turnAction = turn.onAction;
  const turnDown = turn.pointerDown;
  const sky = useSkyCamera({
    mode,
    sceneShown,
    zoneCount: view.zoneCount,
    zone: view.zone,
    currentZoneId,
    requestFrame,
    getZoom,
  });
  const skyAction = sky.onAction;
  const { getRig: getSkyRig, getPanFlight, getSkyZoom, releaseZoom } = sky;
  const wish = useNewYearWishFlight({
    wish: mode === "WORLD_EXPLORE" ? wishFlight : undefined,
    zoneCount: view.zoneCount,
    releaseZoom,
    getRig: getSkyRig,
    getFlight: sky.getFlight,
    getPanFlight,
    getSkyZoom,
    requestFrame,
  });
  const onSceneFrame = useCallback(() => {
    // Direct DOM write: the countdown digits (NewYearCountdown) are dimmed by it, and the e2e read it.
    const el = sectionRef.current;
    const skyZoom = getSkyZoom().held ? "in" : "out";
    if (el && el.dataset.skyZoom !== skyZoom) el.dataset.skyZoom = skyZoom;
    const turning = turnTick();
    const fx = plazaFxTickRef.current?.() ?? false;
    const stars = starsTickRef.current?.() ?? false;
    const flight = starFlightTickRef.current?.() ?? false;
    const mark = starMarkTickRef.current?.() ?? false;
    const shooting = shootingStarTickRef.current?.() ?? false;
    const toWish = wish.tick();
    return turning || fx || stars || flight || mark || shooting || toWish;
  }, [turnTick, getSkyZoom, wish]);
  // MFW-144: Find My flies to the star, zooms in on it (MFW-178) and marks it (the world store is only read).
  const findMy = useNewYearFindMy({
    mode,
    sceneShown,
    zoneCount: view.zoneCount,
    getRig: getSkyRig,
    getFlight: sky.getFlight,
    getPanFlight,
    getSkyZoom,
    requestFrame,
  });
  const { markedId, requestId, isFlying } = findMy;
  const starMark = useMemo<NewYearStarMarkProps>(
    () => ({ markedId, requestId, tickRef: starMarkTickRef, isFlying }),
    [markedId, requestId, isFlying],
  );
  // MFW-176: no shooting star while the camera flies to a star or stands zoomed in on one.
  const isCameraBusy = useCallback(() => {
    const zoom = getSkyZoom();
    return isFlying() || zoom.held || isSkyZoomMoving(zoom);
  }, [isFlying, getSkyZoom]);
  const getSkyRise = sky.getRise;
  // MFW-178, MFW-179: the final minute, the midnight show and their replay are made for the normal view.
  const finalMinute = countdownSky?.phase === "final_minute";
  useEffect(() => {
    if (finalMinute || fireworkShowAtMs !== null) releaseZoom();
  }, [finalMinute, fireworkShowAtMs, releaseZoom]);

  const followCountdown = useCountdownSky({
    countdown: countdownSky,
    mode,
    zone: view.zone,
    zoneCount: view.zoneCount,
    getCamera,
    getFramedZoom,
  });

  const hero = useHeroView(mode, viewControlRef);
  const heroAction = hero.handleAction;
  const onAction = useCallback(
    (action: InteractionAction) => {
      heroAction(action);
      if (action.type === "PAN_RIVER" || action.type === "PINCH_ZOOM" || action.type === "ROTATE_VIEW") {
        starTap.drop();
        wish.cancel(); // also while the wish is still being looked for
      }
      // A pan that started on the plaza turns it with its sideways part; the sky still scrolls with the vertical part.
      if (turnAction(action) && action.type === "PAN_RIVER") skyAction({ ...action, deltaX: 0 });
      else skyAction(action);
      const el = sectionRef.current;
      if (el) el.dataset.sceneInput = action.type; // e2e hook: the last gesture action (direct DOM write)
    },
    [heroAction, skyAction, turnAction, starTap, wish],
  );
  const pointer = useHeroPointerInput(mode, onAction);

  // MFW-141: send mode (ghost, tap, flick); the world points of a tap stay in the hook (A).
  const getPanX = useCallback(() => getSkyRig().panX, [getSkyRig]);
  const send = useSkySend({
    sectionRef,
    mode,
    open,
    displayZoneCount: view.zoneCount,
    getCamera,
    getPanX,
    panTo: sky.panTo,
    ghostRef: sendGhostRef,
    onSend,
    onGhostReady: onSendGhostReady,
  });
  const sendDown = send.pointerDown;
  const sendUp = send.pointerUp;
  const sendCancel = send.pointerCancel;
  const heroDown = pointer.onPointerDown;
  const heroUp = pointer.onPointerUp;
  const heroCancel = pointer.onPointerCancel;
  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      sendDown(e.pointerId, e.clientX, e.clientY, e.timeStamp);
      starTap.pointerDown(e);
      turnDown(e.clientX, e.clientY);
      heroDown(e);
    },
    [sendDown, starTap, turnDown, heroDown],
  );
  const onPointerUp = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      sendUp(e.pointerId, e.clientX, e.clientY, e.timeStamp);
      heroUp(e);
      starTap.pointerUp(e);
    },
    [sendUp, heroUp, starTap],
  );
  const onPointerCancel = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      sendCancel(e.pointerId);
      starTap.drop();
      heroCancel(e);
    },
    [sendCancel, starTap, heroCancel],
  );

  // The framed zoom of the current pose for the last observed size; applied imperatively, never through React state.
  const reframe = useCallback(() => {
    const p = poseRef.current;
    const zoom = lastBoxRef.current ? getFramedCameraZoom(lastBoxRef.current, p.frameViewSize) : SCENE_CAMERA_ZOOM;
    framedZoomRef.current = zoom;
    const el = sectionRef.current;
    if (el) el.dataset.cameraZoom = String(zoom); // direct DOM write: no React re-render per resize (e2e hook)
    const camera = cameraRef.current;
    if (!camera) return;
    if (p.id === "HERO") applyNewYearCameraPose(camera, p, zoom);
    else applyNewYearSkyPose(camera, getSkyRig(), zoneCountRef.current, zoom * skyZoomFactor(getSkyZoom()), getSkyRise());
    invalidateRef.current?.();
  }, [getSkyRig, getSkyRise, getSkyZoom]);

  useEffect(() => {
    const el = sectionRef.current;
    if (!sceneShown || !el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const box = entries[entries.length - 1]?.contentRect;
      if (!box) return;
      lastBoxRef.current = { width: box.width, height: box.height };
      reframe();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [sceneShown, reframe]);

  useLayoutEffect(() => {
    zoneCountRef.current = view.zoneCount;
  }, [view.zoneCount]);

  // A mode change is an instant cut to the other pose.
  useLayoutEffect(() => {
    poseRef.current = pose;
    reframe();
  }, [pose, reframe]);

  const { settle } = wish;
  const sceneStar = useMemo<NewYearShootingStarProps | undefined>(
    () =>
      mode !== "WORLD_EXPLORE" || shootingStar === undefined
        ? undefined
        : {
            ...shootingStar,
            onTapped() {
              settle();
              shootingStar.onTapped();
            },
          },
    [mode, shootingStar, settle],
  );

  const canvasDpr = useMemo(
    () => (sceneShown ? getCanvasDprRange(qualityTier, typeof screen === "undefined" ? 0 : screen.width * screen.height) : null),
    [sceneShown, qualityTier],
  );

  if (!sceneShown) return null;

  const settings = getSceneRenderSettings(qualityTier);

  const scene = (
    <section
      ref={sectionRef}
      aria-label={NEW_YEAR_SCENE_SECTION_LABEL}
      className="relative h-full w-full touch-none select-none overflow-hidden"
      style={{ backgroundColor: NEW_YEAR_LIGHT_PRESETS[NEW_YEAR_LIGHT_PRESET].background }}
      data-new-year-scene=""
      data-quality-tier={qualityTier}
      data-light-preset={NEW_YEAR_LIGHT_PRESET}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      data-interaction-mode={mode ?? undefined}
      data-camera-pose={pose.id}
      data-sign-lit={signLit ? "true" : "false"}
      data-firework-show={fireworkShowAtMs === null ? "off" : reducedMotion ? "still" : "on"}
      data-sky-zone-count={view.zoneCount}
      data-sky-current-zone={view.zone}
      data-sky-window={`${skyLayout.firstZone}-${skyLayout.lastZone}`}
      data-send-zone={open?.zone}
      data-send-zone-virtual={open ? String(open.virtual) : undefined}
      data-send-ghost={send.ghost ? skyGhostKey(send.ghost) : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={pointer.onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClickCapture={starTap.onClickCapture}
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
          presets={NEW_YEAR_LIGHT_PRESETS}
        />
        <SkyCameraRig
          getRig={sky.getRig}
          getFlight={sky.getFlight}
          getPanFlight={getPanFlight}
          getSkyZoom={getSkyZoom}
          getFramedZoom={getFramedZoom}
          backgroundStarsRef={backgroundStarsRef}
          bounds={sky.bounds}
          zoneCount={view.zoneCount}
          zone={view.zone}
          active={mode !== "CUSTOMIZE"}
          reportZones={currentZoneId !== null}
          onZoneChange={sky.onZoneChange}
          reducedMotion={reducedMotion}
          onFrame={onSceneFrame}
          onCamera={followCountdown}
          getRise={sky.getRise}
          riseGroupRef={sky.riseGroupRef}
        />
        <NewYearEnvironment
          tier={qualityTier}
          shadows={settings.shadows}
          layout={skyLayout}
          sculptureRef={sculptureRef}
          lampPoolsRef={lampPoolsRef}
          backgroundStarsRef={backgroundStarsRef}
          riseGroupRef={sky.riseGroupRef}
          turnGroupRef={turn.groupRef}
          plaza={
            <>
              <NewYearVillage shadows={settings.shadows} pineClumpsRef={pineClumpsRef} />
              <NewYearPlazaFx
                enabled={mode === "WORLD_EXPLORE"}
                tickRef={plazaFxTickRef}
                sectionRef={sectionRef}
                sculptureRef={sculptureRef}
                lampPoolsRef={lampPoolsRef}
                signLit={signLit}
                fireworkShowAtMs={fireworkShowAtMs}
                getSkyLift={getSkyLift}
                pineClumpsRef={pineClumpsRef}
                shadows={settings.shadows}
              />
            </>
          }
        >
          <NewYearStars
            zoneCount={view.zoneCount}
            zone={view.zone}
            mode={mode}
            tickRef={starsTickRef}
            inspect={mode === "WORLD_EXPLORE" ? starInspect : undefined}
          />
          <NewYearConstellations zoneCount={view.zoneCount} zone={view.zone} />
          {sendMeshWanted(mode, ritual, view.zoneCount, streamedZoneItems) && (
            <NewYearSendGhost
              design={heroDesign ?? STAR_DEFAULT_DESIGN}
              ghost={send.meshGhost}
              zoneCount={view.zoneCount}
              handleRef={sendGhostHandleRef}
            />
          )}
          <NewYearStarFlight
            mode={mode}
            openZone={open?.zone ?? null}
            zoneCount={view.zoneCount}
            ghostRef={sendGhostHandleRef}
            tickRef={starFlightTickRef}
            sectionRef={sectionRef}
          />
        </NewYearEnvironment>
        <NewYearShootingStar
          star={sceneStar}
          isCameraBusy={isCameraBusy}
          getCamera={getCamera}
          sectionRef={sectionRef}
          handleRef={shootingStarHandleRef}
          tickRef={shootingStarTickRef}
        />
        {mode === "CUSTOMIZE" && <NewYearHeroStar design={heroDesign ?? STAR_DEFAULT_DESIGN} control={hero.control} />}
      </Canvas>
    </section>
  );
  return <NewYearStarMarkContext.Provider value={starMark}>{scene}</NewYearStarMarkContext.Provider>;
}
