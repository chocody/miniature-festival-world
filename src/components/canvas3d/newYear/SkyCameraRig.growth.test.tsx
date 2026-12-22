import { render } from "@testing-library/react";
import { Group, OrthographicCamera } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_YEAR_SKY_RIG } from "@/config/events/newYear.camera.config";
import { NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE, SKY_ROW_PITCH } from "@/config/events/newYear.sky.config";
import { skyRigBounds } from "@/core/camera/skyRig";
import { createTreeRiseState, startTreeRise, type TreeRiseState } from "@/core/camera/treeGrowth";
import { bandFocusDepth, createTreeRigState, treeTopY, type TreeRigState } from "@/core/camera/treeRig";
import { NEW_YEAR_SKY_RIG_METRICS } from "./newYearCamera";
import { SkyCameraRig, type SkyCameraRigProps } from "./SkyCameraRig";

/* MFW-143: the sky rise steps on SkyCameraRig's one frame loop and moves the rise group. */

const frame = vi.hoisted(() => ({ cb: null as ((state: unknown, delta: number) => void) | null }));
vi.mock("@react-three/fiber", () => ({
  useFrame: (cb: (state: unknown, delta: number) => void) => {
    frame.cb = cb;
  },
}));

const M = NEW_YEAR_SKY_RIG_METRICS;
const P = SKY_ROW_PITCH;
const PHI = (NEW_YEAR_SKY_RIG.elevationDeg * Math.PI) / 180;
const N = 6;
const bounds = skyRigBounds(M, N, NEW_YEAR_SKY, NEW_YEAR_SKY_FRAME_VIEW_SIZE.width);

let rig: TreeRigState;
let flight = createTreeRiseState();
let rise: TreeRiseState;
let camera: OrthographicCamera;
let group: Group;
const invalidate = vi.fn();

const props = (over: Partial<SkyCameraRigProps> = {}): SkyCameraRigProps => ({
  getRig: () => rig,
  getFlight: () => flight,
  bounds,
  zoneCount: N,
  zone: 6,
  active: true,
  reportZones: false,
  onZoneChange: vi.fn(),
  reducedMotion: false,
  getRise: () => rise,
  riseGroupRef: { current: group },
  ...over,
});
const tick = (deltaSeconds = 0.016) => frame.cb!({ camera, invalidate }, deltaSeconds);
const focusY = () => camera.position.y - NEW_YEAR_SKY_RIG.cameraDistance * Math.sin(PHI);

beforeEach(() => {
  rig = createTreeRigState(bandFocusDepth(M, N, 3));
  flight = createTreeRiseState();
  rise = createTreeRiseState();
  group = new Group();
  camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  invalidate.mockClear();
  frame.cb = null;
});
afterEach(() => {
  frame.cb = null;
});

describe("SkyCameraRig growth (MFW-143)", () => {
  it("SCRG1 the group starts at -P with the camera riding it, springs to 0 and then stops invalidating", () => {
    startTreeRise(rise, P, true, false);
    render(<SkyCameraRig {...props()} />);
    tick();
    expect(group.position.y).toBe(-P);
    expect(Math.abs(focusY() - (treeTopY(M, N) - P - rig.depth))).toBeLessThanOrEqual(1e-9);
    expect(invalidate).toHaveBeenCalled();
    for (let i = 0; i < 600; i++) tick();
    expect(group.position.y).toBe(0);
    expect(Math.abs(focusY() - (treeTopY(M, N) - rig.depth))).toBeLessThanOrEqual(1e-9);
    invalidate.mockClear();
    tick();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("SCRG2 a camera that does not ride the rise stays on the nominal top while the group is raised", () => {
    startTreeRise(rise, P, false, false);
    render(<SkyCameraRig {...props()} />);
    tick();
    expect(group.position.y).toBe(-P);
    expect(Math.abs(focusY() - (treeTopY(M, N) - rig.depth))).toBeLessThanOrEqual(1e-9);
  });

  it("SCRG3 reduced motion cuts the rise on the first frame", () => {
    rise.offset = -P;
    render(<SkyCameraRig {...props({ reducedMotion: true })} />);
    tick();
    expect(rise.offset).toBe(0);
    expect(group.position.y).toBe(0);
  });

  it("SCRG4 inactive (CUSTOMIZE): the rise still settles and the camera is untouched", () => {
    startTreeRise(rise, P, true, false);
    render(<SkyCameraRig {...props({ active: false })} />);
    tick();
    expect(group.position.y).toBe(-P);
    for (let i = 0; i < 600; i++) tick();
    expect(group.position.y).toBe(0);
    expect(camera.position.toArray()).toEqual([0, 0, 0]);
  });
});
