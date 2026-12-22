import { render } from "@testing-library/react";
import { OrthographicCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_SKY_FLIGHT, NEW_YEAR_SKY_RIG } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE, SKY_PLANE_Z, SKY_ROW_PITCH } from "@/config/events/newYear.sky.config";
import { beginSkyFlight, skyRigBounds } from "@/core/camera/skyRig";
import { createTreeRiseState } from "@/core/camera/treeGrowth";
import { bandFocusDepth, createTreeRigState, treeTopY, type TreeRigState } from "@/core/camera/treeRig";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
import { SkyCameraRig, type SkyCameraRigProps } from "./SkyCameraRig";

const frame = vi.hoisted(() => ({ cb: null as ((state: unknown, delta: number) => void) | null }));
vi.mock("@react-three/fiber", () => ({
  useFrame: (cb: (state: unknown, delta: number) => void) => {
    frame.cb = cb;
  },
}));

const M = NEW_YEAR_SKY_RIG_METRICS;
const P = SKY_ROW_PITCH;
const h = NEW_YEAR_SKY_RIG.bandSwitchHysteresis;
const PHI = (NEW_YEAR_SKY_RIG.elevationDeg * Math.PI) / 180;
const N = 6;
const bounds = skyRigBounds(M, N, NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE.width);

let rig: TreeRigState;
let flight = createTreeRiseState();
let camera: OrthographicCamera;
const invalidate = vi.fn();
const onZoneChange = vi.fn();

const props = (over: Partial<SkyCameraRigProps> = {}): SkyCameraRigProps => ({
  getRig: () => rig,
  getFlight: () => flight,
  bounds,
  zoneCount: N,
  zone: 6,
  active: true,
  reportZones: true,
  onZoneChange,
  reducedMotion: false,
  ...over,
});
const tick = (deltaSeconds = 0.016) => frame.cb!({ camera, invalidate }, deltaSeconds);

beforeEach(() => {
  rig = createTreeRigState(bandFocusDepth(M, N, N));
  flight = createTreeRiseState();
  camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  invalidate.mockClear();
  onZoneChange.mockClear();
  frame.cb = null;
});
afterEach(() => {
  frame.cb = null;
});

describe("SkyCameraRig (MFW-137)", () => {
  it("SCR1 inactive: the camera is untouched and no zone is reported", () => {
    render(<SkyCameraRig {...props({ active: false })} />);
    rig.depth = 4 * P;
    tick();
    expect(camera.position.toArray()).toEqual([0, 0, 0]);
    expect(onZoneChange).not.toHaveBeenCalled();
  });

  it("SCR2 a MANUAL frame applies the pose", () => {
    render(<SkyCameraRig {...props()} />);
    rig.panX = 1.5;
    rig.depth = 2.5 * P;
    tick();
    const fy = treeTopY(M, N) - 2.5 * P;
    const D = NEW_YEAR_SKY_RIG.cameraDistance;
    expect(camera.position.x).toBeCloseTo(1.5, 12);
    expect(camera.position.y).toBeCloseTo(fy + D * Math.sin(PHI), 12);
    expect(camera.position.z).toBeCloseTo(SKY_PLANE_Z + D * Math.cos(PHI), 12);
    const dir = camera.getWorldDirection(new Vector3());
    expect(dir.y).toBeCloseTo(-Math.sin(PHI), 12);
    expect(dir.z).toBeCloseTo(-Math.cos(PHI), 12);
  });

  it("SCR3 the zone under the focus is reported once, with hysteresis; never while flying or unknown", () => {
    const r = render(<SkyCameraRig {...props()} />);
    rig.depth = 5 * P - h + 1e-6;
    tick();
    expect(onZoneChange).not.toHaveBeenCalled();
    rig.depth = 5 * P - h - 1e-6;
    tick();
    expect(onZoneChange).toHaveBeenCalledTimes(1);
    expect(onZoneChange).toHaveBeenCalledWith(5);
    tick();
    expect(onZoneChange).toHaveBeenCalledTimes(1);

    onZoneChange.mockClear();
    r.rerender(<SkyCameraRig {...props({ reportZones: false })} />);
    tick();
    expect(onZoneChange).not.toHaveBeenCalled();

    r.rerender(<SkyCameraRig {...props()} />);
    rig.phase = "FLIGHT";
    tick();
    expect(onZoneChange).not.toHaveBeenCalled();
    rig.phase = "MANUAL";

    r.rerender(<SkyCameraRig {...props({ zone: 5 })} />);
    rig.depth = 5 * P + h + 1e-6;
    tick();
    expect(onZoneChange).toHaveBeenCalledWith(6);
  });

  it("SCR4 a COAST invalidates every frame until rest, then goes MANUAL and stops", () => {
    render(<SkyCameraRig {...props()} />);
    rig.depth = 2.5 * P;
    rig.phase = "COAST";
    rig.velocityDepth = 3;
    let frames = 0;
    while (rig.phase === "COAST" && frames++ < 10_000) {
      invalidate.mockClear();
      tick();
      if (rig.phase === "COAST") expect(invalidate).toHaveBeenCalledTimes(1);
    }
    expect(rig.phase).toBe("MANUAL");
    invalidate.mockClear();
    tick();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("SCR5 a flight: reduced motion ends on the target in one frame; otherwise the first frame stays and it rests on the target", () => {
    const target = bandFocusDepth(M, N, 3);
    const from = rig.depth;
    const r = render(<SkyCameraRig {...props({ reducedMotion: true })} />);
    beginSkyFlight(rig, flight, { yawRad: rig.yawRad, depth: target });
    tick();
    expect(rig.depth).toBe(target);
    expect(rig.phase).toBe("MANUAL");

    rig.depth = from;
    r.rerender(<SkyCameraRig {...props({ reducedMotion: false })} />);
    beginSkyFlight(rig, flight, { yawRad: rig.yawRad, depth: target });
    tick();
    expect(rig.depth).toBe(from);
    expect(rig.phase).toBe("FLIGHT");
    expect(invalidate).toHaveBeenCalled();
    let frames = 0;
    while (rig.phase === "FLIGHT" && frames++ < 10_000) tick();
    expect(frames).toBeLessThan(10_000);
    expect(rig.depth).toBe(target);
    expect(rig.phase).toBe("MANUAL");
    expect(NEW_YEAR_SKY_FLIGHT.stepMs).toBeGreaterThan(0);
  });

  it("SCR6 a stop request clears the flight offset and keeps the depth", () => {
    render(<SkyCameraRig {...props()} />);
    beginSkyFlight(rig, flight, { yawRad: rig.yawRad, depth: bandFocusDepth(M, N, 2) });
    tick();
    tick();
    rig.phase = "MANUAL";
    rig.stopFlightRequested = true;
    const depth = rig.depth;
    expect(flight.offset).not.toBe(0);
    tick();
    expect(rig.stopFlightRequested).toBe(false);
    expect(flight.offset).toBe(0);
    expect(rig.depth).toBe(depth);
  });

  it("SCR-CAM onCamera runs after the camera is placed, and not while the HERO pose owns it (MFW-179)", () => {
    const seen: number[] = [];
    const onCamera = vi.fn((c: { position: { y: number } }) => void seen.push(c.position.y));
    const r = render(<SkyCameraRig {...props({ onCamera })} />);
    tick();
    expect(seen).toEqual([camera.position.y]);
    expect(seen[0]).not.toBe(0);
    r.rerender(<SkyCameraRig {...props({ onCamera, active: false })} />);
    tick();
    expect(onCamera).toHaveBeenCalledTimes(1);
  });

  it("SCR-FX onFrame runs once per frame whether the rig is active or not; a true return invalidates (MFW-149)", () => {
    for (const active of [false, true]) {
      const onFrame = vi.fn(() => false);
      const r = render(<SkyCameraRig {...props({ active, onFrame })} />);
      invalidate.mockClear();
      tick();
      expect(onFrame, String(active)).toHaveBeenCalledTimes(1);
      expect(invalidate, String(active)).not.toHaveBeenCalled(); // a MANUAL rig at rest requests nothing
      onFrame.mockReturnValue(true);
      tick();
      expect(onFrame, String(active)).toHaveBeenCalledTimes(2);
      expect(invalidate, String(active)).toHaveBeenCalled();
      r.unmount();
    }
  });
});
