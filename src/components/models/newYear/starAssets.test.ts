// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { MeshStandardMaterial } from "three";
import { STAR_DESIGN_IDS } from "@/config/starDesigns.config";
import { buildStarDesignMeshData } from "@/core/customization/starMeshData";
import { createStarAssets } from "./starAssets";
import type { StarDesignLoad } from "./starDesignLoader";

const triangle = () => ({
  positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0]),
  normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  colors: new Uint8Array(12).fill(200),
  indices: Uint16Array.from([0, 1, 2]),
});
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe("createStarAssets (MFW-140)", () => {
  it("SA1 a procedural geometry is built once per (design, LOD) and cached", () => {
    const buildProcedural = vi.fn(buildStarDesignMeshData);
    const assets = createStarAssets({ buildProcedural });
    const a = assets.geometry("star_sparkle_01", "full");
    expect(a).not.toBeNull();
    expect(assets.geometry("star_sparkle_01", "full")).toBe(a);
    expect(buildProcedural).toHaveBeenCalledTimes(1);
    expect(assets.geometry("star_sparkle_01", "low")).not.toBe(a);
    expect(buildProcedural).toHaveBeenCalledTimes(2);
    assets.dispose();
  });

  it("SA2 the classic is null until its load resolves, then cached with one notification; a failed load leaves null", async () => {
    const loadDesign = vi.fn<StarDesignLoad>(() => Promise.resolve(triangle()));
    const assets = createStarAssets({ loadDesign });
    const listener = vi.fn();
    assets.subscribe(listener);
    expect(assets.geometry("star_classic_01", "full")).toBeNull();
    const v = assets.getVersion();
    assets.requestDesign("star_classic_01", "full");
    await flush();
    const g = assets.geometry("star_classic_01", "full");
    expect(g).not.toBeNull();
    expect(assets.geometry("star_classic_01", "full")).toBe(g);
    expect(assets.getVersion()).toBe(v + 1);
    expect(listener).toHaveBeenCalledTimes(1);
    assets.dispose();

    const failing = createStarAssets({ loadDesign: () => Promise.reject(new Error("x")) });
    failing.requestDesign("star_classic_01", "full");
    await flush();
    expect(failing.geometry("star_classic_01", "full")).toBeNull();
    failing.dispose();
  });

  it("SA3 requestDesign is idempotent and a no-op for a procedural design", () => {
    const loadDesign = vi.fn<StarDesignLoad>(() => new Promise(() => {}));
    const assets = createStarAssets({ loadDesign });
    assets.requestDesign("star_classic_01", "full");
    assets.requestDesign("star_classic_01", "full");
    assets.requestDesign("star_sparkle_01", "full");
    assets.requestDesign("star_comet_01", "full");
    expect(loadDesign).toHaveBeenCalledTimes(1);
    assets.dispose();
  });

  it("SA4 dispose disposes every geometry and material once, is idempotent and stops building", async () => {
    const assets = createStarAssets({ loadDesign: () => Promise.resolve(triangle()) });
    assets.geometry("star_sparkle_01", "full");
    assets.geometry("star_comet_01", "full");
    assets.requestDesign("star_classic_01", "full");
    await flush();
    const geometries = assets.listGeometries();
    const materials = assets.listMaterials();
    expect(geometries).toHaveLength(4);
    const spies = [...geometries, ...materials].map((o) => vi.spyOn(o, "dispose"));
    assets.dispose();
    assets.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    const build = vi.fn(buildStarDesignMeshData);
    expect(assets.geometry("star_sparkle_01", "medium")).toBeNull();
    expect(build).not.toHaveBeenCalled();
    expect(assets.listGeometries()).toHaveLength(1);
  });

  it("SA5 one vertex-colour design material and a fallback material per design", () => {
    const assets = createStarAssets();
    expect(assets.designMaterial.vertexColors).toBe(true);
    expect(assets.listMaterials().filter((m) => m === assets.designMaterial)).toHaveLength(1);
    for (const id of STAR_DESIGN_IDS) expect(assets.fallbackMaterial(id).vertexColors).toBe(false);
    assets.dispose();
  });

  it("SA6 the glow (MFW-178) changes uniforms only: brighter colour and an emissive on every material; without it nothing changes", () => {
    const plain = createStarAssets();
    const glow = createStarAssets({ glow: { brightness: 1.5, emissive: "#ff8000", emissiveIntensity: 0.25 } });
    const [a, b] = [plain.listMaterials(), glow.listMaterials()] as unknown as [MeshStandardMaterial[], MeshStandardMaterial[]];
    expect(b).toHaveLength(a.length);
    b.forEach((m, i) => {
      expect(a[i].emissive.getHex()).toBe(0);
      expect(m.color.r).toBeCloseTo(a[i].color.r * 1.5, 6);
      expect(m.emissive.getHexString()).toBe("ff8000");
      expect(m.emissiveIntensity).toBe(0.25);
      expect(m.customProgramCacheKey()).toBe(a[i].customProgramCacheKey());
      expect(m.defines).toEqual(a[i].defines);
    });
    plain.dispose();
    glow.dispose();
  });
});
