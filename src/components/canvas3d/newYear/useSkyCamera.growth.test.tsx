import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SKY_ROW_PITCH } from "@/config/events/newYear.sky.config";
import { bandFocusDepth } from "@/core/camera/treeRig";
import type { InteractionMode } from "@/core/interaction";
import { useDeviceStore } from "@/store/useDeviceStore";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
import { useSkyCamera, type UseSkyCameraArgs } from "./useSkyCamera";

/* MFW-143: the zone-count growth applies the 16.23 rule to the sky rig and starts the rise. */

const zones = vi.hoisted(() => ({ setStreamRadius: vi.fn(), setCurrentStretch: vi.fn() }));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => zones }));

const M = NEW_YEAR_SKY_RIG_METRICS;
const P = SKY_ROW_PITCH;
const requestFrame = vi.fn();
const getZoom = () => 80;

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
const mount = (over: Partial<UseSkyCameraArgs> = {}) =>
  renderHook((a: UseSkyCameraArgs) => useSkyCamera(a), { initialProps: base(over) });

beforeEach(() => {
  zones.setStreamRadius.mockClear();
  zones.setCurrentStretch.mockClear();
  requestFrame.mockClear();
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), reducedMotion: false }, true);
});
afterEach(cleanup);

describe("useSkyCamera growth (MFW-143)", () => {
  it("USG1 a newest-zone viewer ends on the new newest zone, held in world space", () => {
    const r = mount();
    r.rerender(base({ zoneCount: 7 }));
    const rig = r.result.current.getRig();
    expect(Math.abs(rig.depth - bandFocusDepth(M, 7, 7))).toBeLessThanOrEqual(1e-9);
    expect(rig.phase).toBe("MANUAL");
    expect(r.result.current.getRise().offset).toBe(-P);
    expect(r.result.current.getRise().cameraRides).toBe(false);
    expect(zones.setCurrentStretch).toHaveBeenCalledWith(7);
  });

  it("USG2 a viewer in zone 3 keeps their depth and the camera rides the rise", () => {
    const r = mount({ zone: 3, currentZoneId: 3 });
    const rig = r.result.current.getRig();
    const depth = rig.depth;
    r.rerender(base({ zoneCount: 7, zone: 3, currentZoneId: 3 }));
    expect(rig.depth).toBe(depth);
    expect(rig.phase).toBe("MANUAL");
    expect(r.result.current.getRise().offset).toBe(-P);
    expect(r.result.current.getRise().cameraRides).toBe(true);
    expect(zones.setCurrentStretch).not.toHaveBeenCalledWith(7);
  });

  it("USG3 reduced motion: no offset, cameraRides still tells who follows the newest", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const a = mount();
    a.rerender(base({ zoneCount: 7 }));
    expect(a.result.current.getRise().offset).toBe(0);
    expect(a.result.current.getRise().cameraRides).toBe(false);
    const b = mount({ zone: 3, currentZoneId: 3 });
    b.rerender(base({ zoneCount: 7, zone: 3, currentZoneId: 3 }));
    expect(b.result.current.getRise().offset).toBe(0);
    expect(b.result.current.getRise().cameraRides).toBe(true);
  });

  it("USG4 entering the world and a zone-only change are no growth", () => {
    const r = mount({ currentZoneId: null, zoneCount: 1, zone: 1 });
    r.rerender(base({ zoneCount: 6, zone: 6, currentZoneId: 6 }));
    expect(r.result.current.getRise().offset).toBe(0);
    r.rerender(base({ zoneCount: 6, zone: 4, currentZoneId: 4 }));
    expect(r.result.current.getRise().offset).toBe(0);
  });

  it("USG5 a shrink after a growth cuts the rise", () => {
    const r = mount();
    r.rerender(base({ zoneCount: 7 }));
    expect(r.result.current.getRise().offset).toBe(-P);
    r.rerender(base({ zoneCount: 6 }));
    expect(r.result.current.getRise().offset).toBe(0);
    expect(r.result.current.getRise().velocity).toBe(0);
  });

  it("USG6 a growth during a flight to the newest zone redirects the flight to the new newest zone", () => {
    const r = mount({ zone: 3, currentZoneId: 3 });
    r.rerender(base({ zone: 6, currentZoneId: 6 }));
    const rig = r.result.current.getRig();
    expect(rig.phase).toBe("FLIGHT");
    r.rerender(base({ zoneCount: 7, zone: 6, currentZoneId: 6 }));
    expect(rig.phase).toBe("FLIGHT");
    expect(Math.abs(rig.targetDepth - bandFocusDepth(M, 7, 7))).toBeLessThanOrEqual(1e-9);
    expect(r.result.current.getRise().cameraRides).toBe(false);
    expect(zones.setCurrentStretch).toHaveBeenCalledWith(7);
  });

  it("USG7 the send mode's virtual N + 1 rises too, with no flight", () => {
    const r = mount({ mode: "RITUAL_RELEASE" });
    r.rerender(base({ mode: "RITUAL_RELEASE", zoneCount: 7, zone: 7, currentZoneId: 6 }));
    const rig = r.result.current.getRig();
    expect(rig.phase).toBe("MANUAL");
    expect(Math.abs(rig.depth - bandFocusDepth(M, 7, 7))).toBeLessThanOrEqual(1e-9);
    expect(r.result.current.getRise().offset).toBe(-P);
    expect(r.result.current.getRise().cameraRides).toBe(false);
  });

  it("USG8 getRise and riseGroupRef are stable and distinct from the flight clock", () => {
    const r = mount();
    const first = r.result.current;
    r.rerender(base({ zoneCount: 7 }));
    expect(r.result.current.getRise).toBe(first.getRise);
    expect(r.result.current.riseGroupRef).toBe(first.riseGroupRef);
    expect(r.result.current.getRise()).not.toBe(r.result.current.getFlight());
  });
});
