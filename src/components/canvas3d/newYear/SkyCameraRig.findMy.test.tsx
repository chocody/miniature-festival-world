import { render } from "@testing-library/react";
import { InstancedMesh, Matrix4, OrthographicCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_FIND_MY_VIEW } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE } from "@/config/events/newYear.sky.config";
import {
  beginSkyPanFlight,
  beginSkyZoom,
  createSkyPanFlight,
  createSkyZoom,
  releaseSkyZoom,
  skyFindMyPose,
  type SkyPanFlightState,
} from "@/core/camera/skyFindMy";
import { skyCoordToWorld, skySlots } from "@/core/world/constellationSky";
import { skyRigBounds } from "@/core/camera/skyRig";
import { createTreeRiseState } from "@/core/camera/treeGrowth";
import { bandFocusDepth, createTreeRigState, type TreeRigState } from "@/core/camera/treeRig";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
import { createNewYearEnvironmentAssets } from "./newYearEnvironmentMeshes";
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
const bounds = skyRigBounds(M, N, NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE.width);

let rig: TreeRigState;
let pan: SkyPanFlightState;
let camera: OrthographicCamera;
const invalidate = vi.fn();
const SIZE = { width: 390, height: 844 };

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
const tick = (deltaSeconds = 0.016) => frame.cb!({ camera, invalidate, size: SIZE }, deltaSeconds);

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

describe("SkyCameraRig Find My zoom (MFW-178)", () => {
  const FRAMED = 78;
  const SLOT = skySlots(NEW_YEAR_SKY)[32];
  /** Screen position of the star of zone 2 in slot 32: fractions of the view, from its middle, up and right positive. */
  const onScreen = () => {
    camera.updateMatrixWorld(true);
    const at = skyCoordToWorld(NEW_YEAR_SKY, SLOT, 2, N);
    const p = new Vector3(at.x, at.y, at.z).project(camera);
    return { x: p.x / 2, y: p.y / 2 };
  };
  beforeEach(() => {
    camera = new OrthographicCamera(-SIZE.width / 2, SIZE.width / 2, SIZE.height / 2, -SIZE.height / 2, 0.1, 100);
  });

  it("SCF5 in: the zoom grows to the factor and the star rests below the middle; released: exactly the framed zoom, no jump on the way", () => {
    const zoom = createSkyZoom();
    const pose = skyFindMyPose(M, NEW_YEAR_SKY, N, 2, SLOT);
    rig = createTreeRigState(pose.depth);
    rig.panX = pose.panX;
    render(<SkyCameraRig {...props({ getSkyZoom: () => zoom, getFramedZoom: () => FRAMED })} />);
    tick();
    expect(camera.zoom).toBe(FRAMED);
    expect(onScreen().y).toBeCloseTo(0, 9);
    beginSkyZoom(zoom, 5, false);
    const run = () => {
      let last = camera.zoom;
      for (let i = 0; i < 1000; i++) {
        invalidate.mockClear();
        tick();
        expect(Math.max(camera.zoom / last, last / camera.zoom)).toBeLessThan(1.15);
        last = camera.zoom;
        if (invalidate.mock.calls.length === 0) return;
      }
      throw new Error("the rig keeps asking for frames");
    };
    run();
    expect(camera.zoom).toBeCloseTo(FRAMED * 5, 9);
    expect(onScreen().x).toBeCloseTo(0, 9);
    expect(onScreen().y).toBeCloseTo(-NEW_YEAR_FIND_MY_VIEW.drop, 9);
    releaseSkyZoom(zoom, rig);
    run();
    expect(camera.zoom).toBe(FRAMED);
    expect(rig.panX).toBe(Math.max(bounds.minPanX!, Math.min(bounds.maxPanX!, pose.panX)));
  });

  it("SCF6 reduced motion: one frame each way", () => {
    const zoom = createSkyZoom();
    render(<SkyCameraRig {...props({ reducedMotion: true, getSkyZoom: () => zoom, getFramedZoom: () => FRAMED })} />);
    beginSkyZoom(zoom, 5, true);
    tick();
    expect(camera.zoom).toBeCloseTo(FRAMED * 5, 9);
    releaseSkyZoom(zoom, rig);
    tick();
    expect(camera.zoom).toBe(FRAMED);
  });

  it("SCF7 the background stars keep their size on screen: scaled by 1 / the zoom, and exactly restored", () => {
    const zoom = createSkyZoom();
    const assets = createNewYearEnvironmentAssets("HIGH");
    const mesh: InstancedMesh = assets.backgroundStars;
    const width = () => {
      const p = mesh.geometry.getAttribute("position");
      const xs = Array.from({ length: p.count }, (_, i) => p.getX(i));
      return Math.max(...xs) - Math.min(...xs);
    };
    const rest = width();
    const m0 = new Matrix4();
    mesh.getMatrixAt(3, m0);
    render(<SkyCameraRig {...props({ getSkyZoom: () => zoom, getFramedZoom: () => FRAMED, backgroundStarsRef: { current: mesh } })} />);
    beginSkyZoom(zoom, 5, true);
    tick();
    expect(width()).toBeCloseTo(rest / 5, 6);
    releaseSkyZoom(zoom, rig);
    for (let i = 0; i < 1000 && camera.zoom !== FRAMED; i++) tick();
    expect(width()).toBe(rest);
    const m1 = new Matrix4();
    mesh.getMatrixAt(3, m1);
    expect(m1.equals(m0)).toBe(true);
    assets.dispose();
  });
});
