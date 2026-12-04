import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import { SCENE_CAMERA_ZOOM } from "@/config/camera.config";
import { CHRISTMAS_LIGHT_PRESETS } from "@/config/events/christmas.look.config";
import { CHRISTMAS_STAR_HEIGHT, CHRISTMAS_TREE_RIG } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { PINCH_ZOOM_MAX, PINCH_ZOOM_MIN } from "@/config/interaction.config";
import { LIGHT_PRESET_IDS } from "@/config/look.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { ORNAMENT_DEFAULT_DESIGN } from "@/config/ornamentDesigns.config";
import type { CustomizeViewControl } from "@/core/interaction";
import { bandHeight } from "@/core/world/growingTree";
import { growingTreeLayout } from "@/core/world/growingTreeLayout";
import type { TravelDirection } from "@/services/api/zonePagination";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useUIStore } from "@/store/useUIStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { CHRISTMAS_CAMERA_OFFSET } from "./christmasCamera";
import { christmasHeroPosition } from "./christmasHero";
import { CHRISTMAS_SCENE_CANVAS_LABEL, CHRISTMAS_SCENE_SECTION_LABEL } from "./christmasSceneNames";
import type { ChristmasTreeAssets } from "./christmasTreeMeshes";
import { ChristmasSceneViewport } from "./ChristmasSceneViewport";

const r3f = vi.hoisted(() => ({ camera: null as OrthographicCamera | null }));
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
    useFrame: noop,
    useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: noop }),
  };
});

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

const created = vi.hoisted(() => ({ assets: [] as ChristmasTreeAssets[] }));
vi.mock("./christmasTreeMeshes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./christmasTreeMeshes")>();
  return {
    ...actual,
    createChristmasTreeAssets: (...args: Parameters<typeof actual.createChristmasTreeAssets>) => {
      const a = actual.createChristmasTreeAssets(...args);
      created.assets.push(a);
      return a;
    },
  };
});

const section = () => screen.getByRole("region", { name: CHRISTMAS_SCENE_SECTION_LABEL });
const focusYOf = (n: number, band: number = n) =>
  growingTreeLayout(CHRISTMAS_TREE, { bandCount: n, band }, ZONE_STREAM_LOAD_RADIUS, CHRISTMAS_STAR_HEIGHT).focusY;
const ELEVATION_RAD = (CHRISTMAS_TREE_RIG.elevationDeg * Math.PI) / 180;
const EPS = 1e-9;
const camera = () => r3f.camera!;
const pos = () => camera().position.clone();
function stubCapture(el: HTMLElement) {
  el.setPointerCapture = vi.fn();
  el.hasPointerCapture = vi.fn(() => false);
  el.releasePointerCapture = vi.fn();
}
function drag(el: HTMLElement, dx: number, dy: number) {
  fireEvent.pointerDown(el, { pointerId: 1, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(el, { pointerId: 1, clientX: 100 + dx, clientY: 100 + dy });
  fireEvent.pointerUp(el, { pointerId: 1, clientX: 100 + dx, clientY: 100 + dy });
}
function expectCameraAtHero(focusY: number) {
  const p = camera().position;
  expect(Math.abs(p.x - CHRISTMAS_CAMERA_OFFSET[0])).toBeLessThanOrEqual(EPS);
  expect(Math.abs(p.y - (focusY + CHRISTMAS_CAMERA_OFFSET[1]))).toBeLessThanOrEqual(EPS);
  expect(Math.abs(p.z - CHRISTMAS_CAMERA_OFFSET[2])).toBeLessThanOrEqual(EPS);
}

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState({ ...INITIAL_WORLD_STATE }, true);
  pagination.setStreamRadius.mockClear();
  pagination.setCurrentStretch.mockClear();
  pagination.unregisterTravel.mockClear();
  pagination.registerTravelDriver.mockReset();
  pagination.registerTravelDriver.mockImplementation(() => pagination.unregisterTravel);
  spring.api.set = vi.fn();
  spring.api.start = vi.fn();
  spring.api.stop = vi.fn();
  loader.load.mockClear();
  created.assets.length = 0;
  r3f.camera = null;
});
afterEach(() => cleanup());

describe("ChristmasSceneViewport (MFW-100)", () => {
  it("CV1 an empty world store shows the one-band tree", () => {
    render(<ChristmasSceneViewport mode="CUSTOMIZE" />);
    const el = section();
    expect(el).toHaveAttribute("data-christmas-scene");
    expect(el).toHaveAttribute("data-tree-band-count", "1");
    expect(el).toHaveAttribute("data-tree-current-band", "1");
    expect(el).toHaveAttribute("data-tree-mounted-bands", "1");
    expect(el).toHaveAttribute("data-interaction-mode", "CUSTOMIZE");
  });

  it("CV2 12 bands at the newest band mount 12, 11, 10", () => {
    useWorldStore.setState({ zoneCount: 12, currentZoneId: 12 });
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    expect(section()).toHaveAttribute("data-tree-mounted-bands", "12,11,10");
    expect(section()).toHaveAttribute("data-tree-band-count", "12");
    expect(section()).toHaveAttribute("data-tree-current-band", "12");
  });

  it("CV3 3 bands mount 3, 2, 1", () => {
    useWorldStore.setState({ zoneCount: 3, currentZoneId: 3 });
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    expect(section()).toHaveAttribute("data-tree-mounted-bands", "3,2,1");
  });

  it("CV4 the stream radius is set on mount and reset on unmount", () => {
    const { unmount } = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    expect(pagination.setStreamRadius).toHaveBeenLastCalledWith(ZONE_STREAM_LOAD_RADIUS);
    unmount();
    expect(pagination.setStreamRadius).toHaveBeenLastCalledWith(0);
  });

  it("CV5 shared render settings per tier, the canvas label and the shared light rig", () => {
    useDeviceStore.setState({ qualityTier: "LOW" });
    const { container, unmount } = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    let canvas = screen.getByTestId("r3f-canvas");
    expect(canvas).toHaveAttribute("data-shadows", "false");
    expect(canvas).toHaveAttribute("data-antialias", "false");
    expect(canvas).toHaveAttribute("aria-label", CHRISTMAS_SCENE_CANVAS_LABEL);
    expect(canvas).toHaveAttribute("data-orthographic", "true");
    expect(container.querySelector("hemisphereLight")).not.toBeNull();
    expect(section()).toHaveAttribute("data-quality-tier", "LOW");
    unmount();
    useDeviceStore.setState({ qualityTier: "HIGH" });
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    canvas = screen.getByTestId("r3f-canvas");
    expect(canvas).toHaveAttribute("data-shadows", "true");
    expect(canvas).toHaveAttribute("data-antialias", "true");
  });

  it("CV6 the camera frames the current band and follows growth from 1 to 12 bands", () => {
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    const expectAt = (focusY: number) => {
      const p = r3f.camera!.position;
      expect(Math.abs(p.x - 0)).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(p.y - (focusY + CHRISTMAS_CAMERA_OFFSET[1]))).toBeLessThanOrEqual(1e-9);
      expect(Math.abs(p.z - CHRISTMAS_CAMERA_OFFSET[2])).toBeLessThanOrEqual(1e-9);
    };
    expectAt(focusYOf(1));
    act(() => useWorldStore.setState({ zoneCount: 12, currentZoneId: 12 }));
    expectAt(focusYOf(12));
    expect(focusYOf(12)).not.toBe(focusYOf(1));
  });

  it("CV7 a WORLD_EXPLORE tap reaches the shared input separator", () => {
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    const el = section();
    el.setPointerCapture = vi.fn();
    el.hasPointerCapture = vi.fn(() => false);
    el.releasePointerCapture = vi.fn();
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 100, clientY: 100 });
    expect(el.dataset.sceneInput).toBe("TAP_INTERACT");
  });

  it("CV7b a WORLD_EXPLORE pointerdown on the canvas captures on the canvas, never the section (MFW-155)", () => {
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    const el = section();
    stubCapture(el);
    const canvas = screen.getByTestId("r3f-canvas");
    stubCapture(canvas);
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 100, clientY: 100 });
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(1);
    expect(el.setPointerCapture).not.toHaveBeenCalled();
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 100, clientY: 100 });
    expect(el.setPointerCapture).not.toHaveBeenCalled();
    expect(el.dataset.sceneInput).toBe("TAP_INTERACT");
  });

  it("CV8 data-reduced-motion follows the store", () => {
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    expect(section()).toHaveAttribute("data-reduced-motion", "false");
    act(() => useDeviceStore.setState({ reducedMotion: true }));
    expect(section()).toHaveAttribute("data-reduced-motion", "true");
  });

  it("CV9 unmount disposes the tree assets once", () => {
    const { unmount } = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    expect(created.assets).toHaveLength(1);
    const a = created.assets[0];
    let disposed = 0;
    a.skirt.addEventListener("dispose", () => (disposed += 1));
    let geometries = 0;
    for (const g of a.geometries) g.addEventListener("dispose", () => (geometries += 1));
    act(() => useWorldStore.setState({ zoneCount: 12, currentZoneId: 12 }));
    expect(created.assets).toHaveLength(1);
    unmount();
    expect([disposed, geometries]).toEqual([1, a.geometries.length]);
    expect(a.geometries).toHaveLength(6); // MFW-102: + the plaza ring path
  });

  it("CV10 nothing renders unprofiled or without WebGL", () => {
    useDeviceStore.setState({ profiled: false });
    const a = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    expect(a.container.innerHTML).toBe("");
    a.unmount();
    useDeviceStore.setState({ profiled: true, webglAvailable: false });
    const b = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    expect(b.container.innerHTML).toBe("");
    expect(pagination.setStreamRadius).not.toHaveBeenCalled();
  });

  it("CV21 (MFW-102) the Christmas DAY / NIGHT presets light the scene and colour the section", () => {
    const hexToRgb = (hex: string) =>
      `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;
    try {
      for (const id of LIGHT_PRESET_IDS) {
        cleanup();
        useDeviceStore.setState({ lightPresetChoice: id });
        const { container } = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
        const p = CHRISTMAS_LIGHT_PRESETS[id];
        expect(section()).toHaveAttribute("data-light-preset", id);
        expect(container.querySelector("hemisphereLight")).toHaveAttribute("color", p.hemisphere.skyColor);
        expect(container.querySelector("color")).toHaveAttribute("args", p.background);
        expect(section().style.backgroundColor).toBe(hexToRgb(p.background));
      }
    } finally {
      useDeviceStore.setState({ lightPresetChoice: "AUTO" });
    }
  });
});

describe("ChristmasSceneViewport tree camera (MFW-103)", () => {
  beforeEach(() => useWorldStore.setState({ zoneCount: 12, currentZoneId: 12 }));

  it("CV11 a horizontal drag orbits the trunk: height and radius kept, the camera swings to −x, band 12, not locked", () => {
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    const el = section();
    stubCapture(el);
    const before = pos();
    drag(el, 60, 0);
    const after = pos();
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(EPS);
    expect(Math.abs(Math.hypot(after.x, after.z) - Math.hypot(before.x, before.z))).toBeLessThanOrEqual(EPS);
    expect(after.x).toBeLessThan(0);
    expect(el).toHaveAttribute("data-tree-current-band", "12");
    expect(el).toHaveAttribute("data-camera-locked", "false");
    expect(el.dataset.sceneInput).toBe("PAN_END");
  });

  it("CV12 a +60 px vertical drag raises the camera by 60 / (zoom · cos α)", () => {
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    const el = section();
    stubCapture(el);
    const before = pos();
    drag(el, 0, 60);
    expect(Math.abs(pos().y - before.y - 60 / (SCENE_CAMERA_ZOOM * Math.cos(ELEVATION_RAD)))).toBeLessThanOrEqual(EPS);
  });

  it("CV13 in CUSTOMIZE drags leave the camera where it is; the tree never locks the camera", () => {
    render(<ChristmasSceneViewport mode="CUSTOMIZE" />);
    const el = section();
    stubCapture(el);
    const before = pos();
    drag(el, 60, 0);
    drag(el, 0, 60);
    expect(pos().toArray()).toEqual(before.toArray());
    expect(el).toHaveAttribute("data-camera-locked", "false");
  });

  it("CV14 the wheel zooms within the pinch clamp in WORLD_EXPLORE only", () => {
    const { unmount } = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    fireEvent.wheel(section(), { deltaY: -10_000 });
    expect(camera().zoom).toBeCloseTo(SCENE_CAMERA_ZOOM * PINCH_ZOOM_MAX, 9);
    fireEvent.wheel(section(), { deltaY: 10_000 });
    expect(camera().zoom).toBeCloseTo(SCENE_CAMERA_ZOOM * PINCH_ZOOM_MIN, 9);
    unmount();
    render(<ChristmasSceneViewport mode="CUSTOMIZE" />);
    fireEvent.wheel(section(), { deltaY: -10_000 });
    expect(camera().zoom).toBe(SCENE_CAMERA_ZOOM);
  });

  it("CV15 reduced motion: the rotate button turns the view by one step at once; not in CUSTOMIZE", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { unmount } = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    act(() => useUIStore.getState().requestViewRotate());
    expect(Math.abs(Math.atan2(camera().position.x, camera().position.z) - Math.PI / 4)).toBeLessThanOrEqual(EPS);
    unmount();
    render(<ChristmasSceneViewport mode="CUSTOMIZE" />);
    const before = pos();
    act(() => useUIStore.getState().requestViewRotate());
    expect(pos().toArray()).toEqual(before.toArray());
  });

  it("CV16 the travel driver is registered once in WORLD_EXPLORE and moves the camera one band", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { unmount } = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    expect(pagination.registerTravelDriver).toHaveBeenCalledTimes(1);
    const driver = pagination.registerTravelDriver.mock.calls[0][0] as (d: TravelDirection) => void;
    act(() => driver(-1));
    expect(Math.abs(camera().position.y - (focusYOf(12, 11) + CHRISTMAS_CAMERA_OFFSET[1]))).toBeLessThanOrEqual(EPS);
    expect(pagination.setCurrentStretch).toHaveBeenCalledWith(11);
    expect(pagination.unregisterTravel).not.toHaveBeenCalled();
    unmount();
    expect(pagination.unregisterTravel).toHaveBeenCalledTimes(1);
  });

  it("CV17 growth keeps the depth: 3 → 4 bands at band 2 raises the camera by exactly one skirt band", () => {
    useWorldStore.setState({ zoneCount: 3, currentZoneId: 2 });
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    const y3 = camera().position.y;
    act(() => useWorldStore.setState({ zoneCount: 4 }));
    expect(section()).toHaveAttribute("data-tree-current-band", "2");
    expect(Math.abs(camera().position.y - y3 - bandHeight(CHRISTMAS_TREE, 2))).toBeLessThanOrEqual(1e-12);
  });

  it("CV18 reduced motion: an outside band change (12 → 9) moves the camera to band 9 at once", () => {
    useDeviceStore.setState({ reducedMotion: true });
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    act(() => useWorldStore.setState({ currentZoneId: 9 }));
    expect(Math.abs(camera().position.y - (focusYOf(12, 9) + CHRISTMAS_CAMERA_OFFSET[1]))).toBeLessThanOrEqual(EPS);
  });

  it("CV19 reduced motion: entering CUSTOMIZE after a drag and a wheel restores the hero framing and zoom × 1", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { rerender } = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    const el = section();
    stubCapture(el);
    drag(el, 60, 40);
    fireEvent.wheel(el, { deltaY: -200 });
    expect(camera().zoom).not.toBe(SCENE_CAMERA_ZOOM);
    expect(Math.abs(camera().position.x)).toBeGreaterThan(EPS);
    rerender(<ChristmasSceneViewport mode="CUSTOMIZE" />);
    expectCameraAtHero(focusYOf(12));
    expect(camera().zoom).toBe(SCENE_CAMERA_ZOOM);
  });

  it("CV20 (MFW-103 × MFW-106) the settled CUSTOMIZE camera looks along the hero axis: christmasHeroPosition is on it", () => {
    useDeviceStore.setState({ reducedMotion: true });
    useWorldStore.setState({ zoneCount: 12, currentZoneId: 9 });
    const { rerender } = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    const el = section();
    stubCapture(el);
    drag(el, 80, -30);
    rerender(<ChristmasSceneViewport mode="CUSTOMIZE" />);
    const focusY = focusYOf(12, 9);
    const c = camera().position;
    const [hx, hy, hz] = christmasHeroPosition(focusY);
    // camera − focus and hero − focus are parallel (zero cross product) and point the same way.
    const a = [c.x, c.y - focusY, c.z];
    const b = [hx, hy - focusY, hz];
    const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    for (const v of cross) expect(Math.abs(v)).toBeLessThanOrEqual(EPS);
    expect(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]).toBeGreaterThan(0);
    expect(camera().zoom).toBe(SCENE_CAMERA_ZOOM);
  });
});

const HERO = 'primitive[name="christmas-hero-ornament"]';

describe("ChristmasSceneViewport hero (MFW-106)", () => {
  it("VP1 only CUSTOMIZE renders the hero", () => {
    const a = render(<ChristmasSceneViewport mode="CUSTOMIZE" />);
    expect(a.container.querySelectorAll(HERO)).toHaveLength(1);
    a.unmount();
    for (const mode of ["WORLD_EXPLORE", null] as const) {
      const b = render(<ChristmasSceneViewport mode={mode} />);
      expect(b.container.querySelectorAll(HERO)).toHaveLength(0);
      b.unmount();
    }
  });

  it("VP2 the view ref gets a handle that does nothing outside CUSTOMIZE", () => {
    const ref = createRef<CustomizeViewControl>();
    const { container } = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" viewControlRef={ref} />);
    expect(ref.current).not.toBeNull();
    expect(() => {
      ref.current!.rotate(1);
      ref.current!.zoom(1);
    }).not.toThrow();
    expect(container.querySelectorAll(HERO)).toHaveLength(0);
  });

  it("VP3 heroDesign picks the loaded design, default ORNAMENT_DEFAULT_DESIGN", () => {
    render(<ChristmasSceneViewport mode="CUSTOMIZE" heroDesign="gift_01" />);
    expect(loader.load).toHaveBeenCalledWith("gift_01", "full");
    cleanup();
    loader.load.mockClear();
    render(<ChristmasSceneViewport mode="CUSTOMIZE" />);
    expect(loader.load).toHaveBeenCalledWith(ORNAMENT_DEFAULT_DESIGN, "full");
  });
});
