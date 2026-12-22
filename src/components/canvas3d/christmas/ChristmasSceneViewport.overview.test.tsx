import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Vector3, type OrthographicCamera } from "three";
import { SCENE_CAMERA_FAR } from "@/config/camera.config";
import { CHRISTMAS_OVERVIEW, CHRISTMAS_OVERVIEW_CAMERA_FAR } from "@/config/events/christmas.overview.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { PINCH_ZOOM_MIN } from "@/config/interaction.config";
import { bandFocusDepth, treeTopY } from "@/core/camera/treeRig";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { CHRISTMAS_CAMERA_OFFSET, CHRISTMAS_TREE_BAND_METRICS as M } from "./christmasCamera";
import { CHRISTMAS_SCENE_SECTION_LABEL } from "./christmasSceneNames";
import { ChristmasSceneViewport } from "./ChristmasSceneViewport";

/* MFW-173: the overview's wiring. Reduced motion: every flight is an instant cut, so the camera is where it goes without frames. */

const r3f = vi.hoisted(() => ({ camera: null as OrthographicCamera | null, sceneClicks: 0 }));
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
    // R3F listens natively on its own element, below the React root.
    const ref = React.useRef<HTMLDivElement>(null);
    React.useEffect(() => {
      const el = ref.current!;
      const onClick = () => (r3f.sceneClicks += 1);
      el.addEventListener("click", onClick);
      return () => el.removeEventListener("click", onClick);
    }, []);
    return React.createElement("div", { "data-testid": "r3f-canvas", ref }, props.children);
  }
  return {
    Canvas,
    useFrame: noop,
    useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: noop }),
  };
});
vi.mock("@/components/models/christmas/ornamentDesignLoader", () => ({ loadOrnamentDesign: () => new Promise(() => {}) }));

const pagination = vi.hoisted(() => ({ setStreamRadius: vi.fn(), setCurrentStretch: vi.fn(), registerTravelDriver: vi.fn(() => () => {}) }));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => pagination }));
vi.mock("@react-spring/three", () => ({
  useSpring: () => [{ yawRad: { get: () => 0 }, depth: { get: () => 0 } }, { set: () => {}, start: () => {}, stop: () => {} }],
}));

const BOX = { left: 0, top: 0, right: 1280, bottom: 720, width: 1280, height: 720, x: 0, y: 0, toJSON: () => null };
const N = 5;
const section = () => screen.getByRole("region", { name: CHRISTMAS_SCENE_SECTION_LABEL });
const camera = () => r3f.camera!;
const focusDepth = () => treeTopY(M, useWorldStore.getState().zoneCount!) - (camera().position.y - CHRISTMAS_CAMERA_OFFSET[1]);
const open = () => act(() => useUIStore.getState().setTreeOverview(true));
const state = () => section().dataset.treeOverview;

function show() {
  const view = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
  const el = section();
  el.getBoundingClientRect = () => BOX;
  el.setPointerCapture = vi.fn();
  el.hasPointerCapture = vi.fn(() => false);
  el.releasePointerCapture = vi.fn();
  return view;
}
function tapAt(x: number, y: number) {
  const canvas = screen.getByTestId("r3f-canvas");
  canvas.setPointerCapture = vi.fn();
  fireEvent.pointerDown(canvas, { pointerId: 1, clientX: x, clientY: y });
  fireEvent.pointerUp(canvas, { pointerId: 1, clientX: x, clientY: y });
  fireEvent.click(canvas, { clientX: x, clientY: y });
}
/** Client point of a place on the tree's axis. */
function clientOf(y: number) {
  camera().updateMatrixWorld();
  const v = new Vector3(0, y, 0).project(camera());
  return { x: ((v.x + 1) / 2) * BOX.width, y: ((1 - v.y) / 2) * BOX.height };
}
function pinch(from: number, to: number) {
  const el = section();
  const at = (gap: number, id: number) => ({ pointerId: id, clientX: 600 + (id === 1 ? -gap / 2 : gap / 2), clientY: 360 });
  fireEvent.pointerDown(el, at(from, 1));
  fireEvent.pointerDown(el, at(from, 2));
  for (let i = 1; i <= 10; i++) {
    const gap = from + ((to - from) * i) / 10;
    fireEvent.pointerMove(el, at(gap, 1));
    fireEvent.pointerMove(el, at(gap, 2));
  }
  fireEvent.pointerUp(el, at(to, 1));
  fireEvent.pointerUp(el, at(to, 2));
}

beforeEach(() => {
  useDeviceStore.setState(
    { ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH", reducedMotion: true },
    true,
  );
  useUIStore.setState({ ...useUIStore.getInitialState(), flowState: "SHARED_WORLD_EXPLORE" }, true);
  useWorldStore.setState({ ...INITIAL_WORLD_STATE, zoneCount: N, currentZoneId: N }, true);
  pagination.setCurrentStretch.mockReset();
  pagination.setCurrentStretch.mockImplementation((b: number) => useWorldStore.setState({ currentZoneId: b }));
  r3f.sceneClicks = 0;
});
afterEach(() => cleanup());

describe("the Christmas tree overview (MFW-173)", () => {
  it("VO1 opens at once under reduced motion, draws the other bands plain, asks for nothing, and goes back to the same place", () => {
    show();
    const before = { zoom: camera().zoom, depth: focusDepth() };
    open();
    expect(state()).toBe("open");
    expect(camera().zoom).toBeLessThan(before.zoom * CHRISTMAS_OVERVIEW.maxZoomShare + 1e-9);
    expect(camera().far).toBe(CHRISTMAS_OVERVIEW_CAMERA_FAR);
    expect(section()).toHaveAttribute("data-tree-mounted-bands", "5,4,3");
    expect(section().dataset.treePlainBands!.split(",").sort()).toEqual(["1", "2"]);
    act(() => useUIStore.getState().setTreeOverview(false));
    expect(state()).toBe("closed");
    expect(camera().zoom).toBe(before.zoom);
    expect(camera().far).toBe(SCENE_CAMERA_FAR);
    expect(camera().view?.enabled ?? false).toBe(false);
    expect(focusDepth()).toBeCloseTo(before.depth, 9);
    expect(section()).not.toHaveAttribute("data-tree-plain-bands");
    for (const [b] of pagination.setCurrentStretch.mock.calls) expect(b).toBe(N); // the band the visitor is at: a no-op
  });

  it("VO2 a tap on the tree dives to that height at the normal zoom, loads that band only, and nothing else hears it", () => {
    show();
    const normal = camera().zoom;
    open();
    const target = bandFocusDepth(M, N, 2);
    const at = clientOf(treeTopY(M, N) - target);
    tapAt(at.x, at.y);
    expect(state()).toBe("closed");
    expect(useUIStore.getState().treeOverview).toBe(false);
    expect(camera().zoom).toBe(normal);
    expect(Math.abs(focusDepth() - target)).toBeLessThan(1.5);
    expect(new Set(pagination.setCurrentStretch.mock.calls.map(([b]) => b))).toEqual(new Set([2]));
    expect(r3f.sceneClicks).toBe(0);
    tapAt(at.x, at.y); // an ordinary tap again
    expect(r3f.sceneClicks).toBe(1);
  });

  it("VO3 a tap beside the tree does nothing", () => {
    show();
    open();
    tapAt(40, 300);
    expect(state()).toBe("open");
    expect(r3f.sceneClicks).toBe(0);
  });

  it("VO4 a drag turns the tree and keeps the overview", () => {
    show();
    open();
    const el = section();
    const x = camera().position.x;
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 300, clientY: 300 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 360, clientY: 300 });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 360, clientY: 300 });
    expect(camera().position.x).toBeLessThan(x);
    expect(state()).toBe("open");
  });

  it("VO5 an ordinary pinch stops at the closest-out zoom; one that goes on opens the overview; spreading returns", () => {
    show();
    const normal = camera().zoom;
    pinch(400, 320);
    expect(state()).toBe("closed");
    expect(camera().zoom).toBeCloseTo(normal * 0.8, 6);
    pinch(400, 360);
    expect(state()).toBe("closed");
    expect(camera().zoom).toBeCloseTo(normal * PINCH_ZOOM_MIN, 6);
    pinch(400, 240);
    expect(state()).toBe("open");
    pinch(200, 220);
    expect(state()).toBe("open");
    pinch(200, 300);
    expect(state()).toBe("closed");
    expect(camera().zoom).toBeCloseTo(normal * PINCH_ZOOM_MIN, 6);
  });

  it("VO6 the wheel opens it only when a turn starts at the closest-out zoom, and closes it", () => {
    show();
    const el = section();
    const now = vi.spyOn(Event.prototype, "timeStamp", "get");
    const wheel = (t: number, deltaY: number) => {
      now.mockReturnValue(t);
      fireEvent.wheel(el, { deltaY });
    };
    for (let i = 0; i < 20; i++) wheel(1000 + i * 20, 100); // one long scroll
    expect(state()).toBe("closed");
    wheel(3000, 100);
    expect(state()).toBe("closed");
    wheel(3050, 100);
    expect(state()).toBe("open");
    wheel(3100, -100); // still the same turn
    wheel(3150, -100);
    expect(state()).toBe("open");
    wheel(5000, -100);
    wheel(5050, -100);
    expect(state()).toBe("closed");
    now.mockRestore();
  });

  it("VO7 leaving the shared world ends it; it opens nowhere else", () => {
    const view = show();
    const normal = camera().zoom;
    open();
    act(() => {
      useUIStore.getState().dispatch({ type: "START_CREATE" });
      view.rerender(<ChristmasSceneViewport mode="CUSTOMIZE" />);
    });
    expect(useUIStore.getState().treeOverview).toBe(false);
    expect(state()).toBe("closed");
    expect(camera().zoom).toBe(normal);
    expect(focusDepth()).toBeCloseTo(bandFocusDepth(M, N, N), 9);
    open();
    expect(useUIStore.getState().treeOverview).toBe(false);
  });

  it("VO8 growth re-frames the taller tree, keeps the overview, and the newest-band visitor returns to the newest band", () => {
    show();
    open();
    const zoom = camera().zoom;
    act(() => useWorldStore.setState({ zoneCount: N + 1 }));
    expect(state()).toBe("open");
    expect(camera().zoom).toBeLessThan(zoom);
    expect(useWorldStore.getState().currentZoneId).toBe(N + 1);
    act(() => useUIStore.getState().setTreeOverview(false));
    expect(focusDepth()).toBeCloseTo(bandFocusDepth(M, N + 1, N + 1), 9);
  });

  it("VO9 a band chosen from outside (Find My) ends it there", () => {
    show();
    const normal = camera().zoom;
    open();
    act(() => useWorldStore.setState({ currentZoneId: 2 }));
    expect(state()).toBe("closed");
    expect(camera().zoom).toBe(normal);
    expect(focusDepth()).toBeCloseTo(bandFocusDepth(M, N, 2), 9);
  });

  it("VO10 with motion the view opens over frames, not at once", () => {
    useDeviceStore.setState({ reducedMotion: false });
    show();
    const zoom = camera().zoom;
    open();
    expect(state()).toBe("opening");
    expect(camera().zoom).toBe(zoom);
  });

  it("VO12 a tier step-down in the overview gives the new canvas the same view", () => {
    const panel = document.body.appendChild(document.createElement("div"));
    panel.dataset.overlaySlot = "panel";
    panel.getBoundingClientRect = () => ({ ...BOX, left: 900, bottom: 140, width: 380, height: 140 });
    show();
    open();
    const { zoom, position } = camera();
    const old = { camera: camera(), zoom, position: position.clone(), shift: { ...camera().view! } };
    expect(old.shift).toMatchObject({ enabled: true, offsetX: 190 / 1280 }); // the tree is in the middle beside the panel
    act(() => useDeviceStore.setState({ qualityTier: "LOW" }));
    expect(camera()).not.toBe(old.camera);
    expect(state()).toBe("open");
    expect(camera().zoom).toBe(old.zoom);
    expect(camera().position.distanceTo(old.position)).toBeLessThan(1e-9);
    expect(camera().view).toEqual(old.shift);
    panel.remove();
  });

  it("VO11 a tree of many bands draws a window around the middle", () => {
    useWorldStore.setState({ zoneCount: CHRISTMAS_TREE.maxBands, currentZoneId: 3 });
    show();
    open();
    expect(section()).toHaveAttribute("data-tree-mounted-bands", "3,2,4,1,5");
    expect(section().dataset.treePlainBands!.split(",").length).toBeLessThanOrEqual(15);
    expect(useWorldStore.getState().currentZoneId).toBe(3);
  });
});
