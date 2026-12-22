import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_FIND_MY_VIEW, NEW_YEAR_SKY_FLIGHT } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE } from "@/config/events/newYear.sky.config";
import { createSkyPanFlight, createSkyZoom, skyFindMyPose, skyZoomFactor, stepSkyZoom } from "@/core/camera/skyFindMy";
import { createTreeRiseState } from "@/core/camera/treeGrowth";
import { bandFocusDepth, createTreeRigState } from "@/core/camera/treeRig";
import type { InteractionMode } from "@/core/interaction";
import { skyRigBounds } from "@/core/camera/skyRig";
import { skySlots } from "@/core/world/constellationSky";
import { skyStarSize } from "@/core/world/skyStars";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
import { useNewYearFindMy } from "./useNewYearFindMy";

const M = NEW_YEAR_SKY_RIG_METRICS;
const SLOTS = skySlots(NEW_YEAR_SKY);
const N = 6;

function star(id: string, zoneId: number, slot: number, coord: PublicCreation["coord"] = { ...SLOTS[slot] }): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId,
    appearance: { design: "star_classic_01" },
    coord,
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
}
const MINE = star("mine", 2, 32);
const POSE = skyFindMyPose(M, NEW_YEAR_SKY, N, 2, SLOTS[32]);

interface Props {
  mode: InteractionMode | null;
  sceneShown: boolean;
}
const requestFrame = vi.fn();
let rig = createTreeRigState(bandFocusDepth(M, N, N));
let flight = createTreeRiseState();
let pan = createSkyPanFlight();
let zoom = createSkyZoom();
const getters = { getRig: () => rig, getFlight: () => flight, getPanFlight: () => pan, getSkyZoom: () => zoom };
/** Every star ends equally large: a small one is zoomed in on more. */
const ZOOM = NEW_YEAR_FIND_MY_VIEW.zoom / skyStarSize(NEW_YEAR_SKY, 2, SLOTS[32]);

function setup(initial: Props = { mode: "WORLD_EXPLORE", sceneShown: true }) {
  return renderHook(
    (p: Props) => useNewYearFindMy({ ...p, zoneCount: N, ...getters, requestFrame }),
    { initialProps: initial },
  );
}
const request = (id: string | null) =>
  act(() => useWorldStore.setState((s) => ({ focusedCreationId: id, focusRequestId: s.focusRequestId + 1 })));

beforeEach(() => {
  rig = createTreeRigState(bandFocusDepth(M, N, N));
  flight = createTreeRiseState();
  pan = createSkyPanFlight();
  zoom = createSkyZoom();
  requestFrame.mockReset();
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), reducedMotion: false }, true);
  useWorldStore.setState(useWorldStore.getInitialState(), true);
  useWorldStore.setState({ zoneItems: [], streamedZoneItems: { 2: [MINE] }, currentZoneId: 6, zoneCount: N });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useNewYearFindMy (MFW-144)", () => {
  it("NFH1 a request flies and pans to the star, zooms in, marks it and asks for a frame", () => {
    const { result } = setup();
    expect(result.current.markedId).toBeNull();
    request("mine");
    expect(rig.phase).toBe("FLIGHT");
    expect(rig.targetDepth).toBe(POSE.depth);
    expect(pan.active).toBe(true);
    expect(pan.targetPanX).toBe(POSE.panX);
    expect(zoom.held).toBe(true);
    expect(Math.exp(zoom.target)).toBeCloseTo(ZOOM, 12);
    expect(skyZoomFactor(zoom)).toBeCloseTo(1, 12);
    expect(result.current.markedId).toBe("mine");
    expect(result.current.requestId).toBe(1);
    expect(requestFrame).toHaveBeenCalled();
  });

  it("NFH2 reduced motion: an instant cut to the pose", () => {
    useDeviceStore.setState({ reducedMotion: true });
    setup();
    request("mine");
    expect(rig.depth).toBe(POSE.depth);
    expect(rig.panX).toBe(POSE.panX);
    expect(rig.phase).toBe("MANUAL");
    expect(pan.active).toBe(false);
    expect(pan.spring.offset).toBe(0);
    expect(flight.offset).toBe(0);
    expect(skyZoomFactor(zoom)).toBeCloseTo(ZOOM, 12);
  });

  it("NFH3 CUSTOMIZE, RITUAL_RELEASE or a hidden scene: no move and no mark", () => {
    for (const p of [
      { mode: "CUSTOMIZE", sceneShown: true },
      { mode: "RITUAL_RELEASE", sceneShown: true },
      { mode: "WORLD_EXPLORE", sceneShown: false },
    ] as const) {
      rig = createTreeRigState(bandFocusDepth(M, N, N));
      const { result, unmount } = setup(p);
      request("mine");
      expect(rig.phase, p.mode).toBe("MANUAL");
      expect(rig.panX).toBe(0);
      expect(pan.active).toBe(false);
      expect(zoom.held).toBe(false);
      expect(result.current.markedId).toBeNull();
      unmount();
    }
  });

  it("NFH4 a request from before the mount never flies; a later bump does", () => {
    useWorldStore.setState({ focusedCreationId: "mine", focusRequestId: 3 });
    const { result } = setup();
    expect(rig.phase).toBe("MANUAL");
    expect(pan.active).toBe(false);
    expect(result.current.markedId).toBe("mine");
    request("mine");
    expect(rig.phase).toBe("FLIGHT");
    expect(pan.active).toBe(true);
  });

  it("NFH5 the item is found in a streamed zone that is not current", () => {
    useWorldStore.setState({ zoneItems: [star("cur", 6, 1)], streamedZoneItems: { 6: [star("cur", 6, 1)], 2: [MINE] }, currentZoneId: 6 });
    setup();
    request("mine");
    expect(rig.targetDepth).toBe(POSE.depth);
    expect(pan.targetPanX).toBe(POSE.panX);
  });

  it("NFH6 an unknown id, or a coord that is not PLANAR_ZONE, leaves the rig unchanged", () => {
    const bad = star("bad", 2, 0, { mode: "CYLINDRICAL_SURFACE", tierId: 1, angleDeg: 10, heightRatio: 0.5 });
    useWorldStore.setState({ streamedZoneItems: { 2: [MINE, bad] } });
    setup();
    request("unknown");
    request("bad");
    expect(rig.phase).toBe("MANUAL");
    expect(rig.depth).toBe(bandFocusDepth(M, N, N));
    expect(rig.panX).toBe(0);
    expect(pan.active).toBe(false);
    expect(zoom.held).toBe(false);
    expect(requestFrame).not.toHaveBeenCalled();
  });

  it("NFH8 isFlying is true while the rig is in FLIGHT the pan runs or the zoom goes in, false otherwise", () => {
    const { result } = setup();
    expect(result.current.isFlying()).toBe(false);
    request("mine");
    expect(result.current.isFlying()).toBe(true);
    rig.phase = "MANUAL";
    expect(result.current.isFlying()).toBe(true);
    pan.active = false;
    expect(result.current.isFlying()).toBe(true);
    const bounds = skyRigBounds(M, N, NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE.width);
    while (stepSkyZoom(zoom, rig, false, bounds, 16, false, NEW_YEAR_SKY_FLIGHT));
    expect(zoom.held).toBe(true);
    expect(result.current.isFlying()).toBe(false);
    rig.phase = "FLIGHT";
    expect(result.current.isFlying()).toBe(true);
  });

  it("NFH9 the world store is untouched by a request", () => {
    setup();
    request("mine");
    const before = structuredClone(useWorldStore.getState());
    request("mine");
    const after = useWorldStore.getState();
    expect({ ...after, focusRequestId: 0 }).toEqual({ ...before, focusRequestId: 0 });
    expect(after.focusedCreationId).toBe(before.focusedCreationId);
  });
});
