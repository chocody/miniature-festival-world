import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import type { StarAssets } from "@/components/models/newYear/starAssets";
import { LIGHT_PRESETS } from "@/config/look.config";
import type { CustomizeViewControl } from "@/core/interaction";
import { useDeviceStore } from "@/store/useDeviceStore";
import { useWorldStore } from "@/store/useWorldStore";
import { getSceneRenderSettings } from "../sceneRenderSettings";
import { NEW_YEAR_HERO_POSE, NEW_YEAR_SHELL_POSE, type NewYearCameraPose } from "./newYearCamera";
import type { NewYearEnvironmentAssets } from "./newYearEnvironmentMeshes";
import { NEW_YEAR_HERO_OBJECT_NAME, NEW_YEAR_SCENE_CANVAS_LABEL, NEW_YEAR_SCENE_SECTION_LABEL } from "./newYearHero";
import { NEW_YEAR_SCENE_OBJECT_NAMES } from "./newYearSceneNames";
import { NewYearSceneViewport } from "./NewYearSceneViewport";

const r3f = vi.hoisted(() => ({ camera: null as OrthographicCamera | null, useFrame: vi.fn() }));
vi.mock("@react-spring/three", () => {
  throw new Error("the New Year viewport must not use a spring");
});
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
    useFrame: r3f.useFrame,
    useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: noop }),
  };
});

const created = vi.hoisted(() => ({ assets: [] as StarAssets[] }));
vi.mock("@/components/models/newYear/starAssets", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/models/newYear/starAssets")>();
  return {
    ...actual,
    createStarAssets: (...args: Parameters<typeof actual.createStarAssets>) => {
      const a = actual.createStarAssets(...args);
      created.assets.push(a);
      return a;
    },
  };
});
vi.mock("@/components/models/newYear/starDesignLoader", () => ({
  loadStarDesign: () => new Promise<never>(() => {}),
}));
const env = vi.hoisted(() => ({ assets: [] as NewYearEnvironmentAssets[] }));
vi.mock("./newYearEnvironmentMeshes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./newYearEnvironmentMeshes")>();
  return {
    ...actual,
    createNewYearEnvironmentAssets: (...args: Parameters<typeof actual.createNewYearEnvironmentAssets>) => {
      const a = actual.createNewYearEnvironmentAssets(...args);
      // The jsdom markup writes `<primitive object>` as String(object): name each mesh so a test can find its primitive.
      for (const o of [a.ground, a.sculpture, a.skyGradient, a.backgroundStars, a.lampPools]) o.toString = () => o.name;
      env.assets.push(a);
      return a;
    },
  };
});

const section = () => screen.getByRole("region", { name: NEW_YEAR_SCENE_SECTION_LABEL });
const HERO = `primitive[name="${NEW_YEAR_HERO_OBJECT_NAME}"]`;

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState(useWorldStore.getInitialState(), true);
  created.assets.length = 0;
  env.assets.length = 0;
  r3f.camera = null;
  r3f.useFrame.mockClear();
});

const ENV_SELECTORS = Object.values(NEW_YEAR_SCENE_OBJECT_NAMES).map((name) => `primitive[object="${name}"]`);
const envCount = (container: HTMLElement) => ENV_SELECTORS.filter((sel) => container.querySelectorAll(sel).length === 1).length;
/** Camera position of a pose (target + distance·(0, sin φ, cos φ)). */
function poseCamera(pose: NewYearCameraPose): [number, number, number] {
  const phi = (pose.elevationDeg * Math.PI) / 180;
  return [pose.target[0], pose.target[1] + pose.distance * Math.sin(phi), pose.target[2] + pose.distance * Math.cos(phi)];
}
function expectCameraAt(pose: NewYearCameraPose) {
  const want = poseCamera(pose);
  const got = r3f.camera!.position.toArray();
  for (let i = 0; i < 3; i++) expect(got[i]).toBeCloseTo(want[i], 9);
}
afterEach(cleanup);

describe("NewYearSceneViewport (MFW-140)", () => {
  it("NV1 is NIGHT whatever the day / night choice is", () => {
    for (const choice of ["DAY", "AUTO", "NIGHT"] as const) {
      useDeviceStore.setState({ lightPresetChoice: choice });
      const { unmount } = render(<NewYearSceneViewport mode="CUSTOMIZE" />);
      expect(section()).toHaveAttribute("data-light-preset", "NIGHT");
      expect(section()).toHaveAttribute("data-new-year-scene");
      expect(section().style.backgroundColor).not.toBe("");
      expect(screen.getByTestId("r3f-canvas")).toHaveAttribute("aria-label", NEW_YEAR_SCENE_CANVAS_LABEL);
      unmount();
    }
    const probe = document.createElement("div");
    probe.style.backgroundColor = LIGHT_PRESETS.NIGHT.background;
    render(<NewYearSceneViewport mode="CUSTOMIZE" />);
    expect(section().style.backgroundColor).toBe(probe.style.backgroundColor);
  });

  it("NV1b (MFW-172) the 2027 sign is dim unless signLit says otherwise", () => {
    const { rerender } = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    expect(section()).toHaveAttribute("data-sign-lit", "false");
    rerender(<NewYearSceneViewport mode="WORLD_EXPLORE" signLit />);
    expect(section()).toHaveAttribute("data-sign-lit", "true");
  });

  it("NV2 renders nothing before profiling or without WebGL", () => {
    useDeviceStore.setState({ profiled: false });
    const a = render(<NewYearSceneViewport mode="CUSTOMIZE" />);
    expect(a.container).toBeEmptyDOMElement();
    a.unmount();
    useDeviceStore.setState({ profiled: true, webglAvailable: false });
    const b = render(<NewYearSceneViewport mode="CUSTOMIZE" />);
    expect(b.container).toBeEmptyDOMElement();
  });

  it("NV3 the hero exists only in CUSTOMIZE and the view control works only there", () => {
    const ref = createRef<CustomizeViewControl>();
    const { container, rerender } = render(<NewYearSceneViewport mode="CUSTOMIZE" viewControlRef={ref} />);
    expect(container.querySelectorAll(HERO)).toHaveLength(1);
    expect(typeof ref.current?.rotate).toBe("function");
    expect(() => act(() => ref.current!.rotate(1))).not.toThrow();
    for (const mode of ["WORLD_EXPLORE", "RITUAL_RELEASE"] as const) {
      rerender(<NewYearSceneViewport mode={mode} viewControlRef={ref} />);
      expect(container.querySelectorAll(HERO)).toHaveLength(0);
      expect(section()).toHaveAttribute("data-interaction-mode", mode);
      expect(() => act(() => ref.current!.rotate(1))).not.toThrow();
    }
  });

  it("NV3b a drag in CUSTOMIZE reports ROTATE_KRATHONG on the section", () => {
    render(<NewYearSceneViewport mode="CUSTOMIZE" />);
    const el = section();
    el.setPointerCapture = vi.fn();
    el.hasPointerCapture = vi.fn(() => false);
    el.releasePointerCapture = vi.fn();
    fireEvent.pointerDown(el, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(el, { pointerId: 1, clientX: 160, clientY: 100 });
    fireEvent.pointerUp(el, { pointerId: 1, clientX: 160, clientY: 100 });
    expect(el.dataset.sceneInput).toBe("ROTATE_KRATHONG");
    expect(el.setPointerCapture).toHaveBeenCalledWith(1);
  });

  it("NV4 the quality tier and reduced motion follow the device store; LOW takes the LOW render settings", () => {
    useDeviceStore.setState({ qualityTier: "LOW", reducedMotion: true });
    render(<NewYearSceneViewport mode="CUSTOMIZE" />);
    const low = getSceneRenderSettings("LOW");
    expect(section()).toHaveAttribute("data-quality-tier", "LOW");
    expect(section()).toHaveAttribute("data-reduced-motion", "true");
    const canvas = screen.getByTestId("r3f-canvas");
    expect(canvas).toHaveAttribute("data-shadows", String(low.shadows));
    expect(canvas).toHaveAttribute("data-antialias", String(low.antialias));
    expect(canvas).toHaveAttribute("data-orthographic", "true");
  });

  it("NV5 unmounting disposes the star assets' and the environment's geometries and materials (MFW-135: + the environment)", () => {
    const { unmount } = render(<NewYearSceneViewport mode="CUSTOMIZE" heroDesign="star_sparkle_01" />);
    expect(created.assets.length).toBeGreaterThan(0);
    const assets = created.assets[created.assets.length - 1];
    const spies = [...assets.listGeometries(), ...assets.listMaterials()].map((o) => vi.spyOn(o, "dispose"));
    expect(spies.length).toBeGreaterThan(2);
    expect(env.assets).toHaveLength(1);
    const e = env.assets[0];
    const envSpies = [...e.geometries, ...e.materials, e.sculpture, e.backgroundStars].map((o) => vi.spyOn(o, "dispose"));
    unmount();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    for (const spy of envSpies) expect(spy).toHaveBeenCalledTimes(1);
  });

  it("NV6 the 5 environment primitives render in all three modes; the hero only in CUSTOMIZE", () => {
    const { container, rerender } = render(<NewYearSceneViewport mode="CUSTOMIZE" />);
    expect(envCount(container)).toBe(5);
    expect(container.querySelectorAll(HERO)).toHaveLength(1);
    for (const mode of ["WORLD_EXPLORE", "RITUAL_RELEASE"] as const) {
      rerender(<NewYearSceneViewport mode={mode} />);
      expect(envCount(container), mode).toBe(5);
      expect(container.querySelectorAll(HERO), mode).toHaveLength(0);
    }
    expect(env.assets).toHaveLength(1);
  });

  it("NV7 the camera pose is HERO in CUSTOMIZE and SHELL elsewhere; a mode change re-applies it at once", () => {
    const { rerender } = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    expect(section()).toHaveAttribute("data-camera-pose", "SHELL");
    expectCameraAt(NEW_YEAR_SHELL_POSE);
    rerender(<NewYearSceneViewport mode="CUSTOMIZE" />);
    expect(section()).toHaveAttribute("data-camera-pose", "HERO");
    expectCameraAt(NEW_YEAR_HERO_POSE);
    rerender(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    expect(section()).toHaveAttribute("data-camera-pose", "SHELL");
    expectCameraAt(NEW_YEAR_SHELL_POSE);
  });

  it("NV8 the sky follows the zone count: null → 1 (1-1), 6 → 4-6, 301 → 300; one environment set", () => {
    const { rerender } = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    expect(section()).toHaveAttribute("data-sky-zone-count", "1");
    expect(section()).toHaveAttribute("data-sky-window", "1-1");
    act(() => useWorldStore.setState({ zoneCount: 6 }));
    rerender(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    expect(section()).toHaveAttribute("data-sky-zone-count", "6");
    expect(section()).toHaveAttribute("data-sky-window", "4-6");
    act(() => useWorldStore.setState({ zoneCount: 301 }));
    expect(section()).toHaveAttribute("data-sky-zone-count", "300");
    expect(section()).toHaveAttribute("data-sky-window", "298-300");
    expect(env.assets).toHaveLength(1);
  });

  it("NV9 WORLD_EXPLORE under reduced motion renders the same markup at SHELL; the canvas has exactly one frame loop", () => {
    const plain = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />).container.innerHTML;
    cleanup();
    useDeviceStore.setState({ reducedMotion: true });
    const { container, rerender } = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    expect(container.innerHTML.replace(' data-reduced-motion="true"', "")).toBe(plain.replace(' data-reduced-motion="false"', ""));
    expect(section()).toHaveAttribute("data-camera-pose", "SHELL");
    expectCameraAt(NEW_YEAR_SHELL_POSE);
    r3f.useFrame.mockClear();
    rerender(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    expect(r3f.useFrame).toHaveBeenCalledTimes(1);
  });

  it("NV10 the followed zone comes from the world store; a zone past the count grows the sky (MFW-137)", () => {
    act(() => useWorldStore.setState({ zoneCount: 6, currentZoneId: 3 }));
    const { rerender } = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    expect(section()).toHaveAttribute("data-sky-current-zone", "3");
    expect(section()).toHaveAttribute("data-sky-window", "1-5");
    act(() => useWorldStore.setState({ currentZoneId: 9 }));
    rerender(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    expect(section()).toHaveAttribute("data-sky-zone-count", "9");
    expect(section()).toHaveAttribute("data-sky-current-zone", "9");
  });

  it("NYS-FX1 the plaza fx tap proxies exist only in WORLD_EXPLORE; the launchpads in every mode (MFW-149)", () => {
    const pads = 'mesh[name^="new-year-launchpad-tap-"]';
    const sculpture = 'mesh[name="new-year-sculpture-tap"]';
    const part = '[name="new-year-launchpads"]';
    const { container, rerender } = render(<NewYearSceneViewport mode="WORLD_EXPLORE" />);
    expect(container.querySelectorAll(pads)).toHaveLength(4);
    expect(container.querySelectorAll(sculpture)).toHaveLength(1);
    expect(container.querySelectorAll(part)).toHaveLength(1);
    rerender(<NewYearSceneViewport mode="CUSTOMIZE" />);
    expect(container.querySelectorAll(pads)).toHaveLength(0);
    expect(container.querySelectorAll(sculpture)).toHaveLength(0);
    expect(container.querySelectorAll(part)).toHaveLength(1);
  });
});
