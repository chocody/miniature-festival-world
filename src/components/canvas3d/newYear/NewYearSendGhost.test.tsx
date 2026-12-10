import { act, cleanup, render } from "@testing-library/react";
import { Mesh, type Material } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StarAssets } from "@/components/models/newYear/starAssets";
import type { StarDesignLoad } from "@/components/models/newYear/starDesignLoader";
import { NEW_YEAR_SEND_GHOST_NAME, SEND_GHOST_USERDATA_KEY } from "@/config/events/newYear.send.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_STAR_TIERS, SKY_STAR_WORLD_SCALE } from "@/config/events/newYear.stars.config";
import { skyCoordToWorld, skySlots } from "@/core/world/constellationSky";
import { skyGhostKey, type SkyGhost } from "@/core/world/skySend";
import { useDeviceStore } from "@/store/useDeviceStore";
import { loadStarGlbFromDisk } from "../../../../tests/unit/fixtures/starGlbLoader";
import { STAR_SOURCE_USERDATA_KEY } from "./newYearStarBatches";
import { NewYearSendGhost } from "./NewYearSendGhost";

const r3f = vi.hoisted(() => ({ invalidate: vi.fn(), useFrame: vi.fn() }));
vi.mock("@react-three/fiber", () => ({
  useFrame: r3f.useFrame,
  useThree: (selector: (state: { invalidate: () => void }) => unknown) => selector({ invalidate: r3f.invalidate }),
}));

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
const lastAssets = () => created.assets[created.assets.length - 1];

const S = skySlots(NEW_YEAR_SKY);
const GHOST: SkyGhost = { zone: 6, slot: S[11] };
const never: StarDesignLoad = () => new Promise(() => {});
const flush = () => act(async () => {});

beforeEach(() => {
  created.assets.length = 0;
  useDeviceStore.setState({ ...useDeviceStore.getInitialState(), profiled: true, qualityTier: "HIGH" }, true);
  r3f.invalidate.mockClear();
  r3f.useFrame.mockClear();
});
afterEach(cleanup);

function mount(props: { ghost?: SkyGhost | null; zoneCount?: number; load?: StarDesignLoad } = {}) {
  const mesh = new Mesh();
  const load = props.load ?? vi.fn<StarDesignLoad>(never);
  const ui = (ghost: SkyGhost | null, zoneCount: number) => (
    <NewYearSendGhost design="star_classic_01" ghost={ghost} zoneCount={zoneCount} loadDesign={load} mesh={mesh} />
  );
  const utils = render(ui(props.ghost === undefined ? GHOST : props.ghost, props.zoneCount ?? 6));
  return { ...utils, mesh, load, ui };
}

function expectPosed(mesh: Mesh) {
  const p = skyCoordToWorld(NEW_YEAR_SKY, S[11], 6, 6);
  expect(mesh.visible).toBe(true);
  expect(Math.abs(mesh.position.x - p.x)).toBeLessThan(1e-9);
  expect(Math.abs(mesh.position.y - p.y)).toBeLessThan(1e-9);
  expect(Math.abs(mesh.position.z - p.z)).toBeLessThan(1e-9);
  expect(mesh.scale.toArray()).toEqual([SKY_STAR_WORLD_SCALE, SKY_STAR_WORLD_SCALE, SKY_STAR_WORLD_SCALE]);
  expect(mesh.rotation.toArray().slice(0, 3)).toEqual([0, 0, 0]);
  expect(mesh.userData[SEND_GHOST_USERDATA_KEY]).toBe(skyGhostKey(GHOST));
  expect(mesh.name).toBe(NEW_YEAR_SEND_GHOST_NAME);
  expect(mesh.castShadow).toBe(false);
  expect(mesh.receiveShadow).toBe(false);
}

describe("NewYearSendGhost (MFW-141)", () => {
  it("SG1 a ghost in a drawn zone is visible at skyCoordToWorld, rest scale; a null ghost or zone 7 of 6 is hidden", async () => {
    const { mesh, container, rerender, ui } = mount();
    await flush();
    expect(container.querySelectorAll(`primitive[name="${NEW_YEAR_SEND_GHOST_NAME}"]`)).toHaveLength(1);
    expectPosed(mesh);
    expect(r3f.invalidate).toHaveBeenCalled();
    rerender(ui(null, 6));
    expect(mesh.visible).toBe(false);
    expect(mesh.userData[SEND_GHOST_USERDATA_KEY]).toBe("");
    rerender(ui({ zone: 7, slot: S[11] }, 6));
    expect(mesh.visible).toBe(false);
    expect(mesh.userData[SEND_GHOST_USERDATA_KEY]).toBe("");
  });

  it("SG2 the classic loads at the tier LOD (HIGH and LOW)", async () => {
    const high = mount();
    await flush();
    expect(high.load).toHaveBeenCalledWith("star_classic_01", NEW_YEAR_STAR_TIERS.HIGH.lod);
    high.unmount();
    useDeviceStore.setState({ qualityTier: "LOW" });
    const low = mount();
    await flush();
    expect(low.load).toHaveBeenCalledWith("star_classic_01", NEW_YEAR_STAR_TIERS.LOW.lod);
  });

  it("SG3 the fallback sphere before the load; the design body and material after it", async () => {
    let resolveLoad: () => void = () => {};
    const load = vi.fn<StarDesignLoad>(
      (design, lod) =>
        new Promise((resolve, reject) => {
          resolveLoad = () => void loadStarGlbFromDisk(design, lod).then(resolve, reject);
        }),
    );
    const { mesh } = mount({ load });
    await flush();
    expect(mesh.userData[STAR_SOURCE_USERDATA_KEY]).toBe("fallback");
    expect(mesh.geometry).toBe(lastAssets().fallbackGeometry);
    expect(mesh.material).toBe(lastAssets().fallbackMaterial("star_classic_01"));
    resolveLoad();
    await flush();
    await flush();
    expect(mesh.userData[STAR_SOURCE_USERDATA_KEY]).toBe("body");
    expect(mesh.material).toBe(lastAssets().designMaterial);
    expect(mesh.geometry).toBe(lastAssets().geometry("star_classic_01", NEW_YEAR_STAR_TIERS.HIGH.lod));
  });

  it("SG4 reduced motion: the same static pose, and no frame hook at all", async () => {
    useDeviceStore.setState({ reducedMotion: true });
    const { mesh } = mount();
    await flush();
    expectPosed(mesh);
    expect(r3f.useFrame).not.toHaveBeenCalled();
  });

  it("SG5 unmount disposes the fallback material (the provider owns it)", async () => {
    const { mesh, unmount } = mount();
    await flush();
    const material = mesh.material as Material;
    expect(material).toBe(lastAssets().fallbackMaterial("star_classic_01"));
    const dispose = vi.spyOn(material, "dispose");
    unmount();
    expect(dispose).toHaveBeenCalled();
  });
});
