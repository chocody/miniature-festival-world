import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import { CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { ORNAMENT_DEFAULT_DESIGN } from "@/config/ornamentDesigns.config";
import type { CustomizeViewControl } from "@/core/interaction";
import { growingTreeLayout } from "@/core/world/growingTreeLayout";
import { useDeviceStore } from "@/store/useDeviceStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import { CHRISTMAS_CAMERA_OFFSET } from "./christmasCamera";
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

const pagination = vi.hoisted(() => ({ setStreamRadius: vi.fn() }));
vi.mock("@/services/api/zonePagination", () => ({ getZonePagination: () => pagination }));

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
const focusYOf = (n: number) =>
  growingTreeLayout(CHRISTMAS_TREE, { bandCount: n, band: n }, ZONE_STREAM_LOAD_RADIUS, CHRISTMAS_STAR_HEIGHT).focusY;

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState({ ...INITIAL_WORLD_STATE }, true);
  pagination.setStreamRadius.mockClear();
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
    expect([disposed, geometries]).toEqual([1, 5]);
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
