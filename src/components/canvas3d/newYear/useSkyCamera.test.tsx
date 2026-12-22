import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_VIEW_YAW_RAD } from "@/config/camera.config";
import { NEW_YEAR_SKY_RIG } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE, SKY_ROW_PITCH } from "@/config/events/newYear.sky.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { beginSkyPanFlight, beginSkyZoom, isSkyZoomMoving, skyZoomFactor } from "@/core/camera/skyFindMy";
import { beginSkyFlight, skyRigBounds } from "@/core/camera/skyRig";
import { bandFocusDepth } from "@/core/camera/treeRig";
import type { InteractionAction, InteractionMode } from "@/core/interaction";
import { useDeviceStore } from "@/store/useDeviceStore";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
import { useSkyCamera, type UseSkyCameraArgs } from "./useSkyCamera";

const zones = vi.hoisted(() => ({ setStreamRadius: vi.fn(), setCurrentStretch: vi.fn() }));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => zones }));

const M = NEW_YEAR_SKY_RIG_METRICS;
const P = SKY_ROW_PITCH;
const h = NEW_YEAR_SKY_RIG.bandSwitchHysteresis;
const PHI = (NEW_YEAR_SKY_RIG.elevationDeg * Math.PI) / 180;
const ZOOM = 80;
const requestFrame = vi.fn();
const getZoom = () => ZOOM;

const base = (over: Partial<UseSkyCameraArgs> = {}): UseSkyCameraArgs => ({
  mode: "WORLD_EXPLORE" as InteractionMode,
  sceneShown: true,
  zoneCount: 6,
  zone: 6,
  currentZoneId: 6,
  requestFrame,
  getZoom,
  ...over,
});
const pan = (deltaX: number, deltaY: number, time: number): InteractionAction => ({ type: "PAN_RIVER", deltaX, deltaY, time });

beforeEach(() => {
  zones.setStreamRadius.mockClear();
  zones.setCurrentStretch.mockClear();
  requestFrame.mockClear();
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), reducedMotion: false }, true);
});
afterEach(cleanup);

describe("useSkyCamera (MFW-137)", () => {
  it("USC1 the b±2 stream radius is set while the scene is shown and reset on unmount", () => {
    const shown = renderHook((a: UseSkyCameraArgs) => useSkyCamera(a), { initialProps: base() });
    expect(zones.setStreamRadius).toHaveBeenCalledWith(ZONE_STREAM_LOAD_RADIUS);
    shown.unmount();
    expect(zones.setStreamRadius).toHaveBeenLastCalledWith(0);
    zones.setStreamRadius.mockClear();
    renderHook((a: UseSkyCameraArgs) => useSkyCamera(a), { initialProps: base({ sceneShown: false }) }).unmount();
    expect(zones.setStreamRadius).not.toHaveBeenCalled();
  });

  it("USC2 the first known zone is a cut; a later store zone cuts under reduced motion and flies otherwise", () => {
    const r = renderHook((a: UseSkyCameraArgs) => useSkyCamera(a), { initialProps: base({ currentZoneId: null }) });
    const rig = r.result.current.getRig();
    expect(rig.depth).toBe(bandFocusDepth(M, 6, 6));
    r.rerender(base());
    expect(rig.depth).toBe(bandFocusDepth(M, 6, 6));
    useDeviceStore.setState({ reducedMotion: true });
    r.rerender(base({ zone: 4, currentZoneId: 4 }));
    expect(rig.depth).toBe(bandFocusDepth(M, 6, 4));
    expect(rig.phase).toBe("MANUAL");

    useDeviceStore.setState({ reducedMotion: false });
    requestFrame.mockClear();
    r.rerender(base({ zone: 1, currentZoneId: 1 }));
    expect(rig.phase).toBe("FLIGHT");
    expect(rig.targetDepth).toBe(bandFocusDepth(M, 6, 1));
    expect(requestFrame).toHaveBeenCalled();
  });

  it("USC3 a store zone within the hysteresis of the focus starts no flight", () => {
    const r = renderHook((a: UseSkyCameraArgs) => useSkyCamera(a), { initialProps: base() });
    const rig = r.result.current.getRig();
    rig.depth = 5 * P - h - 0.1;
    r.rerender(base({ zone: 5, currentZoneId: 5 }));
    expect(rig.phase).toBe("MANUAL");
    expect(rig.depth).toBe(5 * P - h - 0.1);
  });

  it("USC4 in WORLD_EXPLORE a drag pans and travels; no other mode or action moves the camera", () => {
    const r = renderHook((a: UseSkyCameraArgs) => useSkyCamera(a), { initialProps: base({ zone: 3, currentZoneId: 3 }) });
    const { onAction, getRig } = r.result.current;
    const rig = getRig();
    const d0 = rig.depth;
    act(() => onAction(pan(0, 80, 0)));
    expect(rig.depth).toBeCloseTo(d0 - 80 / (ZOOM * Math.cos(PHI)), 12);
    act(() => onAction({ type: "PAN_END", time: null }));
    act(() => onAction(pan(80, 0, 100)));
    expect(rig.panX).toBeCloseTo(-1, 12);
    expect(requestFrame).toHaveBeenCalled();

    const depth = rig.depth;
    const panX = rig.panX;
    act(() => onAction({ type: "ROTATE_VIEW", deltaRad: 1 }));
    act(() => onAction({ type: "PINCH_ZOOM", scale: 2 }));
    expect([rig.depth, rig.panX]).toEqual([depth, panX]);
    expect(rig.yawRad).toBe(DEFAULT_VIEW_YAW_RAD);
    for (const mode of ["CUSTOMIZE", "RITUAL_RELEASE", null] as const) {
      const q = renderHook((a: UseSkyCameraArgs) => useSkyCamera(a), { initialProps: base({ mode, zone: 3, currentZoneId: 3 }) });
      const qr = q.result.current.getRig();
      const before = { depth: qr.depth, panX: qr.panX };
      act(() => q.result.current.onAction(pan(80, 80, 0)));
      expect({ depth: qr.depth, panX: qr.panX }).toEqual(before);
    }
  });

  it("USC5 the release: reduced motion cuts to the bound, normal motion coasts", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const a = renderHook((x: UseSkyCameraArgs) => useSkyCamera(x), { initialProps: base({ zone: 3, currentZoneId: 3 }) });
    const rigA = a.result.current.getRig();
    act(() => a.result.current.onAction(pan(-10_000, 0, 0)));
    act(() => a.result.current.onAction({ type: "PAN_END", time: 1 }));
    expect(rigA.panX).toBe(skyRigBounds(M, 6, NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE.width).maxPanX);
    expect(rigA.phase).toBe("MANUAL");

    useDeviceStore.setState({ reducedMotion: false });
    const b = renderHook((x: UseSkyCameraArgs) => useSkyCamera(x), { initialProps: base({ zone: 3, currentZoneId: 3 }) });
    const rigB = b.result.current.getRig();
    act(() => b.result.current.onAction(pan(20, 0, 0)));
    act(() => b.result.current.onAction(pan(20, 0, 8)));
    act(() => b.result.current.onAction({ type: "PAN_END", time: 9 }));
    expect(rigB.phase).toBe("COAST");
  });

  it("USC6 a growth keeps the depth of a viewer off the newest zone and starts no flight", () => {
    const r = renderHook((x: UseSkyCameraArgs) => useSkyCamera(x), { initialProps: base({ zone: 4, currentZoneId: 4 }) });
    const rig = r.result.current.getRig();
    rig.depth = 3.5 * P;
    r.rerender(base({ zoneCount: 7, zone: 4, currentZoneId: 4 }));
    expect(rig.depth).toBe(3.5 * P);
    expect(rig.phase).toBe("MANUAL");
  });

  it("USC7 the callbacks are stable and onZoneChange sets the current stretch", () => {
    const r = renderHook((x: UseSkyCameraArgs) => useSkyCamera(x), { initialProps: base() });
    const first = r.result.current;
    r.rerender(base());
    expect(r.result.current.onAction).toBe(first.onAction);
    expect(r.result.current.onZoneChange).toBe(first.onZoneChange);
    expect(r.result.current.getRig).toBe(first.getRig);
    expect(r.result.current.getFlight).toBe(first.getFlight);
    first.onZoneChange(3);
    expect(zones.setCurrentStretch).toHaveBeenCalledWith(3);
  });

  /** MFW-178: a viewer zoomed in on a star of zone 3. */
  const zoomedIn = (reducedMotion = true) => {
    const r = renderHook((x: UseSkyCameraArgs) => useSkyCamera(x), { initialProps: base({ zone: 3, currentZoneId: 3 }) });
    beginSkyZoom(r.result.current.getSkyZoom(), 5, reducedMotion);
    return r;
  };

  it("USC8 (MFW-178) a drag, a pinch, a twist and a new zone (the navigator) release the zoom from where it is; a drag still moves the camera", () => {
    const ways: [string, (r: ReturnType<typeof zoomedIn>) => void][] = [
      ["drag", (r) => act(() => r.result.current.onAction(pan(40, 0, 0)))],
      ["pinch", (r) => act(() => r.result.current.onAction({ type: "PINCH_ZOOM", scale: 2 }))],
      ["twist", (r) => act(() => r.result.current.onAction({ type: "ROTATE_VIEW", deltaRad: 1 }))],
      ["navigator", (r) => r.rerender(base({ zone: 5, currentZoneId: 5 }))],
      ["releaseZoom", (r) => act(() => r.result.current.releaseZoom())],
    ];
    for (const [name, end] of ways) {
      const r = zoomedIn();
      const zoom = r.result.current.getSkyZoom();
      requestFrame.mockClear();
      end(r);
      expect(zoom.held, name).toBe(false);
      expect(skyZoomFactor(zoom), name).toBeCloseTo(5, 9); // no jump: the frame loop brings it back
      expect(isSkyZoomMoving(zoom), name).toBe(true);
      expect(requestFrame, name).toHaveBeenCalled();
      if (name === "drag") expect(r.result.current.getRig().panX).toBeCloseTo(-0.5, 12);
      if (name === "navigator") expect(r.result.current.getRig().phase).toBe("FLIGHT");
      r.unmount();
    }
  });

  it("USC9 (MFW-178) a drag cancels a sideways flight and keeps the pan; a pan end does not", () => {
    const r = renderHook((x: UseSkyCameraArgs) => useSkyCamera(x), { initialProps: base({ zone: 3, currentZoneId: 3 }) });
    const c = r.result.current;
    act(() => c.panTo(3));
    expect(c.getPanFlight().active).toBe(true);
    expect(c.getPanFlight().targetPanX).toBe(3);
    c.getRig().panX = 1;
    act(() => c.onAction({ type: "PAN_END", time: 0 }));
    expect(c.getPanFlight().active).toBe(true);
    act(() => c.onAction(pan(0, 0, 1)));
    expect(c.getPanFlight().active).toBe(false);
    expect(c.getRig().panX).toBe(1);
    useDeviceStore.setState({ reducedMotion: true });
    act(() => c.panTo(-2));
    expect(c.getRig().panX).toBe(-2);
    expect(c.getPanFlight().active).toBe(false);
  });

  it("USC10 (MFW-178) a release on the way to the star stops the flight there", () => {
    const r = zoomedIn(false);
    const c = r.result.current;
    beginSkyFlight(c.getRig(), c.getFlight(), { yawRad: c.getRig().yawRad, depth: 1.5 * P });
    beginSkyPanFlight(c.getRig(), c.getPanFlight(), 3);
    const depth = c.getRig().depth;
    act(() => c.releaseZoom());
    expect(c.getRig().phase).toBe("MANUAL");
    expect(c.getRig().depth).toBe(depth);
    expect(c.getPanFlight().active).toBe(false);
  });

  it("USC11 (MFW-178) leaving the world view cuts to the normal zoom, inside the bounds", () => {
    for (const mode of ["CUSTOMIZE", "RITUAL_RELEASE", null] as const) {
      const r = zoomedIn();
      const c = r.result.current;
      c.getRig().panX = 6;
      r.rerender(base({ mode, zone: 3, currentZoneId: 3 }));
      expect(skyZoomFactor(c.getSkyZoom())).toBe(1);
      expect(isSkyZoomMoving(c.getSkyZoom())).toBe(false);
      expect(c.getRig().panX).toBe(4);
      r.unmount();
    }
  });

  it("USC12 (MFW-178) a new zone at the bottom keeps a zoomed-in viewer on the star, the newest zone's too", () => {
    const r = renderHook((x: UseSkyCameraArgs) => useSkyCamera(x), { initialProps: base() });
    const c = r.result.current;
    beginSkyZoom(c.getSkyZoom(), 5, true);
    c.getRig().depth = 5.4 * P;
    r.rerender(base({ zoneCount: 7 }));
    expect(c.getSkyZoom().held).toBe(true);
    expect(c.getRig().depth).toBe(5.4 * P);
    expect(zones.setCurrentStretch).not.toHaveBeenCalledWith(7);
  });
});
