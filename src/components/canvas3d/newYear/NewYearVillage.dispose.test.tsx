import { cleanup, render } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BufferGeometry, Material } from "three";
import { useDeviceStore } from "@/store/useDeviceStore";
import { NEW_YEAR_VILLAGE_OBJECT_NAMES as N, newYearVillageParts } from "./newYearVillageLayout";
import { NewYearVillage } from "./NewYearVillage";

vi.mock("@react-three/fiber", () => ({
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: () => {} }),
  useFrame: () => {},
}));

const made = vi.hoisted(() => ({ geometries: [] as unknown[], materials: [] as unknown[] }));
vi.mock("@/components/canvas3d/geometry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/canvas3d/geometry")>();
  return {
    ...actual,
    createInstancedPartGeometry: (...args: Parameters<typeof actual.createInstancedPartGeometry>) => {
      const g = actual.createInstancedPartGeometry(...args);
      vi.spyOn(g, "dispose");
      made.geometries.push(g);
      return g;
    },
    createInstancedPartMaterial: (...args: Parameters<typeof actual.createInstancedPartMaterial>) => {
      const m = actual.createInstancedPartMaterial(...args);
      vi.spyOn(m, "dispose");
      made.materials.push(m);
      return m;
    },
  };
});

const geos = () => made.geometries as BufferGeometry[];
const mats = () => made.materials as Material[];
const disposed = (o: { dispose: unknown }) => vi.mocked(o.dispose as () => void).mock.calls.length;

beforeEach(() => {
  made.geometries.length = 0;
  made.materials.length = 0;
  useDeviceStore.setState(useDeviceStore.getInitialState(), true);
  useDeviceStore.setState({ qualityTier: "HIGH" });
});
afterEach(() => cleanup());

describe("NewYearVillage dispose (MFW-136)", () => {
  it("NVD1 a tier drop disposes only what it replaces or unmounts; unmount disposes everything once", () => {
    const view = render(<NewYearVillage shadows />);
    expect(geos()).toHaveLength(10);
    expect(mats()).toHaveLength(10);
    const highNames = newYearVillageParts("HIGH").map((d) => d.name);
    const idx = (name: string) => highNames.indexOf(name);

    act(() => useDeviceStore.setState({ qualityTier: "LOW" }));
    view.rerender(<NewYearVillage shadows />);

    const replaced = [N.houseShells, N.pineTrunks, N.pineClumps, N.villagerBodies, N.villagerHeads, N.villagerHats].map(idx);
    geos().slice(0, 10).forEach((g, i) => expect(disposed(g), `HIGH geometry ${highNames[i]}`).toBe(replaced.includes(i) ? 1 : 0));
    const unmountedMaterials = [N.villagerBodies, N.villagerHeads, N.villagerHats].map(idx);
    mats().slice(0, 10).forEach((m, i) => expect(disposed(m), `HIGH material ${highNames[i]}`).toBe(unmountedMaterials.includes(i) ? 1 : 0));

    act(() => useDeviceStore.setState({ qualityTier: "HIGH" }));
    view.rerender(<NewYearVillage shadows />);
    view.unmount();
    for (const g of geos()) expect(disposed(g)).toBe(1);
    for (const m of mats()) expect(disposed(m)).toBe(1);
  });
});
