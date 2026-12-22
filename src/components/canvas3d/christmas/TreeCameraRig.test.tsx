import { createRef } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DirectionalLight, Group, OrthographicCamera, Vector3 } from "three";
import { CHRISTMAS_TREE_RIG } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { LIGHT_PRESETS, type LightPresetId, type SceneLightPresetSpec } from "@/config/look.config";
import { createTreeRiseState, startTreeRise, stepTreeRise, type TreeRiseState } from "@/core/camera/treeGrowth";
import { CHRISTMAS_TREE_RISE } from "@/config/events/christmas.scene.config";
import { bandHeight } from "@/core/world/growingTree";
import {
  applyTreeDrag,
  applyTreeRigPose,
  bandFocusDepth,
  bandTopDepth,
  createTreeRigState,
  endTreeDrag,
  getTreeBandPose,
  treeRigBounds,
  treeTopY,
  type TreeRigState,
} from "@/core/camera/treeRig";
import { CHRISTMAS_TREE_BAND_METRICS } from "./christmasCamera";
import { TreeCameraRig, type TreeCameraRigHandle } from "./TreeCameraRig";

const fiber = vi.hoisted(() => ({
  frame: null as null | ((state: { camera: unknown; invalidate: () => void }, delta: number) => void),
  invalidate: (() => {}) as () => void,
}));

vi.mock("@react-three/fiber", () => {
  const noop = () => {};
  return {
    useFrame: (cb: typeof fiber.frame) => {
      fiber.frame = cb;
    },
    useThree: (sel: (s: { invalidate: () => void }) => unknown) => sel({ invalidate: fiber.invalidate }),
    addEffect: () => noop,
    applyProps: noop,
    invalidate: noop,
  };
});

const spring = vi.hoisted(() => {
  const values = { yawRad: 0, depth: 0 };
  const make = (k: keyof typeof values) => ({ get: () => values[k] });
  return {
    values,
    /** The props object the component's useSpring factory returned (its onRest is the flight-end hook). */
    props: null as null | { onRest?: (result: { value: { yawRad: number; depth: number } }) => void },
    springs: { yawRad: make("yawRad"), depth: make("depth") },
    api: { set: (() => {}) as unknown, start: (() => {}) as unknown, stop: (() => {}) as unknown } as {
      set: ReturnType<typeof vi.fn>;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
    },
  };
});

vi.mock("@react-spring/three", () => ({
  useSpring: (factory: () => typeof spring.props) => {
    spring.props ??= factory();
    return [spring.springs, spring.api];
  },
}));

const M = CHRISTMAS_TREE_BAND_METRICS;
const CFG = CHRISTMAS_TREE_RIG;
const N = 12;
const BOUNDS = treeRigBounds(M, N);
const h = CFG.bandSwitchHysteresis;
const EPS = 1e-9;

let rig: TreeRigState;
let invalidateSpy: ReturnType<typeof vi.fn>;
let light: DirectionalLight;
const getRig = () => rig;

beforeEach(() => {
  rig = createTreeRigState(bandFocusDepth(M, N, N));
  invalidateSpy = vi.fn();
  fiber.invalidate = invalidateSpy as unknown as () => void;
  fiber.frame = null;
  Object.assign(spring.values, { yawRad: 0, depth: 0 });
  spring.api.set = vi.fn();
  spring.api.start = vi.fn();
  spring.api.stop = vi.fn();
  spring.props = null;
  light = new DirectionalLight();
});
afterEach(cleanup);

function frame(camera = new OrthographicCamera(), stateInvalidate = vi.fn()) {
  act(() => fiber.frame!({ camera, invalidate: stateInvalidate }, 1 / 60));
  return { camera, stateInvalidate };
}

interface RigProps {
  band?: number;
  reportBands?: boolean;
  reducedMotion?: boolean;
  lightPreset?: LightPresetId;
  lightPresets?: Readonly<Record<LightPresetId, SceneLightPresetSpec>>;
  /** MFW-109: the rise state and the rise group (both or neither). */
  rise?: TreeRiseState;
  riseGroup?: Group;
  onFrame?: (nowMs: number, flying: boolean) => boolean;
}

function renderRig(props: RigProps = {}) {
  const handleRef = createRef<TreeCameraRigHandle>();
  const onBandChange = vi.fn();
  const keyLightRef = { current: light };
  const view = (p: RigProps) => (
    <TreeCameraRig
      getRig={getRig}
      bounds={BOUNDS}
      bandCount={N}
      band={p.band ?? N}
      reportBands={p.reportBands ?? true}
      onBandChange={onBandChange}
      reducedMotion={p.reducedMotion ?? false}
      handleRef={handleRef}
      keyLightRef={keyLightRef}
      lightPreset={p.lightPreset ?? "DAY"}
      lightPresets={p.lightPresets}
      getRise={p.rise ? () => p.rise! : undefined}
      riseGroupRef={p.riseGroup ? { current: p.riseGroup } : undefined}
      onFrame={p.onFrame}
    />
  );
  const result = render(view(props));
  return { handleRef, onBandChange, rerender: (p: RigProps) => result.rerender(view(p)) };
}

describe("TreeCameraRig (MFW-103)", () => {
  it("TC1 FLIGHT frames copy the springs into the rig and the camera", () => {
    const { handleRef } = renderRig();
    act(() => handleRef.current!.flyTo({ yawRad: 1, depth: bandFocusDepth(M, N, 10) }));
    expect(rig.phase).toBe("FLIGHT");
    Object.assign(spring.values, { yawRad: 0.4, depth: 7 });
    const { camera } = frame();
    expect(rig).toMatchObject({ yawRad: 0.4, depth: 7, phase: "FLIGHT" });
    const expected = new OrthographicCamera();
    applyTreeRigPose(rig, CFG, treeTopY(M, N), expected);
    expect(camera.position.toArray()).toEqual(expected.position.toArray());
    expect(camera.quaternion.toArray()).toEqual(expected.quaternion.toArray());
  });

  it("TC2 COAST invalidates until rest, then MANUAL", () => {
    renderRig({ reportBands: false });
    applyTreeDrag(rig, 10, 0, 50, 0, BOUNDS, CFG);
    applyTreeDrag(rig, 10, 0, 50, 16, BOUNDS, CFG);
    expect(endTreeDrag(rig, 20, BOUNDS, false)).toBe(true);
    let lastInvalidate = vi.fn();
    let camera = new OrthographicCamera();
    let frames = 0;
    while (rig.phase === "COAST" && frames < 10_000) {
      lastInvalidate = vi.fn();
      ({ camera } = frame(camera, lastInvalidate));
      frames += 1;
      if (rig.phase === "COAST") expect(lastInvalidate).toHaveBeenCalledTimes(1);
    }
    expect(frames).toBeGreaterThan(1);
    expect(lastInvalidate).not.toHaveBeenCalled();
    expect(rig.phase).toBe("MANUAL");
  });

  it("TC3 rotateBy flies (normal) or cuts (reduced motion)", () => {
    const { handleRef } = renderRig();
    const depth = rig.depth;
    act(() => handleRef.current!.rotateBy(Math.PI / 4));
    expect(spring.api.start).toHaveBeenCalledWith({ to: { yawRad: Math.PI / 4, depth }, immediate: false });
    expect(rig.phase).toBe("FLIGHT");
    cleanup();

    rig = createTreeRigState(depth);
    spring.api.start = vi.fn();
    spring.api.set = vi.fn();
    const reduced = renderRig({ reducedMotion: true });
    act(() => reduced.handleRef.current!.rotateBy(Math.PI / 4));
    expect(spring.api.set).toHaveBeenLastCalledWith({ yawRad: Math.PI / 4, depth });
    expect(rig.yawRad).toBe(Math.PI / 4);
    expect(rig.phase).toBe("MANUAL");
    expect(spring.api.start).not.toHaveBeenCalled();
  });

  it("TC4 the band under the focus is reported once past the hysteresis; never without reportBands or in FLIGHT", () => {
    const { onBandChange } = renderRig({ band: N });
    rig.depth = bandTopDepth(M, N) - h / 2;
    frame();
    expect(onBandChange).not.toHaveBeenCalled();
    rig.depth = bandTopDepth(M, N) - h - 1e-6;
    frame();
    frame();
    expect(onBandChange).toHaveBeenCalledTimes(1);
    expect(onBandChange).toHaveBeenCalledWith(11);
    cleanup();

    rig = createTreeRigState(bandTopDepth(M, N) - h - 1e-6);
    const off = renderRig({ band: N, reportBands: false });
    frame();
    expect(off.onBandChange).not.toHaveBeenCalled();
    cleanup();

    rig = createTreeRigState(bandFocusDepth(M, N, N));
    const flying = renderRig({ band: N });
    act(() => flying.handleRef.current!.flyTo({ yawRad: 0, depth: bandFocusDepth(M, N, N) }));
    Object.assign(spring.values, { yawRad: 0, depth: bandTopDepth(M, N) - h - 1e-6 });
    frame();
    expect(flying.onBandChange).not.toHaveBeenCalled();
  });

  it("TC5 flyTo reports the destination band at once", () => {
    const { handleRef, onBandChange } = renderRig({ band: N });
    act(() => handleRef.current!.flyTo(getTreeBandPose(rig, M, N, 9)));
    expect(onBandChange).toHaveBeenCalledTimes(1);
    expect(onBandChange).toHaveBeenCalledWith(9);
  });

  it("TC6 the key light follows the focus and is re-applied on a new depth or preset", () => {
    const { rerender } = renderRig({ reportBands: false, lightPreset: "DAY" });
    const check = (preset: LightPresetId) => {
      const focusY = treeTopY(M, N) - rig.depth;
      const p = LIGHT_PRESETS[preset].key.position;
      expect(Math.abs(light.target.position.y - focusY)).toBeLessThanOrEqual(EPS);
      expect(light.position.toArray()).toEqual(new Vector3(p[0], p[1] + focusY, p[2]).toArray());
      const world = new Vector3().setFromMatrixPosition(light.target.matrixWorld);
      expect(Math.abs(world.y - focusY)).toBeLessThanOrEqual(EPS);
    };
    frame();
    check("DAY");
    rig.depth = bandFocusDepth(M, N, 5);
    frame();
    check("DAY");
    rerender({ reportBands: false, lightPreset: "NIGHT" });
    frame();
    check("NIGHT");
  });

  it("TC6b (MFW-102) the key light is placed from the presets passed in, and re-placed when they change", () => {
    const moved = (id: LightPresetId, dx: number): SceneLightPresetSpec => ({
      ...LIGHT_PRESETS[id],
      key: { ...LIGHT_PRESETS[id].key, position: [LIGHT_PRESETS[id].key.position[0] + dx, 9, 1] },
    });
    const custom = { DAY: moved("DAY", 1), NIGHT: moved("NIGHT", 2) };
    const { rerender } = renderRig({ reportBands: false, lightPreset: "NIGHT", lightPresets: custom });
    const expectFrom = (presets: Readonly<Record<LightPresetId, SceneLightPresetSpec>>, id: LightPresetId) => {
      const focusY = treeTopY(M, N) - rig.depth;
      const p = presets[id].key.position;
      expect(light.position.toArray()).toEqual(new Vector3(p[0], p[1] + focusY, p[2]).toArray());
    };
    frame();
    expectFrom(custom, "NIGHT");
    rerender({ reportBands: false, lightPreset: "NIGHT" });
    frame();
    expectFrom(LIGHT_PRESETS, "NIGHT");
  });

  it("TC7 stopFlightRequested stops the spring once", () => {
    const { handleRef } = renderRig({ reportBands: false });
    act(() => handleRef.current!.flyTo({ yawRad: 1, depth: rig.depth }));
    frame();
    applyTreeDrag(rig, 10, 0, 50, 0, BOUNDS, CFG);
    expect(rig.stopFlightRequested).toBe(true);
    frame();
    frame();
    expect(spring.api.stop).toHaveBeenCalledTimes(1);
    expect(rig.phase).toBe("MANUAL");
  });

  it("TC8 a flight that rests at its destination becomes MANUAL (band reports resume); an interrupted rest keeps FLIGHT", () => {
    const { handleRef, onBandChange } = renderRig({ band: N });
    const to = { yawRad: 0.5, depth: bandFocusDepth(M, N, 9) };
    act(() => handleRef.current!.flyTo(to));
    expect(rig.phase).toBe("FLIGHT");
    expect(onBandChange).toHaveBeenCalledTimes(1);
    invalidateSpy.mockClear();
    act(() => spring.props!.onRest!({ value: { yawRad: 0.2, depth: to.depth } }));
    expect(rig.phase).toBe("FLIGHT");
    expect(invalidateSpy).not.toHaveBeenCalled();
    act(() => spring.props!.onRest!({ value: { yawRad: to.yawRad, depth: to.depth } }));
    expect(rig).toMatchObject({ phase: "MANUAL", yawRad: to.yawRad, depth: to.depth });
    expect(invalidateSpy).toHaveBeenCalled();
    // MANUAL again: frames report again; band 9 was already reported by the flight (no repeat), a new band is.
    frame();
    expect(onBandChange).toHaveBeenCalledTimes(1);
    rig.depth = bandFocusDepth(M, N, 10);
    frame();
    expect(onBandChange).toHaveBeenCalledTimes(2);
    expect(onBandChange).toHaveBeenLastCalledWith(10);
  });

  it("TC9 onRest after user input took the camera changes nothing", () => {
    const { handleRef } = renderRig({ reportBands: false });
    act(() => handleRef.current!.flyTo({ yawRad: 1, depth: rig.depth }));
    applyTreeDrag(rig, 10, 0, 50, 0, BOUNDS, CFG);
    const snapshot = { ...rig };
    act(() => spring.props!.onRest!({ value: { yawRad: 1, depth: snapshot.depth } }));
    expect(rig).toEqual(snapshot);
  });

  it("TR-F1 MFW-111: onFrame runs once per frame with (performance.now(), flying); true asks for another frame", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1234);
    let answer = false;
    const onFrame = vi.fn<(nowMs: number, flying: boolean) => boolean>(() => answer);
    const { handleRef } = renderRig({ reportBands: false, onFrame });
    const manual = frame();
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(onFrame).toHaveBeenLastCalledWith(1234, false);
    expect(manual.stateInvalidate).not.toHaveBeenCalled();
    act(() => handleRef.current!.flyTo({ yawRad: 1, depth: bandFocusDepth(M, N, 10) }));
    answer = true;
    const flying = frame();
    expect(onFrame).toHaveBeenCalledTimes(2);
    expect(onFrame).toHaveBeenLastCalledWith(1234, true);
    expect(flying.stateInvalidate).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });
});

describe("TreeCameraRig tree rise (MFW-109)", () => {
  const S = bandHeight(CHRISTMAS_TREE, 2);
  /** Camera Y of the rig with no rise. */
  const restingCameraY = () => {
    const c = new OrthographicCamera();
    applyTreeRigPose(rig, CFG, treeTopY(M, N), c);
    return c.position.y;
  };

  it("TC10 a riding rise: the group starts at −S, springs to 0 on the rig's clock, and the camera rides it", () => {
    const rise = createTreeRiseState();
    startTreeRise(rise, S, true, false);
    const group = new Group();
    renderRig({ reportBands: false, rise, riseGroup: group });
    const base = restingCameraY();
    const camera = new OrthographicCamera();

    const f1 = frame(camera);
    expect(group.position.y).toBe(-S);
    expect(Math.abs(camera.position.y - (base - S))).toBeLessThanOrEqual(EPS);
    expect(f1.stateInvalidate).toHaveBeenCalled();

    frame(camera);
    expect(group.position.y).toBeGreaterThan(-S);
    expect(group.position.y).toBeLessThan(0);
    expect(Math.abs(camera.position.y - base - group.position.y)).toBeLessThanOrEqual(EPS);

    let last = f1;
    for (let i = 0; i < 180 && group.position.y !== 0; i += 1) last = frame(camera);
    expect(group.position.y).toBe(0);
    expect(rise.offset).toBe(0);
    expect(last.stateInvalidate).not.toHaveBeenCalled();
    expect(Math.abs(camera.position.y - base)).toBeLessThanOrEqual(EPS);
  });

  it("TC11 a held rise (cameraRides false): the camera stays put while the group goes from −S to 0", () => {
    const rise = createTreeRiseState();
    startTreeRise(rise, S, false, false);
    const group = new Group();
    renderRig({ reportBands: false, rise, riseGroup: group });
    const base = restingCameraY();
    const camera = new OrthographicCamera();
    frame(camera);
    expect(group.position.y).toBe(-S);
    for (let i = 0; i < 180 && group.position.y !== 0; i += 1) {
      expect(Math.abs(camera.position.y - base)).toBeLessThanOrEqual(EPS);
      frame(camera);
    }
    expect(group.position.y).toBe(0);
    expect(Math.abs(camera.position.y - base)).toBeLessThanOrEqual(EPS);
  });

  it("TC12 (F) reduced motion ends a running rise in one frame", () => {
    const rise = createTreeRiseState();
    startTreeRise(rise, S, true, false);
    stepTreeRise(rise, 16, false, CHRISTMAS_TREE_RISE);
    stepTreeRise(rise, 16, false, CHRISTMAS_TREE_RISE);
    expect(rise.offset).not.toBe(0);
    const group = new Group();
    renderRig({ reportBands: false, reducedMotion: true, rise, riseGroup: group });
    frame();
    expect(group.position.y).toBe(0);
    expect(rise.offset).toBe(0);
  });

  it("TC13 a store band change during a FLIGHT is reported again after the flight rests", () => {
    const { handleRef, onBandChange, rerender } = renderRig({ band: 12 });
    act(() => handleRef.current!.flyTo(getTreeBandPose(rig, M, 12, 9)));
    expect(onBandChange).toHaveBeenCalledTimes(1);
    expect(onBandChange).toHaveBeenLastCalledWith(9);
    rerender({ band: 9 });
    rerender({ band: 12 }); // an outside store change while the flight is still running
    act(() => spring.props!.onRest!({ value: { yawRad: rig.targetYawRad, depth: rig.targetDepth } }));
    expect(rig.phase).toBe("MANUAL");
    frame();
    expect(onBandChange).toHaveBeenCalledTimes(2);
    expect(onBandChange).toHaveBeenLastCalledWith(9);
  });

  it("TC14 (MFW-170) a fly-to to the pose the camera already has starts no flight: a spring with nothing to do never rests", () => {
    const { handleRef, onBandChange } = renderRig({ band: 12 });
    const pose = { yawRad: rig.yawRad + EPS, depth: rig.depth };
    act(() => handleRef.current!.flyTo(pose));
    expect(spring.api.start).not.toHaveBeenCalled();
    expect(rig).toMatchObject({ phase: "MANUAL", yawRad: pose.yawRad, depth: pose.depth });
    expect(onBandChange).not.toHaveBeenCalled();
    act(() => handleRef.current!.flyTo({ yawRad: pose.yawRad + 0.1, depth: pose.depth }));
    expect(spring.api.start).toHaveBeenCalledTimes(1);
    act(() => handleRef.current!.flyTo({ yawRad: rig.yawRad, depth: rig.depth })); // back again: the running flight turns round
    expect(spring.api.start).toHaveBeenCalledTimes(2);
  });
});
