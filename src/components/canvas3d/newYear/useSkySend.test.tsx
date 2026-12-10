import { act, cleanup, renderHook } from "@testing-library/react";
import { createRef, type RefObject } from "react";
import { OrthographicCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SCENE_CAMERA_FAR, SCENE_CAMERA_NEAR } from "@/config/camera.config";
import { NEW_YEAR_SKY, SKY_PLANE_Z } from "@/config/events/newYear.sky.config";
import { bandFocusDepth, createTreeRigState } from "@/core/camera/treeRig";
import { getFramedCameraZoom } from "@/core/camera/viewportFraming";
import type { PersistableCoord } from "@/core/coordinates/types";
import type { InteractionMode } from "@/core/interaction";
import { INITIAL_RITUAL_STATE, type RitualPhase, type SkySlot } from "@/core/ritual/ritualStateMachine";
import { skyCoordToWorld, skySlots } from "@/core/world/constellationSky";
import type { OpenSkyZone } from "@/core/world/skySend";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useUIStore } from "@/store/useUIStore";
import { useWorldStore } from "@/store/useWorldStore";
import { applyNewYearSkyPose, NEW_YEAR_SHELL_POSE, NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
import { skyPlaneHitInto, useOpenSkyZone, useSkySend } from "./useSkySend";

const zones = vi.hoisted(() => ({ setCurrentStretch: vi.fn(), setStreamRadius: vi.fn() }));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => zones }));

const SKY = NEW_YEAR_SKY;
const S = skySlots(SKY);
const M = NEW_YEAR_SKY_RIG_METRICS;
const W = 390;
const H = 844;
const RECT = { left: 0, top: 0, width: W, height: H };

function star(id: string, zoneId: number, coord: unknown): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId,
    appearance: { design: "star_classic_01" } as unknown as PublicCreation["appearance"],
    coord: coord as PersistableCoord,
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
}
const fullZone = (zone: number) => S.map((s, i) => star(`z${zone}-${i}`, zone, { ...s }));

/** The canvas camera R3F creates for a 390 × 844 viewport, posed by the sky rig on the focus of zone `zone` of `n`. */
function posedCamera(n = 6, zone = 6): OrthographicCamera {
  const camera = new OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, SCENE_CAMERA_NEAR, SCENE_CAMERA_FAR);
  const zoom = getFramedCameraZoom({ width: W, height: H }, NEW_YEAR_SHELL_POSE.frameViewSize);
  applyNewYearSkyPose(camera, createTreeRigState(bandFocusDepth(M, n, zone)), n, zoom);
  return camera;
}

/** Client pixel of a world point. */
function pixelOf(camera: OrthographicCamera, p: { x: number; y: number; z: number }): { x: number; y: number } {
  const v = new Vector3(p.x, p.y, p.z).project(camera);
  return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H };
}

interface HookProps {
  mode: InteractionMode | null;
  open: OpenSkyZone | null;
  n: number;
}

function setup(initial: Partial<HookProps> = {}) {
  const section = document.createElement("section");
  section.getBoundingClientRect = () => ({ ...RECT, x: 0, y: 0, right: W, bottom: H, toJSON: () => ({}) }) as DOMRect;
  const sectionRef = { current: section } as RefObject<HTMLElement | null>;
  const camera = posedCamera(initial.n ?? 6, initial.open?.zone ?? 6);
  const ghostRef = createRef<SkySlot | null>() as RefObject<SkySlot | null>;
  const onSend = vi.fn<(slot: SkySlot) => void>();
  const onGhostReady = vi.fn<(ready: boolean) => void>();
  const props: HookProps = { mode: "RITUAL_RELEASE", open: { zone: 6, virtual: false }, n: 6, ...initial };
  const hook = renderHook(
    ({ mode, open, n }: HookProps) =>
      useSkySend({
        sectionRef,
        mode,
        open,
        displayZoneCount: n,
        getCamera: () => camera,
        getPanX: () => 0,
        ghostRef,
        onSend,
        onGhostReady,
      }),
    { initialProps: props },
  );
  const gesture = (x0: number, y0: number, t0: number, x1: number, y1: number, t1: number, id = 1) =>
    act(() => {
      hook.result.current.pointerDown(id, x0, y0, t0);
      hook.result.current.pointerUp(id, x1, y1, t1);
    });
  return { ...hook, section, camera, ghostRef, onSend, onGhostReady, gesture };
}

const dispatch = (e: Parameters<ReturnType<typeof useUIStore.getState>["dispatchRitual"]>[0]) =>
  act(() => useUIStore.getState().dispatchRitual(e));

beforeEach(() => {
  zones.setCurrentStretch.mockClear();
  useWorldStore.setState({ ...useWorldStore.getInitialState(), streamedZoneItems: { 6: [] } }, true);
  useUIStore.setState({ ritual: INITIAL_RITUAL_STATE });
});
afterEach(cleanup);

describe("useSkySend (MFW-141)", () => {
  it("US1 open zone 6, empty → the centre ghost S[11]; the ref holds it; ready fired once", () => {
    const { result, ghostRef, onGhostReady, rerender } = setup();
    expect(result.current.ghost).toEqual({ zone: 6, slot: S[11] });
    expect(result.current.meshGhost).toEqual({ zone: 6, slot: S[11] });
    expect(ghostRef.current).toEqual(S[11]);
    rerender({ mode: "RITUAL_RELEASE", open: { zone: 6, virtual: false }, n: 6 });
    expect(onGhostReady.mock.calls).toEqual([[true]]);
  });

  it("US2 a tap on the projected S[30] of zone 6 moves the ghost there; no send", () => {
    const { result, section, camera, onSend, gesture } = setup();
    const px = pixelOf(camera, skyCoordToWorld(SKY, S[30], 6, 6));
    gesture(px.x, px.y, 0, px.x, px.y, 50);
    expect(section.dataset.sendGesture).toBe("TAP");
    expect(result.current.ghost).toEqual({ zone: 6, slot: S[30] });
    expect(onSend).not.toHaveBeenCalled();
    expect(useUIStore.getState().ritual.hint).toBeNull();
  });

  it("US3 a tap on zone 5 keeps the ghost and shows the FLICK_TO_SKY hint", () => {
    const { result, camera, gesture } = setup();
    const px = pixelOf(camera, skyCoordToWorld(SKY, { mode: "PLANAR_ZONE", u: 0.5, v: 0.5 }, 5, 6));
    gesture(px.x, px.y, 0, px.x, px.y, 50);
    expect(result.current.ghost).toEqual({ zone: 6, slot: S[11] });
    expect(useUIStore.getState().ritual.hint).toBe("FLICK_TO_SKY");
  });

  it("US4 an upward flick sends once at the ghost", () => {
    const { section, onSend, gesture } = setup();
    gesture(195, 600, 0, 195, 400, 100);
    expect(section.dataset.sendGesture).toBe("FLICK_UP");
    expect(onSend.mock.calls).toEqual([[S[11]]]);
  });

  it("US5 sideways or too slow → no send", () => {
    const { section, onSend, gesture } = setup();
    gesture(100, 500, 0, 300, 500, 100);
    expect(section.dataset.sendGesture).toBe("OFF_ANGLE");
    gesture(195, 600, 0, 195, 400, 1000);
    expect(section.dataset.sendGesture).toBe("TOO_SLOW");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("US6 RELEASING → no ghost, not ready, a flick does not send", () => {
    const { result, ghostRef, onGhostReady, onSend, gesture } = setup();
    dispatch({ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "send", candidate: S[11] } });
    expect(result.current.ghost).toBeNull();
    expect(ghostRef.current).toBeNull();
    expect(onGhostReady.mock.calls).toEqual([[true], [false]]);
    gesture(195, 600, 0, 195, 400, 100);
    expect(onSend).not.toHaveBeenCalled();
  });

  it("US7 a second pointer mid-gesture cancels the send", () => {
    const { result, onSend } = setup();
    act(() => {
      result.current.pointerDown(1, 195, 600, 0);
      result.current.pointerDown(2, 100, 600, 10);
      result.current.pointerUp(1, 195, 400, 100);
      result.current.pointerUp(2, 100, 400, 100);
    });
    expect(onSend).not.toHaveBeenCalled();
    // The gesture state resets once both pointers are up: the next flick sends.
    act(() => {
      result.current.pointerDown(3, 195, 600, 200);
      result.current.pointerUp(3, 195, 400, 300);
    });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("US8 WORLD_EXPLORE → no ghost, no mesh ghost, no gesture write", () => {
    const { result, section, onSend, gesture } = setup({ mode: "WORLD_EXPLORE" });
    expect(result.current.ghost).toBeNull();
    expect(result.current.meshGhost).toBeNull();
    gesture(195, 600, 0, 195, 400, 100);
    expect(section.dataset.sendGesture).toBeUndefined();
    expect(onSend).not.toHaveBeenCalled();
  });

  it("SFL17 useSkySend no longer dispatches: LANDING_RESOLVED leaves touchedDown false (NewYearStarFlight owns the timing)", () => {
    setup();
    dispatch({ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "send", candidate: S[11] } });
    dispatch({ type: "LANDING_RESOLVED", attempt: 1, landing: S[11], collided: false });
    expect(useUIStore.getState().ritual.touchedDown).toBe(false);
    expect(useUIStore.getState().ritual.phase).toBe("RELEASING");
  });

  it("US12 skyPlaneHitInto meets the sky plane at the projected pixel; a zero rect → false", () => {
    const camera = posedCamera();
    const p = skyCoordToWorld(SKY, S[30], 6, 6);
    expect(p.z).toBe(SKY_PLANE_Z);
    const px = pixelOf(camera, p);
    const out = { x: 0, y: 0, z: 0 };
    expect(skyPlaneHitInto(camera, RECT, px.x, px.y, SKY_PLANE_Z, out)).toBe(true);
    expect(Math.abs(out.x - p.x)).toBeLessThan(1e-6);
    expect(Math.abs(out.y - p.y)).toBeLessThan(1e-6);
    expect(out.z).toBe(SKY_PLANE_Z);
    expect(skyPlaneHitInto(camera, { left: 0, top: 0, width: 0, height: 0 }, px.x, px.y, SKY_PLANE_Z, out)).toBe(false);
  });
});

describe("useOpenSkyZone (MFW-141)", () => {
  interface P {
    mode: InteractionMode | null;
    streamed: Record<number, readonly PublicCreation[]>;
    phase: RitualPhase;
    current?: number | null;
    saved?: number | null;
  }
  const hook = (initial: P) =>
    renderHook(
      ({ mode, streamed, phase, current, saved }: P) =>
        useOpenSkyZone({
          mode,
          sceneShown: true,
          zoneCount: 6,
          currentZoneId: current === undefined ? 6 : current,
          streamed,
          ritualPhase: phase,
          savedZoneId: saved,
        }),
      { initialProps: initial },
    );

  it("US10 IDLE, current zone 3, zone 6 not streamed → brings zone 6 in; streamed → no call", () => {
    hook({ mode: "RITUAL_RELEASE", streamed: {}, phase: "IDLE", current: 3 });
    expect(zones.setCurrentStretch).toHaveBeenCalledWith(6);
    zones.setCurrentStretch.mockClear();
    cleanup();
    hook({ mode: "RITUAL_RELEASE", streamed: { 6: [] }, phase: "IDLE", current: 3 });
    expect(zones.setCurrentStretch).not.toHaveBeenCalled();
  });

  it("US11 mid-send the zone is frozen; IDLE again opens N + 1; WORLD_EXPLORE → null", () => {
    const { result, rerender } = hook({ mode: "RITUAL_RELEASE", streamed: { 6: [] }, phase: "IDLE" });
    expect(result.current).toEqual({ zone: 6, virtual: false });
    rerender({ mode: "RITUAL_RELEASE", streamed: { 6: fullZone(6) }, phase: "RELEASING" });
    expect(result.current).toEqual({ zone: 6, virtual: false });
    rerender({ mode: "RITUAL_RELEASE", streamed: { 6: fullZone(6) }, phase: "IDLE" });
    expect(result.current).toEqual({ zone: 7, virtual: true });
    rerender({ mode: "WORLD_EXPLORE", streamed: { 6: fullZone(6) }, phase: "IDLE" });
    expect(result.current).toBeNull();
  });

  it("SFL16 a saved zone moves the held open zone (virtual past the count, stable identity); other values are ignored", () => {
    const streamed = { 6: [] as PublicCreation[] };
    const { result, rerender } = hook({ mode: "RITUAL_RELEASE", streamed, phase: "IDLE" });
    const kept = result.current;
    expect(kept).toEqual({ zone: 6, virtual: false });
    rerender({ mode: "RITUAL_RELEASE", streamed, phase: "RELEASING", saved: 7 });
    expect(result.current).toEqual({ zone: 7, virtual: true });
    const moved = result.current;
    rerender({ mode: "RITUAL_RELEASE", streamed, phase: "RELEASED", saved: 7 });
    expect(result.current).toBe(moved);
    rerender({ mode: "RITUAL_RELEASE", streamed, phase: "RELEASING", saved: 6 });
    expect(result.current).toBe(kept);
    for (const bad of [null, 0, 2.5, SKY.maxZones + 1]) {
      rerender({ mode: "RITUAL_RELEASE", streamed, phase: "RELEASING", saved: bad });
      expect(result.current).toBe(kept);
    }
    rerender({ mode: "RITUAL_RELEASE", streamed, phase: "IDLE", saved: 7 });
    expect(result.current).toBe(kept);
  });
});
