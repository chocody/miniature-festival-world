import { act, cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChristmasPropId, ChristmasPropLod } from "@/config/christmasPropModels.config";
import { parseOrnamentDesignGlb } from "@/core/customization/ornamentDesignGlb";
import { useDeviceStore } from "@/store/useDeviceStore";
import type { ChristmasPropAssets } from "./christmasPropAssets";
import { CHRISTMAS_VILLAGE_OBJECT_NAMES } from "./christmasVillageLayout";
import { ChristmasProps } from "./ChristmasProps";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn(), useFrame: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
  useFrame: r3f.useFrame,
}));

const hoisted = vi.hoisted(() => ({
  load: null as unknown as import("vitest").Mock,
  created: [] as import("./christmasPropAssets").ChristmasPropAssets[],
}));
vi.mock("./christmasPropAssets", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./christmasPropAssets")>();
  return {
    ...actual,
    loadChristmasProp: (...args: Parameters<typeof actual.loadChristmasProp>) => hoisted.load(...args),
    createChristmasPropAssets: (...args: Parameters<typeof actual.createChristmasPropAssets>) => {
      const a = actual.createChristmasPropAssets(...args);
      hoisted.created.push(a);
      return a;
    },
  };
});

const bufferOf = (path: string): ArrayBuffer => {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const glb = (prop: ChristmasPropId, lod: ChristmasPropLod) =>
  parseOrnamentDesignGlb(bufferOf(join(process.cwd(), "public/models/christmas", `${prop}.${lod}.glb`)));

beforeEach(() => {
  hoisted.load = vi.fn((prop: ChristmasPropId, lod: ChristmasPropLod) => Promise.resolve(glb(prop, lod)));
  hoisted.created.length = 0;
  r3f.invalidate.mockClear();
  useDeviceStore.setState(useDeviceStore.getInitialState(), true);
});
afterEach(() => cleanup());

const settle = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

describe("ChristmasProps (MFW-105)", () => {
  it("CP1 loads only once profiled and visible, at the tier's LOD", async () => {
    useDeviceStore.setState({ qualityTier: "HIGH", profiled: false });
    const view = render(<ChristmasProps visible shadows />);
    await settle();
    expect(hoisted.load).not.toHaveBeenCalled();
    act(() => useDeviceStore.setState({ profiled: true }));
    await settle();
    expect(hoisted.load.mock.calls).toEqual([
      ["snowman_01", "medium"],
      ["gift_pile_01", "medium"],
    ]);
    view.unmount();

    hoisted.load.mockClear();
    useDeviceStore.setState({ qualityTier: "LOW", profiled: true });
    render(<ChristmasProps visible shadows={false} />);
    await settle();
    expect(hoisted.load.mock.calls).toEqual([
      ["snowman_01", "low"],
      ["gift_pile_01", "low"],
    ]);
    cleanup();

    hoisted.load.mockClear();
    const hidden = render(<ChristmasProps visible={false} shadows={false} />);
    await settle();
    expect(hoisted.load).not.toHaveBeenCalled();
    hidden.rerender(<ChristmasProps visible shadows={false} />);
    await settle();
    expect(hoisted.load).toHaveBeenCalledTimes(2);
  });

  it("CP2 after the loads one instanced mesh per prop is rendered", async () => {
    useDeviceStore.setState({ qualityTier: "HIGH", profiled: true });
    const { container } = render(<ChristmasProps visible shadows />);
    await settle();
    await settle();
    const names = [...container.querySelectorAll("instancedmesh")].map((e) => e.getAttribute("name"));
    expect(names).toEqual([CHRISTMAS_VILLAGE_OBJECT_NAMES.snowmen, CHRISTMAS_VILLAGE_OBJECT_NAMES.giftPile]);
  });

  it("CP3 unmount disposes both materials (StrictMode keeps a working set)", async () => {
    useDeviceStore.setState({ qualityTier: "MEDIUM", profiled: true });
    const { unmount, container } = render(
      <StrictMode>
        <ChristmasProps visible shadows />
      </StrictMode>,
    );
    await settle();
    await settle();
    expect(container.querySelectorAll("instancedmesh")).toHaveLength(2);
    const kept = hoisted.created[hoisted.created.length - 1] as ChristmasPropAssets;
    let disposed = 0;
    for (const m of kept.listMaterials()) m.addEventListener("dispose", () => (disposed += 1));
    let geometriesDisposed = 0;
    for (const g of kept.listGeometries()) g.addEventListener("dispose", () => (geometriesDisposed += 1));
    unmount();
    expect(disposed).toBe(2);
    expect(geometriesDisposed).toBe(2);
    expect(r3f.useFrame).not.toHaveBeenCalled();
  });
});
