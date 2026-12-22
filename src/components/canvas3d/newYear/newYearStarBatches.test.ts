// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { STAR_BATCH_CAPACITY, STAR_TWINKLE } from "@/config/events/newYear.stars.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import { skyCoordToWorld, skySlots } from "@/core/world/constellationSky";
import { collectSkyStars, skyStarSize, twinkleScale, type SkyStarPlan } from "@/core/world/skyStars";
import { createStarAssets } from "@/components/models/newYear/starAssets";
import { STAR_DESIGN_USERDATA_KEY } from "@/components/models/newYear/StarModel";
import type { PublicCreation } from "@/services/api/creationTypes";
import { loadStarGlbFromDisk } from "../../../../tests/unit/fixtures/starGlbLoader";
import {
  applyNewYearStars,
  createNewYearStarBatches,
  newYearStarBatchName,
  newYearStarDrawCalls,
  STAR_IDS_USERDATA_KEY,
  STAR_LOD_USERDATA_KEY,
  STAR_SOURCE_USERDATA_KEY,
  writeNewYearStarTwinkle,
} from "./newYearStarBatches";

const SKY = NEW_YEAR_SKY;
const SLOTS = skySlots(SKY);
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

function star(id: string, zone: number, slot: number, design: StarDesignId): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId: zone,
    appearance: { design },
    coord: { ...SLOTS[slot % SLOTS.length] },
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
}
const fullZone = (z: number) => SLOTS.map((_, i) => star(`z${z}-${i}`, z, i, STAR_DESIGN_IDS[i % 3]));
const newAssets = () => createStarAssets({ loadDesign: loadStarGlbFromDisk });
const input = (plan: SkyStarPlan, zoneCount = 6, lod: "medium" | "low" = "medium") => ({ sky: SKY, zoneCount, plan, lod });

describe("newYearStarBatches (MFW-138)", () => {
  it("WSTB1 three fallback batches of capacity 400, empty, no shadows; starIds is the creationIds array", () => {
    const assets = newAssets();
    const b = createNewYearStarBatches(assets);
    for (const d of STAR_DESIGN_IDS) {
      const m = b.meshes[d];
      expect(m.name).toBe(newYearStarBatchName(d));
      expect(m.name).toBe(`new-year-stars-${d}`);
      expect(m.instanceMatrix.count).toBe(STAR_BATCH_CAPACITY);
      expect(STAR_BATCH_CAPACITY).toBe(400);
      expect(m.count).toBe(0);
      expect(m.castShadow).toBe(false);
      expect(m.receiveShadow).toBe(false);
      expect(m.geometry).toBe(assets.fallbackGeometry);
      expect(m.material).toBe(assets.fallbackMaterial(d));
      expect(m.userData[STAR_DESIGN_USERDATA_KEY]).toBe(d);
      expect(m.userData[STAR_SOURCE_USERDATA_KEY]).toBe("fallback");
      expect(m.userData[STAR_IDS_USERDATA_KEY]).toBe(b.creationIds[d]);
      expect(b.phases[d]).toHaveLength(STAR_BATCH_CAPACITY);
    }
    applyNewYearStars(b, assets, input(collectSkyStars(SKY, [6], { 6: fullZone(6) })));
    for (const d of STAR_DESIGN_IDS) {
      expect(b.meshes[d].userData[STAR_IDS_USERDATA_KEY]).toBe(b.creationIds[d]);
      expect(b.creationIds[d].length).toBe(b.meshes[d].count);
    }
    b.dispose();
    assets.dispose();
  });

  it("WSTB2 medium: procedural designs draw their body; the classic is the fallback until its glb loads", async () => {
    const assets = newAssets();
    const b = createNewYearStarBatches(assets);
    const plan = collectSkyStars(SKY, [6], { 6: fullZone(6) });
    applyNewYearStars(b, assets, input(plan));
    for (const d of ["star_sparkle_01", "star_comet_01"] as const) {
      expect(b.meshes[d].geometry).toBe(assets.geometry(d, "medium"));
      expect(b.meshes[d].material).toBe(assets.designMaterial);
      expect(b.meshes[d].userData[STAR_SOURCE_USERDATA_KEY]).toBe("body");
      expect(b.meshes[d].userData[STAR_LOD_USERDATA_KEY]).toBe("medium");
    }
    expect(b.meshes.star_classic_01.userData[STAR_SOURCE_USERDATA_KEY]).toBe("fallback");
    expect(b.meshes.star_classic_01.geometry).toBe(assets.fallbackGeometry);
    assets.requestDesign("star_classic_01", "medium");
    await flush();
    applyNewYearStars(b, assets, input(plan));
    expect(b.meshes.star_classic_01.userData[STAR_SOURCE_USERDATA_KEY]).toBe("body");
    expect(b.meshes.star_classic_01.geometry).toBe(assets.geometry("star_classic_01", "medium"));
    expect(b.meshes.star_classic_01.geometry).not.toBeNull();
    for (const d of STAR_DESIGN_IDS) {
      expect([assets.designMaterial, assets.fallbackMaterial(d)]).toContain(b.meshes[d].material);
    }
    b.dispose();
    assets.dispose();
  });

  it("WSTB3 instances sit at skyCoordToWorld with their own rest scale; N 6 → 7 moves only y, by one row", () => {
    const assets = newAssets();
    const b = createNewYearStarBatches(assets);
    const streamed = { 6: fullZone(6), 5: fullZone(5) };
    const plan = collectSkyStars(SKY, [6, 5], streamed);
    applyNewYearStars(b, assets, input(plan, 6));
    const before = new Map<string, Float32Array>();
    for (const d of STAR_DESIGN_IDS) {
      const m = b.meshes[d].instanceMatrix.array;
      plan.byDesign[d].forEach((p, i) => {
        const o = i * 16;
        const w = skyCoordToWorld(SKY, p.coord, p.zoneId, 6);
        expect(m[o + 12]).toBeCloseTo(w.x, 6);
        expect(m[o + 13]).toBeCloseTo(w.y, 6);
        expect(m[o + 14]).toBeCloseTo(w.z, 6);
        for (const k of [0, 5, 10]) expect(m[o + k]).toBe(Math.fround(0.140625 * skyStarSize(SKY, p.zoneId, p.coord)));
        for (const k of [1, 2, 3, 4, 6, 7, 8, 9, 11]) expect(m[o + k]).toBe(0);
        expect(m[o + 15]).toBe(1);
        before.set(p.id, Float32Array.from(m.slice(o, o + 16)));
      });
    }
    applyNewYearStars(b, assets, input(plan, 7));
    for (const d of STAR_DESIGN_IDS) {
      const m = b.meshes[d].instanceMatrix.array;
      plan.byDesign[d].forEach((p, i) => {
        const o = i * 16;
        const prev = before.get(p.id)!;
        expect(m[o + 12]).toBe(prev[12]);
        expect(m[o + 14]).toBe(prev[14]);
        expect(Math.abs(m[o + 13] - (prev[13] + 5.625))).toBeLessThan(1e-5);
      });
    }
    b.dispose();
    assets.dispose();
  });

  it("WSTB4 more stars of one design than the capacity throw; ids and phases follow the plan order", () => {
    const assets = newAssets();
    const b = createNewYearStarBatches(assets);
    const one = collectSkyStars(SKY, [6], { 6: [star("c", 6, 0, "star_classic_01")] }).byDesign.star_classic_01[0];
    const tooMany: SkyStarPlan = {
      zones: [6],
      byDesign: { star_classic_01: Array.from({ length: 401 }, () => one), star_sparkle_01: [], star_comet_01: [] },
      total: 401,
    };
    expect(() => applyNewYearStars(b, assets, input(tooMany))).toThrow(RangeError);
    const plan = collectSkyStars(SKY, [6, 5], { 6: fullZone(6), 5: fullZone(5) });
    applyNewYearStars(b, assets, input(plan));
    for (const d of STAR_DESIGN_IDS) {
      expect(b.creationIds[d]).toEqual(plan.byDesign[d].map((p) => p.id));
      plan.byDesign[d].forEach((p, i) => expect(b.phases[d][i]).toBe(Math.fround(p.twinklePhase)));
    }
    b.dispose();
    assets.dispose();
  });

  it("WSTB5 each dispose() call disposes each mesh once and no asset", () => {
    const assets = newAssets();
    const b = createNewYearStarBatches(assets);
    applyNewYearStars(b, assets, input(collectSkyStars(SKY, [6], { 6: fullZone(6) })));
    const counts = STAR_DESIGN_IDS.map(() => 0);
    STAR_DESIGN_IDS.forEach((d, i) => b.meshes[d].addEventListener("dispose", () => (counts[i] += 1)));
    let assetDisposals = 0;
    for (const g of assets.listGeometries()) g.addEventListener("dispose", () => (assetDisposals += 1));
    for (const m of assets.listMaterials()) m.addEventListener("dispose", () => (assetDisposals += 1));
    b.dispose();
    expect(counts).toEqual([1, 1, 1]);
    b.dispose(); // no latch
    expect(counts).toEqual([2, 2, 2]);
    expect(assetDisposals).toBe(0);
    assets.dispose();
  });

  it("WSTB6 the twinkle writes only the scale diagonal; a re-apply restores the rest matrices exactly", () => {
    const assets = newAssets();
    const b = createNewYearStarBatches(assets);
    const plan = collectSkyStars(SKY, [6], { 6: SLOTS.map((_, i) => star(`s${i}`, 6, i, i % 2 ? "star_classic_01" : "star_sparkle_01")) });
    applyNewYearStars(b, assets, input(plan));
    const rest = Object.fromEntries(STAR_DESIGN_IDS.map((d) => [d, Float32Array.from(b.meshes[d].instanceMatrix.array)]));
    const versions = Object.fromEntries(STAR_DESIGN_IDS.map((d) => [d, b.meshes[d].instanceMatrix.version]));
    writeNewYearStarTwinkle(b, 1150, STAR_TWINKLE);
    for (const d of STAR_DESIGN_IDS) {
      const mesh = b.meshes[d];
      const m = mesh.instanceMatrix.array;
      const r = rest[d];
      for (let i = 0; i < mesh.count; i++) {
        const o = i * 16;
        const want = Math.fround(r[o] * twinkleScale(1150, b.phases[d][i], STAR_TWINKLE));
        for (let k = 0; k < 16; k++) {
          if (k === 0 || k === 5 || k === 10) expect(m[o + k]).toBe(want);
          else expect(m[o + k]).toBe(r[o + k]);
        }
      }
      for (let o = mesh.count * 16; o < m.length; o++) expect(m[o]).toBe(r[o]);
      if (mesh.count > 0) expect(mesh.instanceMatrix.version).toBeGreaterThan(versions[d]);
      else expect(mesh.instanceMatrix.version).toBe(versions[d]);
    }
    expect(b.meshes.star_comet_01.count).toBe(0);
    applyNewYearStars(b, assets, input(plan));
    for (const d of STAR_DESIGN_IDS) expect([...b.meshes[d].instanceMatrix.array]).toEqual([...rest[d]]);
    b.dispose();
    assets.dispose();
  });

  it("WSTB7 draw calls: one per design present", () => {
    expect(newYearStarDrawCalls(collectSkyStars(SKY, [6, 5], { 6: fullZone(6), 5: fullZone(5) }))).toBe(3);
    expect(newYearStarDrawCalls(collectSkyStars(SKY, [6], { 6: [star("a", 6, 0, "star_comet_01")] }))).toBe(1);
    expect(newYearStarDrawCalls(collectSkyStars(SKY, [6], {}))).toBe(0);
  });
});
