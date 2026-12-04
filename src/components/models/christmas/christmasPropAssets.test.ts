// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { MeshLambertMaterial, MeshStandardMaterial } from "three";
import type { ChristmasPropId, ChristmasPropLod } from "@/config/christmasPropModels.config";
import { ORNAMENT_DESIGN_BODY_MATERIAL } from "@/config/ornamentModels.config";
import { parseOrnamentDesignGlb, type OrnamentDesignMeshData } from "@/core/customization/ornamentDesignGlb";
import { christmasPropDraws, createChristmasPropAssets } from "./christmasPropAssets";

const bufferOf = (path: string): ArrayBuffer => {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const glb = (prop: ChristmasPropId, lod: ChristmasPropLod) =>
  parseOrnamentDesignGlb(bufferOf(join(process.cwd(), "public/models/christmas", `${prop}.${lod}.glb`)));

/** A load whose promises the test settles by hand. */
function manualLoad() {
  const pending: { prop: ChristmasPropId; lod: ChristmasPropLod; resolve: (d: OrnamentDesignMeshData) => void; reject: (e: Error) => void }[] =
    [];
  const load = vi.fn(
    (prop: ChristmasPropId, lod: ChristmasPropLod) =>
      new Promise<OrnamentDesignMeshData>((resolve, reject) => pending.push({ prop, lod, resolve, reject })),
  );
  const settleAll = async () => {
    for (const p of pending.splice(0)) p.resolve(glb(p.prop, p.lod));
    await Promise.resolve();
    await Promise.resolve();
  };
  return { load, pending, settleAll };
}

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe("christmas prop assets (MFW-105)", () => {
  it("PA1 two requests load once; a resolve builds the geometry, bumps the version and notifies", async () => {
    const m = manualLoad();
    const assets = createChristmasPropAssets({ loadProp: m.load });
    const listener = vi.fn();
    assets.subscribe(listener);
    assets.request("snowman_01", "medium");
    assets.request("snowman_01", "medium");
    expect(m.load).toHaveBeenCalledTimes(1);
    expect(assets.geometry("snowman_01", "medium")).toBeNull();
    expect(assets.getVersion()).toBe(0);
    await m.settleAll();
    const g = assets.geometry("snowman_01", "medium");
    expect(g).not.toBeNull();
    expect(g!.index!.count).toBe(4500);
    expect(assets.geometry("snowman_01", "medium")).toBe(g);
    expect(assets.getVersion()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(assets.listGeometries()).toEqual([g]);
    assets.dispose();
  });

  it("PA2 the standard and Lambert body materials", () => {
    const assets = createChristmasPropAssets({ loadProp: () => new Promise(() => {}) });
    const s = assets.standardMaterial;
    expect(s).toBeInstanceOf(MeshStandardMaterial);
    expect(s.color.getHexString()).toBe(ORNAMENT_DESIGN_BODY_MATERIAL.color.slice(1).toLowerCase());
    expect([s.roughness, s.metalness, s.vertexColors, s.flatShading]).toEqual([
      ORNAMENT_DESIGN_BODY_MATERIAL.roughness,
      ORNAMENT_DESIGN_BODY_MATERIAL.metalness,
      true,
      false,
    ]);
    const l = assets.lambertMaterial;
    expect(l).toBeInstanceOf(MeshLambertMaterial);
    expect(l.vertexColors).toBe(true);
    expect(l.color.getHexString()).toBe(ORNAMENT_DESIGN_BODY_MATERIAL.color.slice(1).toLowerCase());
    expect(assets.listMaterials()).toEqual([s, l]);
    assets.dispose();
  });

  it("PA3 dispose once per geometry and material; a second dispose, a later request and a late resolve do nothing", async () => {
    const m = manualLoad();
    const assets = createChristmasPropAssets({ loadProp: m.load });
    assets.request("snowman_01", "medium");
    assets.request("gift_pile_01", "medium");
    await m.settleAll();
    assets.request("snowman_01", "low"); // still pending at dispose
    const counts = new Map<object, number>();
    for (const o of [...assets.listGeometries(), ...assets.listMaterials()]) {
      counts.set(o, 0);
      o.addEventListener("dispose", () => counts.set(o, counts.get(o)! + 1));
    }
    expect(counts.size).toBe(4);
    assets.dispose();
    expect([...counts.values()]).toEqual([1, 1, 1, 1]);
    assets.dispose();
    expect([...counts.values()]).toEqual([1, 1, 1, 1]);
    m.load.mockClear();
    assets.request("gift_pile_01", "low");
    expect(m.load).not.toHaveBeenCalled();
    const listener = vi.fn();
    assets.subscribe(listener);
    await m.settleAll(); // the snowman low resolves after dispose
    expect(assets.geometry("snowman_01", "low")).toBeNull();
    expect(listener).not.toHaveBeenCalled();
    expect(assets.listGeometries()).toEqual([]);
  });

  it("PA4 a rejected load leaves null and never throws", async () => {
    const m = manualLoad();
    const assets = createChristmasPropAssets({ loadProp: m.load });
    assets.request("gift_pile_01", "medium");
    m.pending.splice(0)[0].reject(new Error("HTTP 404"));
    await flush();
    expect(assets.geometry("gift_pile_01", "medium")).toBeNull();
    expect(assets.getVersion()).toBe(0);
    expect(christmasPropDraws(assets, "HIGH", true)).toEqual([]);
    assets.dispose();
  });

  it("PA5 draws: HIGH medium standard with shadows; LOW low Lambert without shadows", async () => {
    const m = manualLoad();
    const assets = createChristmasPropAssets({ loadProp: m.load });
    for (const p of ["snowman_01", "gift_pile_01"] as const) {
      assets.request(p, "medium");
      assets.request(p, "low");
    }
    await m.settleAll();
    const high = christmasPropDraws(assets, "HIGH", true);
    expect(high.map((d) => d.prop)).toEqual(["snowman_01", "gift_pile_01"]);
    expect(high.map((d) => d.transforms.length)).toEqual([2, 1]);
    expect(high.map((d) => d.geometry)).toEqual([assets.geometry("snowman_01", "medium"), assets.geometry("gift_pile_01", "medium")]);
    for (const d of high) {
      expect(d.material).toBe(assets.standardMaterial);
      expect([d.castShadow, d.receiveShadow]).toEqual([true, true]);
    }
    expect(christmasPropDraws(assets, "HIGH", false).every((d) => !d.castShadow && !d.receiveShadow)).toBe(true);
    expect(christmasPropDraws(assets, "MEDIUM", true).every((d) => !d.castShadow && !d.receiveShadow)).toBe(true);
    const low = christmasPropDraws(assets, "LOW", true);
    expect(low.map((d) => d.geometry)).toEqual([assets.geometry("snowman_01", "low"), assets.geometry("gift_pile_01", "low")]);
    for (const d of low) {
      expect(d.material).toBe(assets.lambertMaterial);
      expect([d.castShadow, d.receiveShadow]).toEqual([false, false]);
    }
    assets.dispose();
  });

  it("PA6 LOW with only medium loaded draws medium with the Lambert material", async () => {
    const m = manualLoad();
    const assets = createChristmasPropAssets({ loadProp: m.load });
    assets.request("snowman_01", "medium");
    await m.settleAll();
    const low = christmasPropDraws(assets, "LOW", false);
    expect(low).toHaveLength(1);
    expect(low[0].geometry).toBe(assets.geometry("snowman_01", "medium"));
    expect(low[0].material).toBe(assets.lambertMaterial);
    assets.dispose();
  });
});
