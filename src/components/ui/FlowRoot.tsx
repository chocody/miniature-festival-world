"use client";

import type { FestivalEventId } from "@/config/events";
import { ORNAMENT_DEFAULT_DESIGN } from "@/config/ornamentDesigns.config";
import { useOrnamentModelPrefetch } from "@/components/models/christmas/ornamentPrefetch";
import { EVENT_WORLDS } from "@/config/events/eventWorld.config";
import { STAR_DEFAULT_DESIGN } from "@/config/starDesigns.config";
import { fireworkShowStart, isCountdownCelebration, type CountdownPhase, type CountdownShow } from "@/core/events/countdown";
import { getInteractionMode, type CustomizeViewControl } from "@/core/interaction";
import { useBuilderStore } from "@/store/useBuilderStore";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { isRitualBumped, type SkySlot, type TreeSlot } from "@/core/ritual";
import { getReleaseCreation } from "@/services/api/releaseCreation";
import { getZonePagination } from "@/services/api/zonePagination";
import { installMyCreationsRecorder } from "@/services/auth/myCreationsVault";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CHRISTMAS_TREE_OVERVIEW_COPY } from "@/config/events/christmas.copy";
import { ChristmasOrnamentInspectOverlay, useChristmasOrnamentInspect } from "./ChristmasOrnamentInspect";
import { CustomizerPanel } from "./CustomizerPanel";
import { EventCopyProvider } from "./EventCopyContext";
import { NewYearCountdown } from "./NewYearCountdown";
import { getEventCopy } from "@/config/events/eventCopy.config";
import { newYearConfig, newYearCountdownConfig } from "@/config/events/newYear.config";
import { DayNightSwitch } from "./DayNightSwitch";
import { FlowStepPlaceholder } from "./FlowStepPlaceholder";
import { GiftWishButton } from "./GiftWishButton";
import { LoadingScreen } from "./LoadingScreen";
import { findInspectedStar } from "./inspectedCreation";
import { MyCreationsDrawer } from "./MyCreationsDrawer";
import { NoWebglNotice } from "./NoWebglNotice";
import { RitualReleasePanel } from "./RitualReleasePanel";
import { OverlaySlot, STAGE_LAYOUT_CLASSES } from "./StageLayout";
import { WishModal } from "./WishModal";
import { ShootingStarButton } from "./ShootingStarButton";
import { SkyLaunchSwitch } from "./SkyLaunchSwitch";
import { StartCreateButton } from "./StartCreateButton";
import { useChristmasGift } from "./useChristmasGift";
import { useShootingStarWish } from "./useShootingStarWish";
import { useStarInspectProps } from "./useStarInspectProps";
import { TreeOverviewButton } from "./TreeOverviewButton";
import { WorldRotateButton } from "./WorldRotateButton";
import { ZoneNavigator } from "./ZoneNavigator";

/** three / R3F / react-spring live only in this async chunk, fetched once a 3D tier and a canvas mode are known (MFW-44). */
const SceneViewport = lazy(() =>
  import("@/components/canvas3d").then((m) => ({ default: m.SceneViewport })),
);
/** MFW-100: the Christmas tree scene is its own async chunk; it never fetches the river chunk above. */
const ChristmasSceneViewport = lazy(() =>
  import("@/components/canvas3d/christmas/ChristmasSceneViewport").then((m) => ({ default: m.ChristmasSceneViewport })),
);
/** MFW-140: the New Year night stage (a hero-only shell until 17.10) is its own async chunk; it never fetches the river or tree chunks. */
const NewYearSceneViewport = lazy(() =>
  import("@/components/canvas3d/newYear/NewYearSceneViewport").then((m) => ({ default: m.NewYearSceneViewport })),
);

const NEW_YEAR_CLOSES_AT_MS = Math.max(...newYearConfig.dateWindows.map((w) => Date.parse(w.endsAt)));

/** Mounts with the lazy scene (same Suspense boundary) and reports it once (MFW-162). */
function SceneMountedMarker({ onMounted }: { readonly onMounted: () => void }): null {
  useEffect(() => onMounted(), [onMounted]);
  return null;
}

/** Renders the current step of the user flow from useUIStore. */
export interface FlowRootProps {
  readonly eventId: FestivalEventId;
  /** Server-rendered festival chooser (MFW-155, MFW-159), shown in the HUD corner column. */
  readonly chooser?: ReactNode;
  /** Countdown target, epoch ms, resolved per request on the server (MFW-146); read by the countdown HUD (17.22). */
  readonly countdownTargetAtMs?: number;
}

export function FlowRoot({ eventId, chooser = null, countdownTargetAtMs }: FlowRootProps) {
  const flowState = useUIStore((s) => s.flowState);
  const dispatch = useUIStore((s) => s.dispatch);
  const qualityTier = useDeviceStore((s) => s.qualityTier);
  const reducedMotion = useDeviceStore((s) => s.reducedMotion);
  const profiled = useDeviceStore((s) => s.profiled);
  const requestViewRotate = useUIStore((s) => s.requestViewRotate);
  const enterActiveEvent = useUIStore((s) => s.enterActiveEvent);
  const enteredEventId = useUIStore((s) => s.selectedEventId);
  const ritual = useUIStore((s) => s.ritual);
  const ritualPhase = ritual.phase;
  const viewControlRef = useRef<CustomizeViewControl | null>(null);
  /** MFW-107: the Christmas hang ghost (written by the tree scene, read by the hang button); never stored or persisted. */
  const hangGhostRef = useRef<TreeSlot | null>(null);
  const [hangGhostReady, setHangGhostReady] = useState(false);
  /** MFW-141: the New Year send ghost (written by the sky scene, read by the ส่งดาว button); never stored or persisted. */
  const sendGhostRef = useRef<SkySlot | null>(null);
  const [sendGhostReady, setSendGhostReady] = useState(false);
  const ornamentDesign = useBuilderStore((s) => s.ornamentAppearance?.design ?? ORNAMENT_DEFAULT_DESIGN);
  const starDesign = useBuilderStore((s) => s.starAppearance?.design ?? STAR_DEFAULT_DESIGN);
  const world = EVENT_WORLDS[eventId];
  const countdownCopy = getEventCopy(eventId).countdown;
  // MFW-172, MFW-148: the one countdown phase and midnight the scene follows (the HUD's server clock, or its replay: MFW-177); null = no countdown.
  const [countdownShow, setCountdownShow] = useState<CountdownShow | null>(null);
  const onCountdownPhase = useCallback((phase: CountdownPhase, midnightAtMs: number) => setCountdownShow({ phase, midnightAtMs }), []);
  /** MFW-179: the countdown's layer, which the New Year scene moves with the sky. */
  const countdownLayerRef = useRef<HTMLDivElement | null>(null);
  const countdownPhase = countdownShow?.phase ?? null;
  const getCountdownLayer = useCallback(() => countdownLayerRef.current, []);
  const countdownSky = useMemo(() => ({ getLayer: getCountdownLayer, phase: countdownPhase }), [getCountdownLayer, countdownPhase]);
  const webglAvailable = useDeviceStore((s) => s.webglAvailable);
  const show3D = profiled && webglAvailable;
  // MFW-71: the stage shows a notice; MFW-154: the flow overlays (start button, customizer, wish, ritual) still work over it.
  const noScene = profiled && !webglAvailable;
  const interactionMode = getInteractionMode(flowState);
  // MFW-112: ornament taps inspect only in WORLD_EXPLORE; in CUSTOMIZE / RITUAL_RELEASE (hang mode, 16.21) the scene prop is undefined.
  const ornamentInspect = useChristmasOrnamentInspect(
    (EVENT_WORLDS[eventId].scene === "TREE" || EVENT_WORLDS[eventId].scene === "SKY") && interactionMode === "WORLD_EXPLORE",
  );
  // MFW-145: the New Year star taps reuse that hook (the New Year chunk gets its own prop type).
  const starInspect = useStarInspectProps(ornamentInspect.scene, EVENT_WORLDS[eventId].scene === "SKY");

  // MFW-173: the overview starts with no ornament open.
  const treeOverview = useUIStore((s) => s.treeOverview);
  const setTreeOverview = useUIStore((s) => s.setTreeOverview);
  const { close: closeInspect } = ornamentInspect;
  useEffect(() => {
    if (treeOverview) closeInspect();
  }, [treeOverview, closeInspect]);

  const gift = useChristmasGift(world.scene === "TREE" && show3D && interactionMode === "WORLD_EXPLORE", ornamentInspect); // MFW-175
  // MFW-176: the New Year shooting star; its still button is in the HUD column.
  const [pickerOpen, setPickerOpen] = useState(false);
  const shootingStar = useShootingStarWish({
    enabled: world.scene === "SKY" && show3D && interactionMode === "WORLD_EXPLORE",
    inspect: ornamentInspect,
    countdownPhase,
    pickerOpen,
  });

  // MFW-162: the loading screen waits for the lazy scene chunk (the marker mounts with it, inside the same Suspense boundary).
  const [sceneMounted, setSceneMounted] = useState(false);
  const markSceneMounted = useCallback(() => setSceneMounted(true), []);

  // MFW-161: the ornament models start downloading now, not once the lazy Christmas canvas chunk has mounted.
  useOrnamentModelPrefetch(EVENT_WORLDS[eventId].scene === "TREE" && webglAvailable);

  // Binds the server-resolved event to the session (MFW-53); declared first so later effects see it.
  useEffect(() => enterActiveEvent(eventId), [enterActiveEvent, eventId]);

  // Every saved release is recorded in this device's creation list (MFW-30; owner decision 12).
  useEffect(() => installMyCreationsRecorder(getReleaseCreation()), []);

  // The ritual finishes only after the release settled (or completed instantly without a scene).
  useEffect(() => {
    if (flowState === "RITUAL_RELEASE" && ritualPhase === "RELEASED") dispatch({ type: "FINISH_RITUAL" });
  }, [flowState, ritualPhase, dispatch]);

  // MFW-154: the world loads on landing and stays loaded while customizing (the hero view keeps the stretch the visitor
  // was on); it is left in WRITE_WISH (the scene is unmounted there) so the ritual enters a fresh world exactly as before,
  // and it is not re-entered on FINISH_RITUAL.
  const inWorld = flowState !== "WRITE_WISH";
  useEffect(() => {
    if (!inWorld) return;
    const pagination = getZonePagination();
    void pagination.enterWorld(eventId);
    return () => pagination.leaveWorld();
  }, [inWorld, eventId]);

  // MFW-154 focus management: the customizer panel takes focus after START_CREATE, the start button after CANCEL_CREATE / VISIT_WORLD (MFW-113).
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const pendingFocusRef = useRef<"customizer" | "start" | null>(null);
  useEffect(() => {
    const target = pendingFocusRef.current;
    if (target === null) return;
    pendingFocusRef.current = null;
    const selector = target === "customizer" ? '[data-testid="customizer-panel"]' : '[data-testid="start-create"]';
    overlayRef.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }, [flowState]);
  const startCreate = () => {
    pendingFocusRef.current = "customizer";
    dispatch({ type: "START_CREATE" });
  };
  const cancelCreate = () => {
    pendingFocusRef.current = "start";
    dispatch({ type: "CANCEL_CREATE" });
  };
  const visitWorld = () => {
    pendingFocusRef.current = "start";
    dispatch({ type: "VISIT_WORLD" });
  };

  const hud = (
    <>
      {/* HUD column top-left (MFW-74): Find My, day/night toggle, rotate, sky launch switch (3D world view only). */}
      {interactionMode !== null && (
        <OverlaySlot slot="corner">
          {flowState === "SHARED_WORLD_EXPLORE" && <MyCreationsDrawer onOpenChange={setPickerOpen} />}
          {!world.nightOnly && <DayNightSwitch />}
          {flowState === "SHARED_WORLD_EXPLORE" && show3D && world.cameraOrbit && <WorldRotateButton onRotate={requestViewRotate} />}
          {/* MFW-173: only the Christmas tree has an overview. */}
          {flowState === "SHARED_WORLD_EXPLORE" && show3D && world.scene === "TREE" && (
            <TreeOverviewButton open={treeOverview} onToggle={() => setTreeOverview(!treeOverview)} />
          )}
          {gift.scene && <GiftWishButton phase={gift.phase} message={gift.message} press={gift.press} />}
          {shootingStar.star && (
            <ShootingStarButton
              phase={shootingStar.phase}
              message={shootingStar.message}
              press={shootingStar.press}
              blocked={shootingStar.blocked}
            />
          )}
          {/* MFW-164: Christmas and New Year launch fireworks only (no sky lanterns), so no switch there. */}
          {flowState === "SHARED_WORLD_EXPLORE" && show3D && world.skyLaunchChoice && <SkyLaunchSwitch />}
          {chooser}
        </OverlaySlot>
      )}
      {/* MFW-173: the overview has no "zone you are in", so the navigator waits. */}
      {flowState === "SHARED_WORLD_EXPLORE" && !treeOverview && (
        <OverlaySlot slot="top">
          <ZoneNavigator />
        </OverlaySlot>
      )}
      {/* MFW-147: the New Year countdown is in the sky in every step (MFW-179: it moves with it); the wish dialog paints over it. */}
      {world.scene === "SKY" && countdownTargetAtMs !== undefined && countdownCopy !== null && (
        <NewYearCountdown
          copy={countdownCopy}
          targetAtMs={countdownTargetAtMs}
          timings={newYearCountdownConfig}
          onPhase={onCountdownPhase}
          skyRef={countdownLayerRef}
          replay={{ eventClosesAtMs: NEW_YEAR_CLOSES_AT_MS, exploring: flowState === "SHARED_WORLD_EXPLORE" }}
        />
      )}
    </>
  );

  const flowOverlays =
    flowState === "CUSTOMIZE_OBJECT" ? (
      <CustomizerPanel
        eventId={eventId}
        onDone={() => dispatch({ type: "FINISH_CUSTOMIZE" })}
        onCancel={cancelCreate}
        onVisit={visitWorld}
        viewControlRef={show3D ? viewControlRef : null}
      />
    ) : flowState === "WRITE_WISH" ? (
      <OverlaySlot slot="dialog">
        <WishModal onSubmitted={() => dispatch({ type: "SUBMIT_WISH" })} />
      </OverlaySlot>
    ) : flowState === "RITUAL_RELEASE" ? (
      <OverlaySlot slot="panel">
        <RitualReleasePanel
          animateInScene={show3D}
          getHangCandidate={EVENT_WORLDS[eventId].scene === "TREE" && show3D ? () => hangGhostRef.current : undefined}
          hangCandidateReady={hangGhostReady}
          getSendCandidate={world.scene === "SKY" && show3D ? () => sendGhostRef.current : undefined}
          sendCandidateReady={sendGhostReady}
        />
      </OverlaySlot>
    ) : (
      <OverlaySlot slot="panel">
        {/* MFW-154 landing: the world hint would be wrong without a scene, so no WebGL shows only the button. */}
        {noScene ? (
          <StartCreateButton onPress={startCreate} />
        ) : (
          <FlowStepPlaceholder
            step={flowState}
            hint={gift.message ?? shootingStar.message ?? (treeOverview ? CHRISTMAS_TREE_OVERVIEW_COPY.hint : undefined)}
            action={<StartCreateButton onPress={startCreate} />}
          />
        )}
      </OverlaySlot>
    );

  return (
    <EventCopyProvider eventId={eventId}>
      <div
        data-flow-state={flowState}
        data-active-event={enteredEventId ?? undefined}
        data-quality-tier={qualityTier}
        data-reduced-motion={reducedMotion ? "true" : "false"}
        data-interaction-mode={interactionMode ?? undefined}
        data-ritual-phase={ritualPhase}
        data-ritual-bumped={ritual.saved ? String(isRitualBumped(ritual)) : undefined}
        data-own-krathong={ritualPhase === "RELEASED" ? "released" : undefined}
        data-ritual-error={ritual.error?.kind ?? undefined}
        data-stage-layout="fullscreen"
        className={STAGE_LAYOUT_CLASSES.root}
      >
        <div data-testid="stage-layer" className={STAGE_LAYOUT_CLASSES.stage}>
          {show3D && interactionMode !== null && (
            <Suspense fallback={null}>
              <SceneMountedMarker onMounted={markSceneMounted} />
              {world.scene === "TREE" ? (
                <ChristmasSceneViewport
                  mode={interactionMode}
                  viewControlRef={viewControlRef}
                  heroDesign={ornamentDesign}
                  hangGhostRef={hangGhostRef}
                  onHangGhostReady={setHangGhostReady}
                  onHang={
                    interactionMode === "RITUAL_RELEASE"
                      ? (slot) => void getReleaseCreation().release({ kind: "hang", candidate: slot })
                      : undefined
                  }
                  ornamentInspect={ornamentInspect.scene}
                  gift={gift.scene}
                />
              ) : world.scene === "SKY" ? (
                <NewYearSceneViewport
                  mode={interactionMode}
                  viewControlRef={viewControlRef}
                  heroDesign={starDesign}
                  signLit={isCountdownCelebration(countdownPhase)}
                  fireworkShowAtMs={fireworkShowStart(countdownShow)}
                  countdownSky={countdownSky}
                  starInspect={starInspect}
                  shootingStar={shootingStar.star}
                  wishFlight={shootingStar.flight}
                  sendGhostRef={sendGhostRef}
                  onSendGhostReady={setSendGhostReady}
                  onSend={
                    interactionMode === "RITUAL_RELEASE"
                      ? (slot) => void getReleaseCreation().release({ kind: "send", candidate: slot })
                      : undefined
                  }
                />
              ) : (
                <SceneViewport
                  mode={interactionMode}
                  startFramedOnPier={flowState === "SHARED_WORLD_EXPLORE"}
                  viewControlRef={viewControlRef}
                  onReleaseDrop={
                    interactionMode === "RITUAL_RELEASE"
                      ? (candidate) => void getReleaseCreation().release({ kind: "drop", candidate })
                      : undefined
                  }
                />
              )}
            </Suspense>
          )}
          {noScene && <NoWebglNotice />}
        </div>
        <div ref={overlayRef} data-testid="overlay-layer" className={STAGE_LAYOUT_CLASSES.overlay}>
          {/* Without WebGL the flow works over the notice; the HUD stays hidden (nothing to navigate). */}
          {profiled && (noScene ? flowOverlays : <>{hud}{flowOverlays}</>)}
          {show3D && ornamentInspect.tapped !== null && (
            <ChristmasOrnamentInspectOverlay
              eventId={eventId}
              tapped={ornamentInspect.tapped}
              bubbleRef={ornamentInspect.bubbleRef}
              onClose={ornamentInspect.close}
              onBubbleChange={ornamentInspect.reportBubble}
              findInspected={world.scene === "SKY" ? findInspectedStar : undefined}
            />
          )}
        </div>
        <LoadingScreen profiled={profiled} webglAvailable={webglAvailable} sceneMounted={sceneMounted} />
      </div>
    </EventCopyProvider>
  );
}
