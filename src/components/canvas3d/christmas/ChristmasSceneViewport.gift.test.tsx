import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { bandFocusDepth } from "@/core/camera/treeRig";
import { slotsOfBand } from "@/core/world/growingTree";
import type { PublicCreation } from "@/services/api/creationTypes";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { CHRISTMAS_TREE_BAND_METRICS } from "./christmasCamera";
import { ChristmasSceneViewport } from "./ChristmasSceneViewport";
import type { ChristmasGiftProps, GiftFlight } from "./useGiftFlight";

/*
 * MFW-175: the flight to a gift's ornament through the real viewport. The r3f / spring / pagination mocks are those of
 * ChristmasSceneViewport.findMy.test.tsx, with frames a test can run.
 */

type Frame = (state: { camera: OrthographicCamera | null; size: { width: number; height: number }; invalidate: () => void }, delta: number) => void;
const r3f = vi.hoisted(() => ({ camera: null as OrthographicCamera | null, frames: new Map<object, Frame>() }));
vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  const THREE = await import("three");
  const noop = () => {};
  function Canvas(props: {
    children?: React.ReactNode;
    camera: { zoom: number };
    orthographic?: boolean;
    shadows?: boolean;
    gl?: { antialias?: boolean };
    dpr: readonly [number, number];
    "aria-label"?: string;
    onCreated?: (state: { camera: OrthographicCamera; invalidate: () => void }) => void;
  }) {
    const [camera] = React.useState(() => new THREE.OrthographicCamera());
    const { onCreated } = props;
    React.useEffect(() => {
      r3f.camera = camera;
      onCreated?.({ camera, invalidate: noop });
    }, [camera, onCreated]);
    return React.createElement(
      "div",
      {
        "data-testid": "r3f-canvas",
        "aria-label": props["aria-label"],
        "data-orthographic": String(props.orthographic),
        "data-shadows": String(props.shadows),
        "data-antialias": String(props.gl?.antialias),
        "data-dpr": props.dpr.join(","),
      },
      props.children,
    );
  }
  return {
    Canvas,
    flushSync: (fn: () => unknown) => fn(), // MFW-174: a long flight draws the bands it passes
    useFrame: (frame: Frame) => {
      const key = React.useRef({}).current;
      React.useEffect(() => {
        r3f.frames.set(key, frame);
        return () => void r3f.frames.delete(key);
      }, [key, frame]);
    },
    useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: noop }),
  };
});

vi.mock("../SceneLightRig", () => ({ SceneLightRig: () => null })); // no light for the frames to move
const loader = vi.hoisted(() => ({ load: vi.fn(() => new Promise<never>(() => {})) }));
vi.mock("@/components/models/christmas/ornamentDesignLoader", () => ({ loadOrnamentDesign: loader.load }));

const pagination = vi.hoisted(() => ({
  setStreamRadius: vi.fn(),
  setCurrentStretch: vi.fn(),
  unregisterTravel: vi.fn(),
  registerTravelDriver: vi.fn(),
}));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => pagination }));

// TreeCameraRig's spring: flights only record api.start (no frames run here); reduced motion cuts through api.set.
const spring = vi.hoisted(() => ({
  springs: { yawRad: { get: () => 0 }, depth: { get: () => 0 } },
  api: { set: () => {}, start: () => {}, stop: () => {} },
}));
vi.mock("@react-spring/three", () => ({ useSpring: () => [spring.springs, spring.api] }));

const M = CHRISTMAS_TREE_BAND_METRICS;
const ornament = (id: string, zoneId: number, angleDeg: number): PublicCreation => ({
  id,
  eventId: "christmas",
  zoneId,
  appearance: { design: "ball_01" },
  coord: { ...slotsOfBand(CHRISTMAS_TREE, zoneId)[0], angleDeg },
  publicWishText: "ขอให้มีความสุข",
  createdAt: "2026-12-20T00:00:00.000Z",
  expiresAt: "2027-01-20T00:00:00.000Z",
  displayName: null,
});
const ITEMS = [ornament("theirs", 5, 90), ornament("mine", 5, 180)];
const FLIGHT: GiftFlight = { id: "theirs", zoneId: 5, seq: 1 };
const onArrive = vi.fn();
const onCancel = vi.fn();
const giftOf = (flight: GiftFlight | null): ChristmasGiftProps => ({ flight, onArrive, onCancel });

const section = () => document.querySelector<HTMLElement>("[data-christmas-scene]")!;
const star = () => section().dataset.guidingStar;
const runFrame = () =>
  act(() => {
    // The mock renders <group> as an element: the rise group needs a position.
    for (const group of document.querySelectorAll("group")) Object.assign(group, { position: { y: 0 } });
    for (const frame of [...r3f.frames.values()]) frame({ camera: r3f.camera, size: { width: 390, height: 844 }, invalidate: () => {} }, 1);
  });
const capture = { setPointerCapture: vi.fn(), hasPointerCapture: () => false, releasePointerCapture: vi.fn() };

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useUIStore.setState(useUIStore.getInitialState(), true);
  useWorldStore.setState(
    { ...INITIAL_WORLD_STATE, eventId: "christmas", zoneCount: 5, currentZoneId: 5, zoneItems: ITEMS, streamedZoneItems: { 5: ITEMS } },
    true,
  );
  for (const mock of [pagination.setCurrentStretch, onArrive, onCancel]) mock.mockClear();
  pagination.registerTravelDriver.mockReset();
  pagination.registerTravelDriver.mockImplementation(() => pagination.unregisterTravel);
  spring.api.set = vi.fn();
  spring.api.start = vi.fn();
  spring.api.stop = vi.fn();
  r3f.camera = null;
  r3f.frames.clear();
  Object.assign(HTMLElement.prototype, capture); // jsdom has no pointer capture
});
afterEach(() => {
  cleanup();
  for (const key of Object.keys(capture)) Reflect.deleteProperty(HTMLElement.prototype, key);
});

function open() {
  const view = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" gift={giftOf(null)} />);
  vi.mocked(spring.api.start).mockClear();
  const show = (flight: GiftFlight | null) => view.rerender(<ChristmasSceneViewport mode="WORLD_EXPLORE" gift={giftOf(flight)} />);
  return { ...view, show };
}

describe("ChristmasSceneViewport gift flight (MFW-175)", () => {
  it("GV1 flies as Find My does, with the star and without the mark", () => {
    const { show } = open();
    const world = vi.spyOn(useWorldStore, "setState");
    show(FLIGHT);
    expect(star()).toBe("lead");
    expect(spring.api.start).toHaveBeenCalledTimes(1);
    expect(spring.api.start).toHaveBeenCalledWith(expect.objectContaining({ to: { yawRad: Math.PI / 2, depth: bandFocusDepth(M, 5, 5) } }));
    expect(world).not.toHaveBeenCalled();
    expect(useWorldStore.getState().focusedCreationId).toBeNull();
    expect(onArrive).not.toHaveBeenCalled();
    world.mockRestore();
  });

  it("GV2 reduced motion: a cut, and it arrives in the next frame, once", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { show } = open();
    show(FLIGHT);
    expect(spring.api.start).not.toHaveBeenCalled();
    expect(Math.atan2(r3f.camera!.position.x, r3f.camera!.position.z)).toBeCloseTo(Math.PI / 2, 9);
    runFrame();
    runFrame();
    expect(onArrive).toHaveBeenCalledTimes(1);
    expect(onArrive).toHaveBeenCalledWith(1);
    show(null);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("GV3 a drag, a twist, the rotate button, the navigator, the overview or Find My ends it", () => {
    const pointer = (type: "Down" | "Move" | "Up", pointerId: number, x: number, y: number) =>
      fireEvent[`pointer${type}`](section(), { pointerId, clientX: x, clientY: y });
    const moves: Record<string, () => void> = {
      drag() {
        pointer("Down", 1, 100, 100);
        pointer("Move", 1, 140, 100);
        pointer("Up", 1, 140, 100);
      },
      twist() {
        pointer("Down", 1, 100, 100);
        pointer("Down", 2, 200, 100);
        pointer("Move", 2, 180, 160);
        pointer("Move", 2, 150, 190);
        pointer("Up", 2, 150, 190);
        pointer("Up", 1, 100, 100);
      },
      rotate: () => act(() => useUIStore.getState().requestViewRotate()),
      navigator: () => act(() => pagination.registerTravelDriver.mock.lastCall![0](1)),
      overview: () => act(() => useUIStore.getState().setTreeOverview(true)),
      "find my": () => act(() => useWorldStore.setState((s) => ({ focusedCreationId: "mine", focusRequestId: s.focusRequestId + 1 }))),
    };
    const { show } = open();
    let seq = 1;
    for (const [name, move] of Object.entries(moves)) {
      act(() => useUIStore.getState().setTreeOverview(false));
      show({ ...FLIGHT, seq: ++seq });
      onCancel.mockClear();
      expect(star(), name).toBe("lead");
      move();
      expect(onCancel, name).toHaveBeenCalled();
      const flights = vi.mocked(spring.api.start).mock.calls.length;
      show(null);
      // Find My's own star flies on, and nothing stops the flight that took over.
      expect(star(), name).toBe(name === "find my" ? "lead" : "idle");
      expect(vi.mocked(spring.api.start).mock.calls.length, name).toBe(flights);
      vi.mocked(spring.api.stop).mockClear();
      runFrame();
      if (name !== "drag" && name !== "twist") expect(spring.api.stop, name).not.toHaveBeenCalled();
    }
    expect(onArrive).not.toHaveBeenCalled();
  });

  it("GV4 taken back by the button: the star goes and the camera stops where it is", () => {
    const { show } = open();
    show(FLIGHT);
    show(null);
    expect(star()).toBe("idle");
    vi.mocked(spring.api.stop).mockClear();
    runFrame();
    expect(spring.api.stop).toHaveBeenCalledTimes(1);
    expect(onArrive).not.toHaveBeenCalled();
  });

  it("GV5 starting an ornament ends it without stopping that step's own camera flight", () => {
    const view = open();
    view.show(FLIGHT);
    view.rerender(<ChristmasSceneViewport mode="CUSTOMIZE" />);
    expect(star()).toBe("idle");
    vi.mocked(spring.api.stop).mockClear();
    runFrame();
    expect(spring.api.stop).not.toHaveBeenCalled();
    expect(onArrive).not.toHaveBeenCalled();
  });

  it("GV6 an ornament that is not there, or a new canvas on the way, ends it quietly", () => {
    const { show } = open();
    show({ ...FLIGHT, id: "gone" });
    expect(star()).not.toBe("lead");
    expect(spring.api.start).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    show(FLIGHT);
    onCancel.mockClear();
    act(() => useDeviceStore.setState({ qualityTier: "LOW" })); // no antialiasing: another canvas
    expect(onCancel).toHaveBeenCalled();
    expect(onArrive).not.toHaveBeenCalled();
  });

  it("GV7 from the overview it dives in", () => {
    const { show } = open();
    act(() => useUIStore.getState().setTreeOverview(true));
    onCancel.mockClear();
    show(FLIGHT);
    expect(useUIStore.getState().treeOverview).toBe(false);
    expect(star()).toBe("lead");
    expect(onCancel).not.toHaveBeenCalled();
  });
});
