// @vitest-environment node
import { MeshLambertMaterial } from "three";
import { describe, expect, it } from "vitest";
import { ORNAMENT_BATCH_CAPACITY } from "@/config/events/christmas.ornaments.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ORNAMENT_DESIGN_IDS, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import type { PublicCreation } from "@/services/api/creationTypes";
import { slotsOfBand, treeCoordToWorld, treeTierGeometry } from "@/core/world/growingTree";
import { collectOrnamentInstances, type OrnamentInstancePlan, type TreeOrnamentPlacement } from "@/core/world/treeOrnaments";
import { createOrnamentAssets } from "@/components/models/christmas/ornamentAssets";
import { ORNAMENT_DESIGN_USERDATA_KEY } from "@/components/models/christmas/OrnamentModel";
import { loadOrnamentGlbFromDisk, readOrnamentGlb } from "../../../../tests/unit/fixtures/ornamentGlbLoader";
import {
  applyChristmasOrnaments,
  christmasOrnamentBatchName,
  christmasOrnamentDrawCalls,
  createChristmasOrnamentBatches,
  ORNAMENT_IDS_USERDATA_KEY,
  ORNAMENT_LOD_USERDATA_KEY,
  ORNAMENT_SOURCE_USERDATA_KEY,
  resolveOrnamentMarkTarget,
  writeOrnamentInstanceScale,
} from "./christmasOrnamentBatches";

const TREE = CHRISTMAS_TREE;
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

function item(id: string, band: number, slot: number, design: OrnamentDesignId): PublicCreation {
  return {
    id,
    eventId: "christmas",
    zoneId: band,
    appearance: { design },
    coord: { ...slotsOfBand(TREE, band)[slot] },
    publicWishText: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    expiresAt: "2027-01-20T00:00:00.000Z",
    displayName: null,
  };
}
const fullBand = (b: number) => slotsOfBand(TREE, b).map((_, i) => item(`b${b}-${i}`, b, i, ORNAMENT_DESIGN_IDS[i % 6]));

function applyM(m: ArrayLike<number>, o: number, v: { x: number; y: number; z: number }) {
  return {
    x: m[o] * v.x + m[o + 4] * v.y + m[o + 8] * v.z + m[o + 12],
    y: m[o + 1] * v.x + m[o + 5] * v.y + m[o + 9] * v.z + m[o + 13],
    z: m[o + 2] * v.x + m[o + 6] * v.y + m[o + 10] * v.z + m[o + 14],
  };
}

describe("christmasOrnamentBatches (MFW-104)", () => {
  it("BA1 six fallback batches before any load; the loaded medium design after a re-apply, hook on the slot", async () => {
    const assets = createOrnamentAssets({ loadDesign: loadOrnamentGlbFromDisk });
    const b = createChristmasOrnamentBatches(assets);
    for (const d of ORNAMENT_DESIGN_IDS) {
      const m = b.meshes[d];
      expect(m.geometry).toBe(assets.fallbackGeometry);
      expect(m.material).toBe(assets.fallbackMaterial(d));
      expect(m.userData[ORNAMENT_SOURCE_USERDATA_KEY]).toBe("fallback");
      expect(m.userData[ORNAMENT_DESIGN_USERDATA_KEY]).toBe(d);
      expect(m.name).toBe(christmasOrnamentBatchName(d));
      expect(m.instanceMatrix.count).toBe(ORNAMENT_BATCH_CAPACITY);
      expect(ORNAMENT_BATCH_CAPACITY).toBe(400);
      expect(m.count).toBe(0);
    }
    const plan = collectOrnamentInstances(TREE, [12], { 12: fullBand(12) });
    applyChristmasOrnaments(b, assets, { tree: TREE, bandCount: 12, plan, lod: "medium", bodyMaterial: "standard" });
    expect(b.meshes.ball_01.userData[ORNAMENT_SOURCE_USERDATA_KEY]).toBe("fallback");
    for (const d of ORNAMENT_DESIGN_IDS) assets.requestDesign(d, "medium");
    await flush();
    applyChristmasOrnaments(b, assets, { tree: TREE, bandCount: 12, plan, lod: "medium", bodyMaterial: "standard" });
    for (const d of ORNAMENT_DESIGN_IDS) {
      const m = b.meshes[d];
      expect(m.geometry).toBe(assets.design(d, "medium")?.geometry);
      expect(m.material).toBe(assets.designMaterial);
      expect(m.userData[ORNAMENT_SOURCE_USERDATA_KEY]).toBe("glb");
      expect(m.userData[ORNAMENT_LOD_USERDATA_KEY]).toBe("medium");
      expect(m.count).toBe(plan.byDesign[d].length);
      const hook = readOrnamentGlb(d, "medium").hook;
      expect(hook).not.toBeNull();
      const first = plan.byDesign[d][0];
      const slot = slotsOfBand(TREE, 12)[fullBand(12).findIndex((x) => x.id === first.id)];
      const got = applyM(m.instanceMatrix.array, 0, hook!);
      const want = treeCoordToWorld(TREE, slot, 12);
      expect(Math.abs(got.x - want.x)).toBeLessThan(1e-5);
      expect(Math.abs(got.y - want.y)).toBeLessThan(1e-5);
      expect(Math.abs(got.z - want.z)).toBeLessThan(1e-5);
    }
    b.dispose();
    assets.dispose();
  });

  it("BA2 no ornament shadows; each dispose() call disposes each mesh once and no asset geometry or material", () => {
    const assets = createOrnamentAssets({ loadDesign: loadOrnamentGlbFromDisk });
    const b = createChristmasOrnamentBatches(assets);
    for (const d of ORNAMENT_DESIGN_IDS) {
      expect(b.meshes[d].castShadow).toBe(false);
      expect(b.meshes[d].receiveShadow).toBe(false);
    }
    const meshCounts = ORNAMENT_DESIGN_IDS.map(() => 0);
    ORNAMENT_DESIGN_IDS.forEach((d, i) => b.meshes[d].addEventListener("dispose", () => (meshCounts[i] += 1)));
    let assetDisposals = 0;
    for (const g of assets.listGeometries()) g.addEventListener("dispose", () => (assetDisposals += 1));
    for (const m of assets.listMaterials()) m.addEventListener("dispose", () => (assetDisposals += 1));
    let lambert = 0;
    b.lambertBodyMaterial.addEventListener("dispose", () => (lambert += 1));
    b.dispose();
    expect(meshCounts).toEqual([1, 1, 1, 1, 1, 1]);
    expect(lambert).toBe(1);
    b.dispose(); // no latch: a second call disposes again
    expect(meshCounts).toEqual([2, 2, 2, 2, 2, 2]);
    expect(lambert).toBe(2);
    expect(assetDisposals).toBe(0);
    assets.dispose();
  });

  it("BA3 more instances than the capacity throw; creationIds follow the plan order", () => {
    const assets = createOrnamentAssets({ loadDesign: loadOrnamentGlbFromDisk });
    const b = createChristmasOrnamentBatches(assets);
    const p: TreeOrnamentPlacement = collectOrnamentInstances(TREE, [12], { 12: fullBand(12) }).byDesign.ball_01[0];
    const empty = Object.fromEntries(ORNAMENT_DESIGN_IDS.map((d) => [d, []])) as unknown as OrnamentInstancePlan["byDesign"];
    const tooMany: OrnamentInstancePlan = {
      bands: [12],
      byDesign: { ...empty, ball_01: Array.from({ length: ORNAMENT_BATCH_CAPACITY + 1 }, () => p) },
      total: ORNAMENT_BATCH_CAPACITY + 1,
    };
    expect(() => applyChristmasOrnaments(b, assets, { tree: TREE, bandCount: 12, plan: tooMany, lod: "medium", bodyMaterial: "standard" })).toThrow(RangeError);
    const atCap: OrnamentInstancePlan = { ...tooMany, byDesign: { ...empty, ball_01: tooMany.byDesign.ball_01.slice(1) } };
    applyChristmasOrnaments(b, assets, { tree: TREE, bandCount: 12, plan: atCap, lod: "medium", bodyMaterial: "standard" });
    expect(b.meshes.ball_01.count).toBe(ORNAMENT_BATCH_CAPACITY);

    const plan = collectOrnamentInstances(TREE, [12, 11], { 12: fullBand(12), 11: fullBand(11) });
    applyChristmasOrnaments(b, assets, { tree: TREE, bandCount: 12, plan, lod: "medium", bodyMaterial: "standard" });
    for (const d of ORNAMENT_DESIGN_IDS) {
      expect(b.creationIds[d]).toEqual(plan.byDesign[d].map((x) => x.id));
      expect(b.creationIds[d]).toHaveLength(b.meshes[d].count);
    }
    expect(b.creationIds.ball_01[0]).toBe("b12-0");
    expect(b.creationIds.ball_01.at(-1)!.startsWith("b11-")).toBe(true);
    expect(christmasOrnamentDrawCalls(plan)).toBe(6);
    b.dispose();
    assets.dispose();
  });

  it("BA4 bodyMaterial lambert draws the loaded designs with the batch set's Lambert vertex-colour material; fallbacks keep their tint", async () => {
    const assets = createOrnamentAssets({ loadDesign: loadOrnamentGlbFromDisk });
    const b = createChristmasOrnamentBatches(assets);
    expect(b.lambertBodyMaterial).toBeInstanceOf(MeshLambertMaterial);
    expect(b.lambertBodyMaterial.vertexColors).toBe(true);
    expect(b.lambertBodyMaterial.color.getHexString()).toBe(assets.designMaterial.color.getHexString());
    const plan = collectOrnamentInstances(TREE, [12], { 12: fullBand(12) });
    assets.requestDesign("ball_01", "low");
    await flush();
    applyChristmasOrnaments(b, assets, { tree: TREE, bandCount: 12, plan, lod: "low", bodyMaterial: "lambert" });
    expect(b.meshes.ball_01.material).toBe(b.lambertBodyMaterial);
    expect(b.meshes.ball_01.userData[ORNAMENT_SOURCE_USERDATA_KEY]).toBe("glb");
    expect(b.meshes.bell_01.material).toBe(assets.fallbackMaterial("bell_01")); // not loaded yet
    applyChristmasOrnaments(b, assets, { tree: TREE, bandCount: 12, plan, lod: "low", bodyMaterial: "standard" });
    expect(b.meshes.ball_01.material).toBe(assets.designMaterial);
    b.dispose();
    assets.dispose();
  });

  it("OB1 MFW-112: each batch's userData ids are the same array object as creationIds[d] before and after an apply", () => {
    const assets = createOrnamentAssets({ loadDesign: loadOrnamentGlbFromDisk });
    const b = createChristmasOrnamentBatches(assets);
    const before = ORNAMENT_DESIGN_IDS.map((d) => b.meshes[d].userData[ORNAMENT_IDS_USERDATA_KEY]);
    ORNAMENT_DESIGN_IDS.forEach((d, i) => expect(before[i]).toBe(b.creationIds[d]));
    const plan = collectOrnamentInstances(TREE, [12], { 12: fullBand(12) });
    applyChristmasOrnaments(b, assets, { tree: TREE, bandCount: 12, plan, lod: "medium", bodyMaterial: "standard" });
    ORNAMENT_DESIGN_IDS.forEach((d, i) => {
      expect(b.meshes[d].userData[ORNAMENT_IDS_USERDATA_KEY]).toBe(before[i]);
      expect(b.meshes[d].userData[ORNAMENT_IDS_USERDATA_KEY]).toEqual(plan.byDesign[d].map((x) => x.id));
    });
  });

  it("OB2 MFW-111: writeOrnamentInstanceScale scales one instance about its hook; factor 1 restores the applied floats", async () => {
    const assets = createOrnamentAssets({ loadDesign: loadOrnamentGlbFromDisk });
    const b = createChristmasOrnamentBatches(assets);
    assets.requestDesign("ball_01", "medium");
    await flush();
    const plan = collectOrnamentInstances(TREE, [12], { 12: fullBand(12) });
    const input = { tree: TREE, bandCount: 12, plan, lod: "medium", bodyMaterial: "standard" } as const;
    applyChristmasOrnaments(b, assets, input);
    const id = plan.byDesign.ball_01[1].id;
    const t = resolveOrnamentMarkTarget(assets, input, id)!;
    expect(t).not.toBeNull();
    expect(t.design).toBe("ball_01");
    expect(t.index).toBe(1);
    expect(t.hook).toEqual(assets.design("ball_01", "medium")!.hook);
    expect(t.tierBaseY).toBe(treeTierGeometry(TREE, t.placement.tierId, 12).baseY);
    const mesh = b.meshes.ball_01;
    const arr = mesh.instanceMatrix.array;
    const applied = Array.from(arr.slice(0, mesh.count * 16));
    const o = t.index * 16;
    const colLen = () => Math.hypot(arr[o], arr[o + 1], arr[o + 2]);
    const slot = { x: t.placement.x, y: t.tierBaseY + t.placement.yAboveTierBase, z: t.placement.z };
    const len1 = colLen();
    const v0 = mesh.instanceMatrix.version;
    writeOrnamentInstanceScale(b, t, 1.2);
    expect(mesh.instanceMatrix.version).toBeGreaterThan(v0);
    expect(Math.abs(colLen() / len1 - 1.2)).toBeLessThan(1e-6);
    for (const factor of [1.2, 1]) {
      writeOrnamentInstanceScale(b, t, factor);
      const hook = applyM(arr, o, t.hook);
      // Float32 storage: the tolerance is the buffer's precision at the slot's magnitude.
      expect(Math.abs(hook.x - slot.x)).toBeLessThan(1e-5);
      expect(Math.abs(hook.y - slot.y)).toBeLessThan(1e-5);
      expect(Math.abs(hook.z - slot.z)).toBeLessThan(1e-5);
    }
    writeOrnamentInstanceScale(b, t, 1.2);
    const after = Array.from(arr.slice(0, mesh.count * 16));
    for (let i = 0; i < after.length; i++) if (i < o || i >= o + 16) expect(after[i]).toBe(applied[i]);
    writeOrnamentInstanceScale(b, t, 1);
    expect(Array.from(arr.slice(0, mesh.count * 16))).toEqual(applied);
    b.dispose();
    assets.dispose();
  });

  it("OB3 MFW-111: an unknown id resolves to null; an index past the mesh count writes nothing", () => {
    const assets = createOrnamentAssets({ loadDesign: loadOrnamentGlbFromDisk });
    const b = createChristmasOrnamentBatches(assets);
    const plan = collectOrnamentInstances(TREE, [12], { 12: fullBand(12) });
    const input = { tree: TREE, bandCount: 12, plan, lod: "medium", bodyMaterial: "standard" } as const;
    applyChristmasOrnaments(b, assets, input);
    expect(resolveOrnamentMarkTarget(assets, input, "unknown")).toBeNull();
    const t = resolveOrnamentMarkTarget(assets, input, plan.byDesign.ball_01[0].id)!;
    const mesh = b.meshes.ball_01;
    const before = Array.from(mesh.instanceMatrix.array);
    const v0 = mesh.instanceMatrix.version;
    expect(() => writeOrnamentInstanceScale(b, { ...t, index: mesh.count }, 1.2)).not.toThrow();
    expect(mesh.instanceMatrix.version).toBe(v0);
    expect(Array.from(mesh.instanceMatrix.array)).toEqual(before);
    b.dispose();
    assets.dispose();
  });
});
