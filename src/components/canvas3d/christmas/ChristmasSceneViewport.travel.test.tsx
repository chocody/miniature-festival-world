import type { ReactNode, Ref } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DirectionalLight, type OrthographicCamera } from "three";
import { bandFocusDepth, bandTopDepth, treeTopY } from "@/core/camera/treeRig";
import { getTreeTravel } from "@/core/camera/treeTravel";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { CHRISTMAS_CAMERA_OFFSET, CHRISTMAS_TREE_BAND_METRICS as M } from "./christmasCamera";
import { CHRISTMAS_SCENE_SECTION_LABEL } from "./christmasSceneNames";
import { ChristmasSceneViewport } from "./ChristmasSceneViewport";

/* MFW-174: what the navigator's rail does to the scene. Reduced motion: a flight is an instant cut; `frame` runs the canvas's own frame. */

type Frame = (state: { camera: OrthographicCamera; invalidate: () => void }, delta: number) => void;
const r3f = vi.hoisted(() => ({ camera: null as OrthographicCamera | null, frame: null as unknown }));
vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  const THREE = await import("three");
  const noop = () => {};
  function Canvas(props: { children?: React.ReactNode; onCreated?: (s: { camera: OrthographicCamera; invalidate: () => void }) => void }) {
    const [camera] = React.useState(() => new THREE.OrthographicCamera(-640, 640, 360, -360));
    const { onCreated } = props;
    React.useEffect(() => {
      r3f.camera = camera;
      onCreated?.({ camera, invalidate: noop });
    }, [camera, onCreated]);
    return React.createElement("div", { "data-testid": "r3f-canvas" }, props.children);
  }
  return {
    Canvas,
    flushSync: (fn: () => unknown) => fn(),
    useFrame: (fn: unknown) => {
      r3f.frame = fn;
    },
    useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: noop }),
  };
});
// The rig's frame writes to three objects; jsdom would hand it DOM elements (`show` does the light).
vi.mock("./ChristmasTreeScene", () => ({ ChristmasTreeScene: (p: { children?: ReactNode }) => p.children }));
const cancelStar = vi.hoisted(() => vi.fn());
vi.mock("./ChristmasGuidingStar", async () => {
  const { useImperativeHandle } = await import("react");
  return {
    ChristmasGuidingStar: ({ handleRef }: { handleRef: Ref<unknown> }) => {
      useImperativeHandle(handleRef, () => ({ leadTo: () => {}, cancel: cancelStar, isLeading: () => false }));
      return null;
    },
  };
});
vi.mock("@/components/models/christmas/ornamentDesignLoader", () => ({ loadOrnamentDesign: () => new Promise(() => {}) }));
const pagination = vi.hoisted(() => ({ setStreamRadius: vi.fn(), setCurrentStretch: vi.fn(), registerTravelDriver: vi.fn(() => () => {}) }));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => pagination }));
vi.mock("@react-spring/three", () => ({
  useSpring: () => [{ yawRad: { get: () => 0 }, depth: { get: () => 0 } }, { set: () => {}, start: () => {}, stop: () => {} }],
}));

const N = 40;
const section = () => screen.getByRole("region", { name: CHRISTMAS_SCENE_SECTION_LABEL });
const depth = () => treeTopY(M, useWorldStore.getState().zoneCount!) - (r3f.camera!.position.y - CHRISTMAS_CAMERA_OFFSET[1]);
const travel = () => getTreeTravel()!;
const frame = () => act(() => (r3f.frame as Frame)({ camera: r3f.camera!, invalidate: () => {} }, 1 / 60));
const asked = () => pagination.setCurrentStretch.mock.calls.map(([b]) => b as number);
const at = (b: number) => bandFocusDepth(M, N, b);

beforeEach(() => {
  useDeviceStore.setState(
    { ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH", reducedMotion: true },
    true,
  );
  useUIStore.setState({ ...useUIStore.getInitialState(), flowState: "SHARED_WORLD_EXPLORE" }, true);
  useWorldStore.setState({ ...INITIAL_WORLD_STATE, zoneCount: N, currentZoneId: N }, true);
  pagination.setCurrentStretch.mockReset();
  pagination.setCurrentStretch.mockImplementation((b: number) => useWorldStore.setState({ currentZoneId: b }));
});
afterEach(cleanup);

function show(band = N) {
  useWorldStore.setState({ currentZoneId: band });
  const view = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
  for (const light of document.querySelectorAll("directionallight")) {
    const { position, target } = new DirectionalLight();
    Object.defineProperties(light, { position: { value: position }, target: { value: target } });
  }
  frame();
  pagination.setCurrentStretch.mockClear();
  cancelStar.mockClear();
  return view;
}

describe("the rail and the Christmas scene (MFW-174)", () => {
  it("VT1 held: the camera is at each depth at once, the tree is drawn there, and nothing is asked for until it lets go", () => {
    show();
    for (const b of [33, 24, 9, 12]) {
      act(() => travel().hold(at(b) + 1, false));
      expect(depth()).toBeCloseTo(at(b) + 1, 9);
      expect(section()).toHaveAttribute("data-tree-passing-band", String(b));
      expect(travel().view).toMatchObject({ depth: at(b) + 1, band: b });
      frame();
      expect(section()).toHaveAttribute("data-tree-current-band", String(N));
    }
    expect(asked()).toEqual([]);
    act(() => travel().release());
    frame();
    expect(asked()).toEqual([12]);
    expect(depth()).toBeCloseTo(at(12) + 1, 9); // not pulled to the band's middle
    expect(section()).toHaveAttribute("data-tree-mounted-bands", "12,11,13,10,14");
    expect(section()).not.toHaveAttribute("data-tree-passing-band");
    act(() => travel().release()); // nothing held
    expect(asked()).toEqual([12]);
  });

  it("VT2 a drag past the ends stops at the ends; a depth that is no number changes nothing", () => {
    show();
    act(() => travel().hold(-50, false));
    expect(depth()).toBeCloseTo(at(1), 9);
    act(() => travel().hold(Number.NaN, false));
    expect(depth()).toBeCloseTo(at(1), 9);
    act(() => travel().hold(9999, false));
    expect(depth()).toBeCloseTo(at(N), 9);
    act(() => travel().release());
    expect(new Set(asked())).toEqual(new Set([N])); // where the visitor was: a no-op for the store
  });

  it("VT3 while it is held, the scene's own gestures and a growing tree leave the camera alone", () => {
    show();
    act(() => travel().hold(at(20), false));
    const { x, z } = r3f.camera!.position;
    const el = section();
    el.setPointerCapture = vi.fn();
    el.hasPointerCapture = vi.fn(() => false);
    fireEvent.pointerDown(el, { pointerId: 2, clientX: 300, clientY: 300 });
    fireEvent.pointerMove(el, { pointerId: 2, clientX: 400, clientY: 380 });
    fireEvent.pointerUp(el, { pointerId: 2, clientX: 400, clientY: 380 });
    const zoom = r3f.camera!.zoom;
    fireEvent.wheel(el, { deltaY: 100 });
    expect([r3f.camera!.position.x, r3f.camera!.position.z, r3f.camera!.zoom]).toEqual([x, z, zoom]);
    act(() => useWorldStore.setState({ zoneCount: N + 1 })); // the visitor was at the newest band
    frame();
    expect(depth()).toBeCloseTo(at(20), 9);
    expect(asked()).toEqual([]);
    act(() => travel().release());
    expect(asked()).toEqual([20]);
  });

  it("VT4 flyTo goes there and asks for that band only", () => {
    show();
    act(() => travel().flyTo(at(7) - 1));
    frame();
    expect(depth()).toBeCloseTo(at(7) - 1, 9);
    expect(asked()).toEqual([7]);
    act(() => travel().flyTo(-50));
    expect(depth()).toBeCloseTo(at(1), 9);
    expect(new Set(asked())).toEqual(new Set([7, 1]));
  });

  it("VT5 a step to the next band draws no passing tiers, a longer way does", () => {
    show(20);
    act(() => useWorldStore.setState({ currentZoneId: 21 })); // the camera goes with it
    frame();
    expect(section()).not.toHaveAttribute("data-tree-passing-band");
    useDeviceStore.setState({ reducedMotion: false }); // now a flight: the camera is still at 21 when the store is at its end
    act(() => useWorldStore.setState({ currentZoneId: 22 }));
    expect(section()).not.toHaveAttribute("data-tree-passing-band");
    act(() => useWorldStore.setState({ currentZoneId: 30 }));
    frame(); // the mocked spring is at depth 0: the star
    expect(section()).toHaveAttribute("data-tree-passing-band", "1");
    expect(section()).toHaveAttribute("data-tree-current-band", "30");
  });

  it("VT6 the visible part is above the step panel, and follows the zoom", () => {
    const panel = document.body.appendChild(document.createElement("div"));
    panel.dataset.overlaySlot = "panel";
    const box = { x: 0, y: 0, toJSON: () => null };
    panel.getBoundingClientRect = () => ({ ...box, left: 0, top: 520, right: 1280, bottom: 720, width: 1280, height: 200 });
    const real = HTMLElement.prototype.getBoundingClientRect;
    const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return this.tagName === "SECTION" ? { ...box, left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720 } : real.call(this);
    });
    show();
    const { depth: d, top, bottom } = travel().view;
    const perPx = 1 / (r3f.camera!.zoom * Math.cos((20 * Math.PI) / 180));
    expect(d - top).toBeCloseTo(360 * perPx, 9);
    expect(bottom - d).toBeCloseTo(160 * perPx, 9);
    fireEvent.wheel(section(), { deltaY: -100 });
    frame();
    expect(travel().view.bottom - travel().view.depth).toBeLessThan(bottom - d);
    spy.mockRestore();
    panel.remove();
  });

  it("VT7 only the shared world offers the tree; leaving it in the middle of a drag lets go", () => {
    const view = show();
    expect(getTreeTravel()).not.toBeNull();
    act(() => travel().hold(at(15), false));
    act(() => {
      useUIStore.getState().dispatch({ type: "START_CREATE" });
      view.rerender(<ChristmasSceneViewport mode="CUSTOMIZE" />);
    });
    expect(getTreeTravel()).toBeNull();
    expect(asked()).toEqual([15]);
    frame();
    expect(section()).not.toHaveAttribute("data-tree-passing-band");
    view.unmount();
  });

  it("VT9 a drag, a key and a tap on the rail each send the guiding star away; letting go does not", () => {
    show();
    act(() => travel().hold(at(30), false));
    expect(cancelStar).toHaveBeenCalledTimes(1);
    act(() => travel().release());
    expect(cancelStar).toHaveBeenCalledTimes(1);
    act(() => travel().hold(at(29), true));
    act(() => travel().flyTo(at(8)));
    expect(cancelStar).toHaveBeenCalledTimes(3);
  });

  it("VT8 held inside the streamed middle band nothing is redrawn; one band on, the tree is drawn around the camera", () => {
    show(20);
    act(() => travel().hold(at(20), false));
    expect(section()).not.toHaveAttribute("data-tree-passing-band");
    act(() => travel().hold(bandTopDepth(M, 21) + 1, false));
    expect(section()).toHaveAttribute("data-tree-passing-band", "21"); // the rail may stop here
  });
});
