import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import type { StarAssets } from "@/components/models/newYear/starAssets";
import { LIGHT_PRESETS } from "@/config/look.config";
import type { CustomizeViewControl } from "@/core/interaction";
import { useDeviceStore } from "@/store/useDeviceStore";
import { getSceneRenderSettings } from "../sceneRenderSettings";
import { NEW_YEAR_HERO_OBJECT_NAME, NEW_YEAR_SCENE_CANVAS_LABEL, NEW_YEAR_SCENE_SECTION_LABEL } from "./newYearHero";
import { NewYearSceneViewport } from "./NewYearSceneViewport";

const r3f = vi.hoisted(() => ({ camera: null as OrthographicCamera | null }));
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
    useFrame: noop,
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

const section = () => screen.getByRole("region", { name: NEW_YEAR_SCENE_SECTION_LABEL });
const HERO = `primitive[name="${NEW_YEAR_HERO_OBJECT_NAME}"]`;

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  created.assets.length = 0;
  r3f.camera = null;
});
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

  it("NV5 unmounting disposes the star assets' geometries and materials", () => {
    const { unmount } = render(<NewYearSceneViewport mode="CUSTOMIZE" heroDesign="star_sparkle_01" />);
    expect(created.assets.length).toBeGreaterThan(0);
    const assets = created.assets[created.assets.length - 1];
    const spies = [...assets.listGeometries(), ...assets.listMaterials()].map((o) => vi.spyOn(o, "dispose"));
    expect(spies.length).toBeGreaterThan(2);
    unmount();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });
});
