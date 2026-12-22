import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InteractionMode } from "@/core/interaction";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useUIStore } from "@/store/useUIStore";
import { useWorldStore } from "@/store/useWorldStore";
import { useChristmasFindMy } from "./useChristmasFindMy";

function ornament(id: string, zoneId: number, angleDeg: number): PublicCreation {
  return {
    id,
    eventId: "christmas",
    zoneId,
    appearance: { design: "ball_01" },
    coord: { mode: "CYLINDRICAL_SURFACE", tierId: 1, angleDeg, heightRatio: 0.5 },
    publicWishText: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    expiresAt: "2027-01-20T00:00:00.000Z",
    displayName: null,
  };
}

const MINE = ornament("mine", 2, 195);
const fly = vi.fn<(band: number, angleDeg: number) => void>();

interface Props {
  mode: InteractionMode | null;
  sceneShown: boolean;
}
function setup(initial: Props = { mode: "WORLD_EXPLORE", sceneShown: true }) {
  return renderHook((p: Props) => useChristmasFindMy({ ...p, flyToTreeSlot: fly }), { initialProps: initial });
}
const request = (id: string | null) =>
  act(() => useWorldStore.setState((s) => ({ focusedCreationId: id, focusRequestId: s.focusRequestId + 1 })));

beforeEach(() => {
  fly.mockReset();
  useWorldStore.setState(useWorldStore.getInitialState(), true);
  useWorldStore.setState({ zoneItems: [MINE], streamedZoneItems: { 2: [MINE] }, currentZoneId: 2 });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useChristmasFindMy (MFW-111)", () => {
  it("FH1 a focus request flies once to the item's band and angle and marks it", () => {
    const { result } = setup();
    expect(result.current).toEqual({ markedId: null, requestId: 0 });
    request("mine");
    expect(fly).toHaveBeenCalledTimes(1);
    expect(fly).toHaveBeenCalledWith(2, 195);
    expect(result.current).toEqual({ markedId: "mine", requestId: 1 });
  });

  it("FH2 CUSTOMIZE, RITUAL_RELEASE or a hidden scene: no flight and no mark", () => {
    for (const p of [
      { mode: "CUSTOMIZE", sceneShown: true },
      { mode: "RITUAL_RELEASE", sceneShown: true },
      { mode: "WORLD_EXPLORE", sceneShown: false },
    ] as const) {
      const { result, unmount } = setup(p);
      request("mine");
      expect(fly).not.toHaveBeenCalled();
      expect(result.current.markedId).toBeNull();
      unmount();
    }
  });

  it("FH3 a request that predates the mount never flies; a later bump does", () => {
    useWorldStore.setState({ focusedCreationId: "mine", focusRequestId: 3 });
    const { result } = setup();
    expect(fly).not.toHaveBeenCalled();
    expect(result.current).toEqual({ markedId: "mine", requestId: 3 });
    request("mine");
    expect(fly).toHaveBeenCalledTimes(1);
  });

  it("FH4 a second request for the same id flies again and bumps requestId", () => {
    const { result } = setup();
    request("mine");
    request("mine");
    expect(fly).toHaveBeenCalledTimes(2);
    expect(result.current.requestId).toBe(2);
  });

  it("FH4b the item is also found in a streamed band that is not the current zone", () => {
    const other = ornament("other", 3, 45);
    useWorldStore.setState({ streamedZoneItems: { 2: [MINE], 3: [other] } });
    setup();
    request("other");
    expect(fly).toHaveBeenCalledWith(3, 45);
  });

  it("FH5 an id in no list: no flight", () => {
    setup();
    request("missing");
    expect(fly).not.toHaveBeenCalled();
  });

  it("FH6 the hook writes no store (nothing the MFW-112 bubble reads) and calls nothing but the flight", () => {
    const { result } = setup();
    // spyOn calls through: the only world write is the request itself; the UI store is never written.
    const world = vi.spyOn(useWorldStore, "setState");
    const ui = vi.spyOn(useUIStore, "setState");
    request("mine");
    act(() => {});
    expect(world).toHaveBeenCalledTimes(1);
    expect(ui).not.toHaveBeenCalled();
    expect(fly).toHaveBeenCalledTimes(1);
    expect(result.current.markedId).toBe("mine");
  });

  it("FH7 (MFW-170) the star leads to the stored coord, after the flight started; an ornament without a tree coord gets neither", () => {
    const calls: string[] = [];
    fly.mockImplementation(() => void calls.push("fly"));
    const leadStarTo = vi.fn(() => void calls.push("star"));
    renderHook(() => useChristmasFindMy({ mode: "WORLD_EXPLORE", sceneShown: true, flyToTreeSlot: fly, leadStarTo }));
    request("mine");
    expect(calls).toEqual(["fly", "star"]);
    expect(leadStarTo).toHaveBeenCalledWith(MINE.coord);
    const river = { ...ornament("river", 2, 0), coord: { mode: "SPLINE_PATH", laneId: 0, spawnProgress: 0, speedFactor: 1, lateralOffset: 0 } };
    useWorldStore.setState({ zoneItems: [river as PublicCreation] });
    request("river");
    expect(calls).toHaveLength(2);
  });
});
