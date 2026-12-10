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
import type { RitualEvent, TreeSlot } from "@/core/ritual/ritualStateMachine";
import { bandHeight, slotsOfBand, tiersOfBand, treeSlotKey } from "@/core/world/growingTree";
import { growingTreeLayout } from "@/core/world/growingTreeLayout";
import type { PublicCreation } from "@/services/api/creationTypes";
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

// MFW-109: a spy around the real startTreeRise (the real implementation still runs).
const rise = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock("@/core/camera/treeGrowth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/core/camera/treeGrowth")>();
  rise.start.mockImplementation(actual.startTreeRise);
  return { ...actual, startTreeRise: rise.start };
});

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
  rise.start.mockClear();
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

  // MFW-109: CG1 replaces CV17 (under normal motion the camera now rides the tree's rise; reduced motion keeps CV17's jump).
  it("CG1 (F) reduced motion, growth 3 → 4 at band 2: depth kept, the camera rises by exactly one skirt band at once", () => {
    useDeviceStore.setState({ reducedMotion: true });
    useWorldStore.setState({ zoneCount: 3, currentZoneId: 2 });
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    const y3 = camera().position.y;
    act(() => useWorldStore.setState({ zoneCount: 4 }));
    expect(section()).toHaveAttribute("data-tree-current-band", "2");
    expect(Math.abs(camera().position.y - y3 - bandHeight(CHRISTMAS_TREE, 2))).toBeLessThanOrEqual(1e-12);
    expect(pagination.setCurrentStretch).not.toHaveBeenCalledWith(4);
  });

  it("CG2 normal motion, growth 3 → 4 at band 2: the camera rides a rise that starts where the tree was", () => {
    useWorldStore.setState({ zoneCount: 3, currentZoneId: 2 });
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    const y3 = camera().position.y;
    act(() => useWorldStore.setState({ zoneCount: 4 }));
    expect(Math.abs(camera().position.y - y3)).toBeLessThanOrEqual(1e-12);
    expect(section()).toHaveAttribute("data-tree-band-count", "4");
    expect(section()).toHaveAttribute("data-tree-current-band", "2");
    expect(spring.api.start).not.toHaveBeenCalled();
  });

  it("CG3 (F) reduced motion, growth 3 → 4 at the newest band: the camera stays in world space on band 4's focus", () => {
    useDeviceStore.setState({ reducedMotion: true });
    useWorldStore.setState({ zoneCount: 3, currentZoneId: 3 });
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    const y3 = camera().position.y;
    act(() => useWorldStore.setState({ zoneCount: 4 }));
    expect(Math.abs(camera().position.y - y3)).toBeLessThanOrEqual(1e-12);
    expect(Math.abs(y3 - (focusYOf(4, 4) + CHRISTMAS_CAMERA_OFFSET[1]))).toBeLessThanOrEqual(1e-12);
    expect(pagination.setCurrentStretch).toHaveBeenCalledWith(4);
    act(() => useWorldStore.setState({ currentZoneId: 4 }));
    expect(Math.abs(camera().position.y - y3)).toBeLessThanOrEqual(1e-12);
    expect(spring.api.start).not.toHaveBeenCalled();
    expect(pagination.setCurrentStretch).not.toHaveBeenCalledWith(3);
  });

  it("CG4 normal motion, growth 3 → 4 at the newest band: no flight, the camera stays, band 4 is requested", () => {
    useWorldStore.setState({ zoneCount: 3, currentZoneId: 3 });
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    const y3 = camera().position.y;
    act(() => useWorldStore.setState({ zoneCount: 4 }));
    expect(Math.abs(camera().position.y - y3)).toBeLessThanOrEqual(1e-12);
    expect(spring.api.start).not.toHaveBeenCalled();
    expect(pagination.setCurrentStretch).toHaveBeenCalledWith(4);
  });

  it("CG5 (A) growth never touches a stored coord: same objects, same values", () => {
    const items = (b: number): PublicCreation[] =>
      slotsOfBand(CHRISTMAS_TREE, b)
        .slice(0, 3)
        .map((c, i) => ({
          id: `b${b}-${i}`,
          eventId: "christmas",
          zoneId: b,
          appearance: { design: "ball_01" },
          coord: { ...c },
          publicWishText: null,
          createdAt: "2026-12-20T00:00:00.000Z",
          expiresAt: "2027-01-20T00:00:00.000Z",
          displayName: null,
        }));
    const streamed = { 1: items(1), 2: items(2), 3: items(3) };
    const coords = [1, 2, 3].flatMap((b) => streamed[b as 1 | 2 | 3].map((c) => c.coord));
    const copies = structuredClone(coords);
    useWorldStore.setState({ zoneCount: 3, currentZoneId: 3, streamedZoneItems: streamed });
    render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    act(() => useWorldStore.setState({ zoneCount: 4 }));
    expect(section()).toHaveAttribute("data-tree-band-count", "4");
    const after = [1, 2, 3].flatMap((b) => useWorldStore.getState().streamedZoneItems[b].map((c) => c.coord));
    expect(after).toHaveLength(coords.length);
    after.forEach((c, i) => {
      expect(c).toBe(coords[i]);
      expect(c).toEqual(copies[i]);
    });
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

describe("ChristmasSceneViewport hang mode (MFW-107)", () => {
  const RECT = { left: 0, top: 0, width: 390, height: 844 };
  const emptyBands = () => ({ 1: [], 2: [], 3: [] });
  const fullBand3 = () =>
    slotsOfBand(CHRISTMAS_TREE, 3).map(
      (c, i): PublicCreation => ({
        id: `full-${i}`,
        eventId: "christmas",
        zoneId: 3,
        appearance: { design: "ball_01" },
        coord: { ...c },
        publicWishText: null,
        createdAt: "2026-12-20T00:00:00.000Z",
        expiresAt: "2027-01-20T00:00:00.000Z",
        displayName: null,
      }),
    );
  /** The section rect and an R3F-like orthographic frustum (CSS px / zoom), so pixel rays match the real canvas. */
  function frame(el: HTMLElement) {
    el.getBoundingClientRect = () => ({ ...RECT, right: RECT.width, bottom: RECT.height, x: 0, y: 0, toJSON: () => RECT });
    const c = camera();
    c.left = -RECT.width / 2;
    c.right = RECT.width / 2;
    c.top = RECT.height / 2;
    c.bottom = -RECT.height / 2;
    c.updateProjectionMatrix();
    fireEvent.pointerEnter(el);
  }
  function mount(props: { ghost?: ReturnType<typeof createRef<TreeSlot>>; onHang?: (s: TreeSlot) => void } = {}) {
    const ghost = props.ghost ?? createRef<TreeSlot>();
    const view = render(<ChristmasSceneViewport mode="RITUAL_RELEASE" hangGhostRef={ghost} onHang={props.onHang} />);
    const el = section();
    stubCapture(el);
    frame(el);
    return { ghost, el, ...view };
  }
  const tap = (el: HTMLElement, x: number, y: number) => {
    fireEvent.pointerDown(el, { pointerId: 7, clientX: x, clientY: y, pointerType: "touch" });
    fireEvent.pointerUp(el, { pointerId: 7, clientX: x, clientY: y, pointerType: "touch" });
  };
  const centre = { x: RECT.width / 2, y: RECT.height / 2 };

  beforeEach(() => {
    useUIStore.setState(useUIStore.getInitialState(), true);
    useWorldStore.setState({ zoneCount: 3, currentZoneId: 3, streamedZoneItems: emptyBands() });
  });

  it("CV-H1 band 3 open: the hang band, the ghost from the view centre on a band-3 tier, the vertical lock", () => {
    const { el, ghost } = mount();
    expect(el).toHaveAttribute("data-hang-band", "3");
    expect(el).toHaveAttribute("data-hang-band-virtual", "false");
    expect(el).toHaveAttribute("data-tree-band-count", "3");
    const key = el.dataset.hangGhost;
    expect(key).toBeTruthy();
    expect(tiersOfBand(CHRISTMAS_TREE, 3)).toContain(Number(key!.split("|")[0]));
    expect(el).toHaveAttribute("data-hang-ghost-source", "centre");
    expect(ghost.current).not.toBeNull();
    expect(treeSlotKey(ghost.current!)).toBe(key);
    expect(useWorldStore.getState().verticalTravelLocked).toBe(true);
  });

  it("CV-H2 (F) reduced motion, band 3 full: a virtual band 4, the camera on its focus at once, no spring flight", () => {
    useDeviceStore.setState({ reducedMotion: true });
    useWorldStore.setState({ streamedZoneItems: { 1: [], 2: [], 3: fullBand3() } });
    const { el } = mount();
    expect(el).toHaveAttribute("data-hang-band", "4");
    expect(el).toHaveAttribute("data-hang-band-virtual", "true");
    expect(el).toHaveAttribute("data-tree-band-count", "4");
    expect(Math.abs(camera().position.y - (focusYOf(4, 4) + CHRISTMAS_CAMERA_OFFSET[1]))).toBeLessThanOrEqual(EPS);
    expect(spring.api.start).not.toHaveBeenCalled();
    expect(tiersOfBand(CHRISTMAS_TREE, 4)).toContain(Number(el.dataset.hangGhost!.split("|")[0]));
    expect(useWorldStore.getState().zoneCount).toBe(3); // the virtual band is never stored
  });

  it("CV-H3 a horizontal drag orbits while hanging; the camera is not locked", () => {
    const { el } = mount();
    const before = pos();
    drag(el, 60, 0);
    expect(pos().x).not.toBe(before.x);
    expect(el).toHaveAttribute("data-camera-locked", "false");
  });

  it("CV-H4 (F) reduced motion: a +120 px vertical drag comes back exactly onto the band-3 focus", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { el } = mount();
    const y0 = camera().position.y;
    expect(Math.abs(y0 - (focusYOf(3, 3) + CHRISTMAS_CAMERA_OFFSET[1]))).toBeLessThanOrEqual(EPS);
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 100, clientY: 220 });
    expect(camera().position.y).not.toBe(y0);
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 100, clientY: 220 });
    expect(camera().position.y).toBe(y0);
  });

  it("CV-H5 a hovering mouse moves the ghost off the centre; leaving goes back to the centre", () => {
    const { el } = mount();
    const centreKey = el.dataset.hangGhost;
    fireEvent.pointerMove(el, { pointerId: 1, clientX: centre.x + 60, clientY: centre.y, pointerType: "mouse", buttons: 0 });
    expect(el).toHaveAttribute("data-hang-ghost-source", "hover");
    expect(el.dataset.hangGhost).not.toBe(centreKey);
    fireEvent.pointerLeave(el);
    expect(el).toHaveAttribute("data-hang-ghost-source", "centre");
    expect(el.dataset.hangGhost).toBe(centreKey);
  });

  it("CV-H6 (A) a tap on the tree hangs once on a free band-3 slot: parametric keys only", () => {
    const onHang = vi.fn();
    const { el } = mount({ onHang });
    tap(el, centre.x, centre.y);
    expect(onHang).toHaveBeenCalledTimes(1);
    const slot = onHang.mock.calls[0][0] as TreeSlot;
    expect(Object.keys(slot).sort()).toEqual(["angleDeg", "heightRatio", "mode", "tierId"]);
    expect(slot.mode).toBe("CYLINDRICAL_SURFACE");
    expect(tiersOfBand(CHRISTMAS_TREE, 3)).toContain(slot.tierId);
    for (const k of ["x", "y", "z", "position"]) expect(slot).not.toHaveProperty(k);
  });

  it("CV-H7 a tap on the sky does not hang and shows the tap-on-tree hint", () => {
    const onHang = vi.fn();
    const { el } = mount({ onHang });
    tap(el, 1, 1);
    expect(onHang).not.toHaveBeenCalled();
    expect(useUIStore.getState().ritual.hint).toBe("TAP_ON_TREE");
  });

  it("CV-H8 the hang ritual completes without SKIP_ANIMATION", () => {
    useDeviceStore.setState({ reducedMotion: true }); // MFW-108: instant only under reduced motion (no frames run here)
    mount();
    const slot = slotsOfBand(CHRISTMAS_TREE, 3)[0];
    const d = (e: RitualEvent) => act(() => useUIStore.getState().dispatchRitual(e));
    d({ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "hang", candidate: slot } });
    d({ type: "LANDING_RESOLVED", attempt: 1, landing: slot, collided: false });
    expect(useUIStore.getState().ritual.touchedDown).toBe(true);
    d({
      type: "SAVED",
      attempt: 1,
      saved: { id: "c1", zoneId: 3, coord: { ...slot }, createdAtMs: 0, serverClockOffsetMs: 0, movedByServer: false },
    });
    expect(useUIStore.getState().ritual.phase).toBe("RELEASED");
    expect(useUIStore.getState().ritual.instant).toBe(false);
  });

  it("CV-HI (MFW-112 × MFW-107) a hang tap over existing ornaments hangs and never inspects, even if an inspect prop is passed", () => {
    // Band 3 full except its last slot (stays open, not virtual), every ornament with an open wish.
    const slots = slotsOfBand(CHRISTMAS_TREE, 3);
    const items = fullBand3()
      .slice(0, slots.length - 1)
      .map((x) => ({ ...x, publicWishText: "ขอให้สุขสันต์" }));
    useWorldStore.setState({ streamedZoneItems: { 1: [], 2: [], 3: items } });
    const onHang = vi.fn();
    const onOrnamentTapped = vi.fn();
    const ghost = createRef<TreeSlot>();
    const inspect = { onOrnamentTapped, bubbleId: null, bubbleRef: { current: null } };
    const { container } = render(
      <ChristmasSceneViewport mode="RITUAL_RELEASE" hangGhostRef={ghost} onHang={onHang} ornamentInspect={inspect} />,
    );
    const el = section();
    stubCapture(el);
    frame(el);
    expect(el).toHaveAttribute("data-hang-band-virtual", "false");
    // The ornament batches carry no click handler in hang mode: clicking them reaches nothing.
    const primitives = container.querySelectorAll("primitive");
    expect(primitives.length).toBeGreaterThan(0);
    primitives.forEach((p) => fireEvent.click(p));
    tap(el, centre.x, centre.y);
    expect(onOrnamentTapped).not.toHaveBeenCalled();
    expect(onHang).toHaveBeenCalledTimes(1);
    expect(treeSlotKey(onHang.mock.calls[0][0] as TreeSlot)).toBe(treeSlotKey(slots[slots.length - 1]));
    expect(container.querySelector('[data-testid="wish-bubble"]')).toBeNull();
  });

  it("CV-H9 leaving RITUAL_RELEASE clears the ghost, the hang attributes and the lock; unmount unlocks too", () => {
    const { el, ghost, rerender, unmount } = mount();
    expect(ghost.current).not.toBeNull();
    rerender(<ChristmasSceneViewport mode="WORLD_EXPLORE" hangGhostRef={ghost} />);
    expect(ghost.current).toBeNull();
    expect(el).not.toHaveAttribute("data-hang-band");
    expect(el).not.toHaveAttribute("data-hang-band-virtual");
    expect(el).not.toHaveAttribute("data-hang-ghost");
    expect(el).not.toHaveAttribute("data-hang-ghost-source");
    expect(useWorldStore.getState().verticalTravelLocked).toBe(false);
    rerender(<ChristmasSceneViewport mode="RITUAL_RELEASE" hangGhostRef={ghost} />);
    expect(useWorldStore.getState().verticalTravelLocked).toBe(true);
    unmount();
    expect(useWorldStore.getState().verticalTravelLocked).toBe(false);
  });

  const HANG_MESH = 'primitive[name="christmas-hang-ornament"]';
  const savedOn = (coord: TreeSlot, zoneId: number) => ({
    id: "own",
    zoneId,
    coord: { ...coord },
    createdAtMs: 0,
    serverClockOffsetMs: 0,
    movedByServer: true,
  });

  it("CV-H10 a save moved to band N + 1 grows the hanging tree; the 3-band world tree does not draw it", () => {
    useDeviceStore.setState({ reducedMotion: true }); // MFW-108: instant only under reduced motion (no frames run here)
    const { container, rerender, ghost } = mount();
    expect(container.querySelectorAll(HANG_MESH)).toHaveLength(1);
    const landing = slotsOfBand(CHRISTMAS_TREE, 3)[0];
    const moved = slotsOfBand(CHRISTMAS_TREE, 4)[0];
    const d = (e: RitualEvent) => act(() => useUIStore.getState().dispatchRitual(e));
    expect(() => {
      d({ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "hang", candidate: landing } });
      d({ type: "LANDING_RESOLVED", attempt: 1, landing, collided: false });
      d({ type: "SAVED", attempt: 1, saved: savedOn(moved, 4) });
    }).not.toThrow();
    expect(useUIStore.getState().ritual.phase).toBe("RELEASED");
    expect(section()).toHaveAttribute("data-tree-band-count", "4");
    expect(container.querySelectorAll(HANG_MESH)).toHaveLength(1);
    expect(() => rerender(<ChristmasSceneViewport mode="WORLD_EXPLORE" hangGhostRef={ghost} />)).not.toThrow();
    expect(container.querySelectorAll(HANG_MESH)).toHaveLength(0); // band 4 is not in the 3-band tree yet
  });

  it("CV-H16 (F) a save moved to band 4 while hanging on band 3: the hang band and the camera follow to band 4 at once", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { el } = mount();
    expect(el).toHaveAttribute("data-hang-band", "3");
    const landing = slotsOfBand(CHRISTMAS_TREE, 3)[0];
    const moved = slotsOfBand(CHRISTMAS_TREE, 4)[0];
    const d = (e: RitualEvent) => act(() => useUIStore.getState().dispatchRitual(e));
    d({ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "hang", candidate: landing } });
    d({ type: "LANDING_RESOLVED", attempt: 1, landing, collided: false });
    d({ type: "SAVED", attempt: 1, saved: savedOn(moved, 4) });
    expect(el).toHaveAttribute("data-hang-band", "4");
    expect(el).toHaveAttribute("data-hang-band-virtual", "true");
    expect(el).toHaveAttribute("data-tree-current-band", "4");
    expect(el).toHaveAttribute("data-tree-band-count", "4");
    expect(Math.abs(camera().position.y - (focusYOf(4, 4) + CHRISTMAS_CAMERA_OFFSET[1]))).toBeLessThanOrEqual(EPS);
    expect(spring.api.start).not.toHaveBeenCalled();
    expect(useWorldStore.getState().zoneCount).toBe(3); // never stored
  });

  it("CV-H11 onHangGhostReady: true once a ghost exists, false when leaving RITUAL_RELEASE", () => {
    const onReady = vi.fn();
    const ghost = createRef<TreeSlot>();
    const { rerender } = render(<ChristmasSceneViewport mode="RITUAL_RELEASE" hangGhostRef={ghost} onHangGhostReady={onReady} />);
    expect(onReady).toHaveBeenLastCalledWith(true);
    expect(ghost.current).not.toBeNull();
    rerender(<ChristmasSceneViewport mode="WORLD_EXPLORE" hangGhostRef={ghost} onHangGhostReady={onReady} />);
    expect(onReady).toHaveBeenLastCalledWith(false);
    expect(onReady.mock.calls.map((c) => c[0])).toEqual([true, false]);
  });

  it("CV-H12 (perf) the hang mesh mounts only in RITUAL_RELEASE or for an own ornament not yet streamed", () => {
    const a = render(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    expect(a.container.querySelectorAll(HANG_MESH)).toHaveLength(0);
    a.rerender(<ChristmasSceneViewport mode={null} />);
    expect(a.container.querySelectorAll(HANG_MESH)).toHaveLength(0);
    a.rerender(<ChristmasSceneViewport mode="RITUAL_RELEASE" />);
    expect(a.container.querySelectorAll(HANG_MESH)).toHaveLength(1);
    const slot = slotsOfBand(CHRISTMAS_TREE, 3)[2];
    const d = (e: RitualEvent) => act(() => useUIStore.getState().dispatchRitual(e));
    d({ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "hang", candidate: slot } });
    d({ type: "LANDING_RESOLVED", attempt: 1, landing: slot, collided: false });
    d({ type: "SAVED", attempt: 1, saved: savedOn(slot, 3) });
    a.rerender(<ChristmasSceneViewport mode="WORLD_EXPLORE" />);
    expect(a.container.querySelectorAll(HANG_MESH)).toHaveLength(1); // the own ornament, not streamed yet
    const own = { ...fullBand3()[0], id: "own", coord: { ...slot } };
    act(() => useWorldStore.setState({ streamedZoneItems: { 1: [], 2: [], 3: [own] } }));
    expect(a.container.querySelectorAll(HANG_MESH)).toHaveLength(0); // the stream has it: unmounted (assets disposed)
  });

  it("CV-H13 band N not streamed in RITUAL_RELEASE (the visitor travelled to band 1): band N is requested, then the ghost appears", () => {
    // Reduced motion: the band follow is a cut, so the ghost is picked without frames (with motion the per-frame re-pick does it).
    useDeviceStore.setState({ reducedMotion: true });
    useWorldStore.setState({ zoneCount: 6, currentZoneId: 1, streamedZoneItems: emptyBands() });
    const { el, ghost } = mount();
    expect(pagination.setCurrentStretch).toHaveBeenCalledWith(6);
    expect(el).not.toHaveAttribute("data-hang-band");
    expect(el).not.toHaveAttribute("data-hang-ghost");
    // The pagination moves to band 6 and streams it.
    act(() => useWorldStore.setState({ currentZoneId: 6, streamedZoneItems: { 4: [], 5: [], 6: [] } }));
    expect(el).toHaveAttribute("data-hang-band", "6");
    expect(tiersOfBand(CHRISTMAS_TREE, 6)).toContain(Number(el.dataset.hangGhost!.split("|")[0]));
    expect(ghost.current).not.toBeNull();
    expect(Math.abs(camera().position.y - (focusYOf(6, 6) + CHRISTMAS_CAMERA_OFFSET[1]))).toBeLessThanOrEqual(EPS);
  });

  it("CV-H14 a tap before the open band resolves gives the tap-on-tree hint (never silent)", () => {
    useWorldStore.setState({ zoneCount: 6, currentZoneId: 1, streamedZoneItems: emptyBands() });
    const onHang = vi.fn();
    const { el } = mount({ onHang });
    tap(el, centre.x, centre.y);
    expect(onHang).not.toHaveBeenCalled();
    expect(useUIStore.getState().ritual.hint).toBe("TAP_ON_TREE");
  });

  it("CV-H15 (MFW-155 × MFW-107) a hang pointerdown on the canvas captures on the canvas, never the section; the tap still hangs", () => {
    const onHang = vi.fn();
    const { el } = mount({ onHang });
    const canvas = screen.getByTestId("r3f-canvas");
    stubCapture(canvas);
    fireEvent.pointerDown(canvas, { pointerId: 3, clientX: centre.x, clientY: centre.y, pointerType: "mouse" });
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(3);
    expect(el.setPointerCapture).not.toHaveBeenCalled();
    fireEvent.pointerUp(canvas, { pointerId: 3, clientX: centre.x, clientY: centre.y, pointerType: "mouse" });
    expect(el.setPointerCapture).not.toHaveBeenCalled();
    expect(onHang).toHaveBeenCalledTimes(1);
  });

  it("CG6 (MFW-109 × MFW-107) the virtual band becomes the world's band 4 without a beat on band 3", () => {
    useWorldStore.setState({ streamedZoneItems: { 1: [], 2: [], 3: fullBand3() } });
    const { el, container, rerender, ghost } = mount();
    const expectBand4 = () => {
      expect(el).toHaveAttribute("data-tree-band-count", "4");
      expect(el).toHaveAttribute("data-tree-current-band", "4");
    };
    expectBand4();
    const slot = slotsOfBand(CHRISTMAS_TREE, 4)[0];
    const d = (e: RitualEvent) => act(() => useUIStore.getState().dispatchRitual(e));
    d({ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "hang", candidate: slot } });
    expectBand4();
    d({ type: "LANDING_RESOLVED", attempt: 1, landing: slot, collided: false });
    expectBand4();
    d({ type: "SAVED", attempt: 1, saved: savedOn(slot, 4) });
    expectBand4();
    act(() => useWorldStore.setState({ currentZoneId: 4, currentStretchIndex: 4 }));
    expectBand4();
    const y = camera().position.y;
    rerender(<ChristmasSceneViewport mode="WORLD_EXPLORE" hangGhostRef={ghost} />);
    expectBand4();
    expect(container.querySelectorAll(HANG_MESH)).toHaveLength(1);
    expect(Math.abs(camera().position.y - y)).toBeLessThanOrEqual(EPS);
    expect(pagination.setCurrentStretch).not.toHaveBeenCalledWith(3);
  });

  /** MFW-109 own save: the hang band moves to 4 first (virtual), then the store catches up, then the hand-off. */
  function ownSaveToBand4() {
    const view = mount();
    const landing = slotsOfBand(CHRISTMAS_TREE, 3)[0];
    const moved = slotsOfBand(CHRISTMAS_TREE, 4)[0];
    const d = (e: RitualEvent) => act(() => useUIStore.getState().dispatchRitual(e));
    d({ type: "RELEASE_STARTED", attempt: 1, origin: { kind: "hang", candidate: landing } });
    d({ type: "LANDING_RESOLVED", attempt: 1, landing, collided: false });
    d({ type: "SAVED", attempt: 1, saved: savedOn(moved, 4) });
    act(() => useWorldStore.setState({ zoneCount: 4 }));
    act(() => useWorldStore.setState({ currentZoneId: 4, currentStretchIndex: 4 }));
    const y = camera().position.y;
    const starts = (spring.api.start as ReturnType<typeof vi.fn>).mock.calls.length;
    view.rerender(<ChristmasSceneViewport mode="WORLD_EXPLORE" hangGhostRef={view.ghost} />);
    return { ...view, y, starts };
  }

  it("CG7 (MFW-109 own save) a save moved to band 4 while hanging on band 3, then the store catches up: one rise, and the world keeps band 4 and the own ornament", () => {
    const { el, container, y, starts } = ownSaveToBand4();
    expect(el).toHaveAttribute("data-tree-band-count", "4");
    expect(el).toHaveAttribute("data-tree-current-band", "4");
    expect(el).not.toHaveAttribute("data-hang-band");
    expect(container.querySelectorAll(HANG_MESH)).toHaveLength(1);
    expect(Math.abs(camera().position.y - y)).toBeLessThanOrEqual(EPS);
    expect((spring.api.start as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(starts);
    expect(rise.start).toHaveBeenCalledTimes(1);
    expect(rise.start.mock.calls[0][1]).toBeGreaterThan(0);
    expect(pagination.setCurrentStretch).not.toHaveBeenCalledWith(3);
  });

  it("CG8 (F) reduced motion: the same steps; one growth with no rise offset, the camera on band 4's focus at once; a later band change to 3 keeps 4 bands", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { el, container } = ownSaveToBand4();
    expect(rise.start).toHaveBeenCalledTimes(1);
    expect(rise.start.mock.calls[0][3]).toBe(true);
    expect(spring.api.start).not.toHaveBeenCalled();
    expect(Math.abs(camera().position.y - (focusYOf(4, 4) + CHRISTMAS_CAMERA_OFFSET[1]))).toBeLessThanOrEqual(EPS);
    act(() => useWorldStore.setState({ currentZoneId: 3, currentStretchIndex: 3 }));
    expect(el).toHaveAttribute("data-tree-band-count", "4");
    expect(container.querySelectorAll(HANG_MESH)).toHaveLength(1);
    expect(rise.start).toHaveBeenCalledTimes(1);
  });
});
