import { cleanup, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrthographicCamera, type Camera } from "three";
import { CHRISTMAS_TREE_LIGHT_WAVE } from "@/config/events/christmas.lights.config";
import { CHRISTMAS_STAR_HEIGHT } from "@/config/events/christmas.scene.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ZONE_STREAM_LOAD_RADIUS } from "@/config/world.config";
import { growingTreeLayout } from "@/core/world/growingTreeLayout";
import { useDeviceStore } from "@/store/useDeviceStore";
import { ChristmasTreeLights, type ChristmasTreeLightsHandle, type TreeLightFrameTick } from "./ChristmasTreeLights";
import type { ChristmasTreeLightAssets } from "./christmasTreeLightMeshes";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn(), useFrame: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
  useFrame: r3f.useFrame,
}));
const created = vi.hoisted(() => ({ assets: [] as ChristmasTreeLightAssets[] }));
vi.mock("./christmasTreeLightMeshes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./christmasTreeLightMeshes")>();
  return {
    ...actual,
    createChristmasTreeLightAssets: (...args: Parameters<typeof actual.createChristmasTreeLightAssets>) => {
      const a = actual.createChristmasTreeLightAssets(...args);
      created.assets.push(a);
      return a;
    },
  };
});

const layoutOf = (n: number, b: number) => growingTreeLayout(CHRISTMAS_TREE, { bandCount: n, band: b }, ZONE_STREAM_LOAD_RADIUS, CHRISTMAS_STAR_HEIGHT);
const LAYOUT = layoutOf(3, 3);

beforeEach(() => {
  created.assets.length = 0;
  r3f.invalidate.mockClear();
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), qualityTier: "HIGH" }, true);
});
afterEach(() => cleanup());

function mount(getCamera?: () => Camera | null) {
  const camera = new OrthographicCamera(-4, 4, 4, -4, 1, 100);
  camera.position.set(0, LAYOUT.focusY, 20);
  camera.lookAt(0, LAYOUT.focusY, 0);
  const handleRef = createRef<ChristmasTreeLightsHandle>();
  const tickRef = createRef<TreeLightFrameTick>();
  const section = document.createElement("section");
  const props = { lightPreset: "NIGHT" as const, getCamera: getCamera ?? (() => camera), handleRef, tickRef, sectionRef: { current: section } };
  const view = render(<ChristmasTreeLights layout={LAYOUT} {...props} />);
  return { view, props, handleRef, tickRef, section };
}
const boosts = () => {
  const a = created.assets.at(-1)!;
  return Array.from(a.boost.array).slice(0, a.bulbs.count);
};

describe("ChristmasTreeLights (MFW-169)", () => {
  it("TC1 steady lights ask for no frame and own no frame callback", () => {
    const { tickRef } = mount();
    r3f.invalidate.mockClear();
    for (const t of [0, 16, 5_000]) expect(tickRef.current!(t)).toBe(false);
    expect(r3f.invalidate).not.toHaveBeenCalled();
    expect(r3f.useFrame).not.toHaveBeenCalled();
    expect(boosts().every((v) => v === 0)).toBe(true);
  });

  it("TC2 a wave asks for frames while it runs, then stops with every light back", () => {
    const { handleRef, tickRef, section } = mount();
    r3f.invalidate.mockClear();
    handleRef.current!.startWave();
    expect(r3f.invalidate).toHaveBeenCalledTimes(1);
    expect(section.dataset.treeLightWave).toBe("running");
    handleRef.current!.startWave(); // ignored while one runs
    expect(section.dataset.treeLightWaves).toBe("1");
    expect(tickRef.current!(100)).toBe(true);
    expect(tickRef.current!(100 + CHRISTMAS_TREE_LIGHT_WAVE.durationMs / 2)).toBe(true);
    expect(new Set(boosts()).size).toBeGreaterThan(3); // a moving crest, not one level
    expect(tickRef.current!(100 + CHRISTMAS_TREE_LIGHT_WAVE.durationMs)).toBe(false);
    expect(boosts().every((v) => v === 0)).toBe(true);
    expect(section.dataset.treeLightWave).toBe("idle");
    expect(tickRef.current!(100 + CHRISTMAS_TREE_LIGHT_WAVE.durationMs + 16)).toBe(false);
    handleRef.current!.startWave();
    expect(section.dataset.treeLightWaves).toBe("2");
  });

  it("TC3 reduced motion: one level for every light, then back", () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { handleRef, tickRef } = mount();
    handleRef.current!.startWave();
    for (const t of [0, CHRISTMAS_TREE_LIGHT_WAVE.staticMs - 1]) {
      expect(tickRef.current!(t)).toBe(true);
      expect([...new Set(boosts())]).toEqual([Math.fround(CHRISTMAS_TREE_LIGHT_WAVE.staticBoost)]);
    }
    expect(tickRef.current!(CHRISTMAS_TREE_LIGHT_WAVE.staticMs)).toBe(false);
    expect(boosts().every((v) => v === 0)).toBe(true);
  });

  it("TC4 no camera: no wave", () => {
    const { handleRef, section } = mount(() => null);
    handleRef.current!.startWave();
    expect(section.dataset.treeLightWaves).toBeUndefined();
  });

  it("TC5 a band or preset change keeps the assets; a tier change and the unmount dispose them and end a wave", () => {
    const { view, props, handleRef, tickRef, section } = mount();
    view.rerender(<ChristmasTreeLights layout={layoutOf(4, 4)} {...props} lightPreset="NIGHT" />);
    view.rerender(<ChristmasTreeLights layout={layoutOf(4, 3)} {...props} />);
    expect(created.assets).toHaveLength(1);
    const first = vi.fn();
    created.assets[0].bulbs.addEventListener("dispose", first);
    handleRef.current!.startWave();
    view.unmount();
    expect(first).toHaveBeenCalledTimes(1);
    expect([handleRef.current, tickRef.current, section.dataset.treeLightWave]).toEqual([null, null, "idle"]);

    const again = mount();
    const old = vi.fn();
    created.assets.at(-1)!.bulbs.addEventListener("dispose", old);
    useDeviceStore.setState({ qualityTier: "LOW" });
    again.view.rerender(<ChristmasTreeLights layout={LAYOUT} {...again.props} />);
    expect(old).toHaveBeenCalledTimes(1);
    expect(created.assets.at(-1)!.density.wireSegmentsPerSwag).toBe(4);
    expect(created.assets.at(-1)!.bulbs.count).toBeGreaterThan(0);
  });
});
