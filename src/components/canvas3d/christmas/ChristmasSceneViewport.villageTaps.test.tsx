import { cleanup, render } from "@testing-library/react";
import { Children, isValidElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrthographicCamera } from "three";
import type { InteractionMode } from "@/core/interaction";
import { useDeviceStore } from "@/store/useDeviceStore";
import { INITIAL_WORLD_STATE, useWorldStore } from "@/store/useWorldStore";
import type { SceneEffectsHandle } from "../effects/SceneEffects";
import type { ChristmasVillageTapsControl } from "./ChristmasVillageTaps";
import { ChristmasTreeLights, type ChristmasTreeLightsProps } from "./ChristmasTreeLights";
import type { ChristmasPlazaTapHandlers } from "./plazaTaps";
import type { ChristmasOrnamentMarkProps } from "./ornamentMark";
import { ChristmasSceneViewport } from "./ChristmasSceneViewport";

/*
 * MFW-114: the viewport wires the village taps (plaza handlers in WORLD_EXPLORE only, the pine meshes, the tick on the rig frame and
 * the gimmick record on the section). The r3f / spring / pagination / loader mocks are copied from
 * ChristmasSceneViewport.findMy.test.tsx; TreeCameraRig, ChristmasTreeScene and the ChristmasVillageTaps component are recorded.
 */

vi.mock("@react-three/fiber", async () => {
  const React = await import("react");
  const THREE = await import("three");
  const noop = () => {};
  function Canvas(props: {
    children?: React.ReactNode;
    "aria-label"?: string;
    onCreated?: (state: { camera: OrthographicCamera; invalidate: () => void }) => void;
  }) {
    const [camera] = React.useState(() => new THREE.OrthographicCamera());
    const { onCreated } = props;
    React.useEffect(() => {
      onCreated?.({ camera, invalidate: noop });
    }, [camera, onCreated]);
    return React.createElement("div", { "data-testid": "r3f-canvas", "aria-label": props["aria-label"] }, props.children);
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

const spring = vi.hoisted(() => ({
  springs: { yawRad: { get: () => 0 }, depth: { get: () => 0 } },
  api: { set: () => {}, start: () => {}, stop: () => {} },
}));
vi.mock("@react-spring/three", () => ({ useSpring: () => [spring.springs, spring.api] }));

const rec = vi.hoisted(() => ({
  onFrame: null as null | ((nowMs: number, flying: boolean) => boolean),
  tree: null as null | { plazaTaps?: ChristmasPlazaTapHandlers; pineMeshes?: unknown; ornamentMark?: ChristmasOrnamentMarkProps; children?: ReactNode },
  control: null as null | ChristmasVillageTapsControl,
}));
vi.mock("./TreeCameraRig", () => ({
  TreeCameraRig: (p: { onFrame?: (nowMs: number, flying: boolean) => boolean }) => {
    rec.onFrame = p.onFrame ?? null;
    return null;
  },
}));
vi.mock("./ChristmasTreeScene", () => ({
  ChristmasTreeScene: (p: { plazaTaps?: ChristmasPlazaTapHandlers; pineMeshes?: unknown; ornamentMark?: ChristmasOrnamentMarkProps }) => {
    rec.tree = p;
    return null;
  },
}));
vi.mock("./ChristmasVillageTaps", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./ChristmasVillageTaps")>();
  return {
    ...actual,
    ChristmasVillageTaps: (p: { control: ChristmasVillageTapsControl }) => {
      rec.control = p.control;
      return null;
    },
  };
});

beforeEach(() => {
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, webglAvailable: true, qualityTier: "HIGH" }, true);
  useWorldStore.setState({ ...INITIAL_WORLD_STATE }, true);
  pagination.registerTravelDriver.mockReset();
  pagination.registerTravelDriver.mockImplementation(() => pagination.unregisterTravel);
  rec.onFrame = null;
  rec.tree = null;
  rec.control = null;
});
afterEach(() => cleanup());

const mount = (mode: InteractionMode) => render(<ChristmasSceneViewport mode={mode} />);

describe("ChristmasSceneViewport village taps (MFW-114)", () => {
  it("VV1 plaza taps only in WORLD_EXPLORE; the pine meshes in every mode", () => {
    const view = mount("WORLD_EXPLORE");
    expect(rec.tree!.plazaTaps).toBeDefined();
    expect(rec.control!.enabled).toBe(true);
    expect(rec.tree!.pineMeshes).toBe(rec.control!.pineMeshes);
    for (const mode of ["RITUAL_RELEASE", "CUSTOMIZE"] as const) {
      view.rerender(<ChristmasSceneViewport mode={mode} />);
      expect(rec.tree!.plazaTaps).toBeUndefined();
      expect(rec.control!.enabled).toBe(false);
      expect(rec.tree!.pineMeshes).toBe(rec.control!.pineMeshes);
    }
  });

  it("VV2 the rig frame calls the village tick and the ornament tick, both always", () => {
    mount("WORLD_EXPLORE");
    const village = vi.fn(() => true);
    rec.control!.tickRef.current = village;
    expect(rec.onFrame!(0, false)).toBe(true);
    expect(village).toHaveBeenCalledTimes(1);

    village.mockReturnValue(false);
    expect(rec.onFrame!(0, false)).toBe(false); // no mark, nothing running

    village.mockReturnValue(true);
    const ornament = vi.fn(() => false);
    rec.tree!.ornamentMark!.tickRef.current = ornament;
    expect(rec.onFrame!(16, true)).toBe(true);
    expect(ornament).toHaveBeenCalledTimes(1);
    expect(ornament).toHaveBeenCalledWith(16, true);
    expect(village).toHaveBeenCalledTimes(3);
  });

  it("VV3 a reaction records the gimmick on the section", () => {
    const { container } = mount("WORLD_EXPLORE");
    rec.control!.effectsRef.current = { react: () => "house-lights" } as unknown as SceneEffectsHandle;
    rec.control!.onTapped("house", 0, null);
    rec.control!.onTapped("house", 0, null);
    const section = container.querySelector("[data-christmas-scene]")!;
    expect(section.getAttribute("data-last-gimmick")).toBe("house-lights");
    expect(section.getAttribute("data-gimmick-count")).toBe("2");
  });

  it("VV4 MFW-169: the lights are in the rise group; a tree tap sends the wave in WORLD_EXPLORE only; their tick rides the rig frame", () => {
    const view = mount("WORLD_EXPLORE");
    const lights = () => {
      const found = Children.toArray(rec.tree!.children).find((c) => isValidElement(c) && c.type === ChristmasTreeLights);
      return (found as { props: ChristmasTreeLightsProps }).props;
    };
    const startWave = vi.fn();
    lights().handleRef.current = { startWave, setFar: vi.fn() };
    rec.tree!.plazaTaps!.onTreeBodyClick({ delta: 0, stopPropagation: () => {} });
    expect(startWave).toHaveBeenCalledTimes(1);

    const tick = vi.fn(() => true);
    lights().tickRef.current = tick;
    expect(rec.onFrame!(32, false)).toBe(true);
    expect(tick).toHaveBeenCalledWith(32);
    tick.mockReturnValue(false);
    expect(rec.onFrame!(48, false)).toBe(false);

    view.rerender(<ChristmasSceneViewport mode="RITUAL_RELEASE" />);
    expect(rec.tree!.plazaTaps).toBeUndefined(); // hang mode: no handler, so no wave
    expect(lights().handleRef.current).toMatchObject({ startWave }); // the lights stay
  });
});
