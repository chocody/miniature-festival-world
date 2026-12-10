import { render } from "@testing-library/react";
import { OrthographicCamera } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { beginSkyPanFlight, createSkyPanFlight, type SkyPanFlightState } from "@/core/camera/skyFindMy";
import { skyRigBounds } from "@/core/camera/skyRig";
import { createTreeRiseState } from "@/core/camera/treeGrowth";
import { bandFocusDepth, createTreeRigState, type TreeRigState } from "@/core/camera/treeRig";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
import { SkyCameraRig, type SkyCameraRigProps } from "./SkyCameraRig";

/* MFW-144: SkyCameraRig steps the Find My pan flight in its one frame loop. */

const frame = vi.hoisted(() => ({ cb: null as ((state: unknown, delta: number) => void) | null }));
vi.mock("@react-three/fiber", () => ({
  useFrame: (cb: (state: unknown, delta: number) => void) => {
    frame.cb = cb;
  },
}));

const M = NEW_YEAR_SKY_RIG_METRICS;
const N = 6;
const bounds = skyRigBounds(M, N, NEW_YEAR_SKY);

let rig: TreeRigState;
let pan: SkyPanFlightState;
let camera: OrthographicCamera;
const invalidate = vi.fn();

const props = (over: Partial<SkyCameraRigProps> = {}): SkyCameraRigProps => ({
  getRig: () => rig,
  getFlight: () => createTreeRiseState(),
  getPanFlight: () => pan,
  bounds,
  zoneCount: N,
  zone: 6,
  active: true,
  reportZones: false,
  onZoneChange: vi.fn(),
  reducedMotion: false,
  ...over,
});
const tick = (deltaSeconds = 0.016) => frame.cb!({ camera, invalidate }, deltaSeconds);

beforeEach(() => {
  rig = createTreeRigState(bandFocusDepth(M, N, N));
  pan = createSkyPanFlight();
  camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  invalidate.mockClear();
  frame.cb = null;
});
afterEach(() => {
  frame.cb = null;
});

describe("SkyCameraRig Find My pan (MFW-144)", () => {
  it("SCF1 an active pan moves the camera x, invalidates while moving and ends exactly on the target", () => {
    render(<SkyCameraRig {...props()} />);
    beginSkyPanFlight(rig, pan, -2.5);
    tick();
    expect(camera.position.x).toBe(0);
    expect(invalidate).toHaveBeenCalled();
    tick();
    tick();
    expect(camera.position.x).toBeLessThan(0);
    let frames = 0;
    while (pan.active && frames++ < 10_000) {
      invalidate.mockClear();
      tick();
      if (pan.active) expect(invalidate).toHaveBeenCalled();
    }
    expect(frames).toBeLessThan(10_000);
    expect(camera.position.x).toBe(-2.5);
  });

  it("SCF2 reduced motion: one frame lands the camera x on the target", () => {
    render(<SkyCameraRig {...props({ reducedMotion: true })} />);
    beginSkyPanFlight(rig, pan, -2.5);
    tick();
    expect(camera.position.x).toBe(-2.5);
    expect(pan.active).toBe(false);
  });

  it("SCF3 when the pan is not active it is not stepped", () => {
    render(<SkyCameraRig {...props()} />);
    beginSkyPanFlight(rig, pan, -2.5);
    pan.active = false;
    tick();
    expect(rig.panX).toBe(0);
    expect(camera.position.x).toBe(0);
  });

  it("SCF4 without getPanFlight the camera x always equals rig.panX", () => {
    render(<SkyCameraRig {...props({ getPanFlight: undefined })} />);
    rig.panX = 1.25;
    tick();
    expect(camera.position.x).toBe(1.25);
    rig.panX = -0.75;
    tick();
    expect(camera.position.x).toBe(-0.75);
  });
});
