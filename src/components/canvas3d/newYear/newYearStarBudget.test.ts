// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_STAR_TIERS, STAR_BATCH_CAPACITY } from "@/config/events/newYear.stars.config";
import {
  HIGH_RIVER_KRATHONG_ZONE_MAX_TRIANGLES,
  NEW_YEAR_STAR_RENDER_BUDGETS,
  QUALITY_TIERS,
  type QualityTier,
} from "@/config/performance.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import { starDesignSource } from "@/config/starModels.config";
import { ZONE_ITEM_CAP } from "@/config/world.config";
import { buildStarDesignMeshData } from "@/core/customization/starMeshData";
import { skySlots, skyZoneCapacity } from "@/core/world/constellationSky";
import { collectSkyStars, skyStarZones, zoneStarPlacements } from "@/core/world/skyStars";
import { createStarAssets } from "@/components/models/newYear/starAssets";
import type { PublicCreation } from "@/services/api/creationTypes";
import { readStarGlb } from "../../../../tests/unit/fixtures/starGlbLoader";
import { newYearStarDrawCalls } from "./newYearStarBatches";

/* MFW-138 budgets (invariant E, AC 1): ≤ 80 stars per zone, ≤ renderedZoneMax zones (≤ 5 × 80 in total), triangle guards, ≤ 3 draw calls. */
const SKY = NEW_YEAR_SKY;
const SLOTS = skySlots(SKY);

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
/** `n` stars in zone `z` (slots wrap past 64 so a zone can exceed the cap), designs cycling. */
const zoneOf = (z: number, n: number) => Array.from({ length: n }, (_, i) => star(`z${z}-${i}`, z, i, STAR_DESIGN_IDS[i % 3]));

function fallbackTriangles(): number {
  const assets = createStarAssets({ loadDesign: () => new Promise(() => {}) });
  const index = assets.fallbackGeometry.getIndex();
  const n = (index ? index.count : assets.fallbackGeometry.getAttribute("position").count) / 3;
  assets.dispose();
  return n;
}

function designTriangles(d: StarDesignId, tier: QualityTier): number {
  const lod = NEW_YEAR_STAR_TIERS[tier].lod;
  const data = starDesignSource(d).kind === "glb" ? readStarGlb(d, lod) : buildStarDesignMeshData(d, lod);
  return data.indices.length / 3;
}

/** Worst mounted star triangles on a tier: every slot of every star zone filled with the heaviest drawn geometry. */
function worstTriangles(tier: QualityTier): number {
  const perStar = Math.max(...STAR_DESIGN_IDS.map((d) => designTriangles(d, tier)), fallbackTriangles());
  return NEW_YEAR_STAR_TIERS[tier].renderedZoneMax * ZONE_ITEM_CAP * perStar;
}

describe("new year star budgets (MFW-138)", () => {
  it("WSTG1 at most ZONE_ITEM_CAP stars per zone; a zone holds at most ZONE_ITEM_CAP slots", () => {
    expect(zoneStarPlacements(SKY, 2, zoneOf(2, 100))).toHaveLength(ZONE_ITEM_CAP);
    expect(ZONE_ITEM_CAP).toBe(80);
    expect(skyZoneCapacity(SKY)).toBeLessThanOrEqual(ZONE_ITEM_CAP);
  });

  it("WSTG2 star zones ≤ renderedZoneMax (worst 5 / 5 / 1); five zones of 100 items → 400 stars ≤ the batch capacity", () => {
    const worst: Record<QualityTier, number> = { HIGH: 0, MEDIUM: 0, LOW: 0 };
    for (const n of [...Array.from({ length: 12 }, (_, i) => i + 1), 50, 300]) {
      for (const b of new Set([1, Math.ceil(n / 2), n])) {
        for (const t of QUALITY_TIERS) {
          const len = skyStarZones({ zoneCount: n, zone: b }, NEW_YEAR_STAR_TIERS[t].renderedZoneMax).length;
          expect(len).toBeLessThanOrEqual(NEW_YEAR_STAR_TIERS[t].renderedZoneMax);
          worst[t] = Math.max(worst[t], len);
        }
      }
    }
    expect(worst).toEqual({ HIGH: 5, MEDIUM: 5, LOW: 1 });
    const zones = skyStarZones({ zoneCount: 6, zone: 3 }, NEW_YEAR_STAR_TIERS.HIGH.renderedZoneMax);
    const plan = collectSkyStars(SKY, zones, Object.fromEntries(zones.map((z) => [z, zoneOf(z, 100)])));
    expect(plan.total).toBe(400);
    expect(plan.total).toBeLessThanOrEqual(STAR_BATCH_CAPACITY);
    for (const d of STAR_DESIGN_IDS) expect(plan.byDesign[d].length).toBeLessThanOrEqual(STAR_BATCH_CAPACITY);
  });

  it("WSTG3 worst mounted star triangles fit the budgets (160 000 / 160 000 / 8 000) and the HIGH zone guard", () => {
    expect(fallbackTriangles()).toBe(80);
    const worst = QUALITY_TIERS.map((t) => worstTriangles(t));
    QUALITY_TIERS.forEach((t, i) => expect(worst[i]).toBeLessThanOrEqual(NEW_YEAR_STAR_RENDER_BUDGETS[t].maxTriangles));
    expect(QUALITY_TIERS.map((t) => NEW_YEAR_STAR_RENDER_BUDGETS[t].maxTriangles)).toEqual([160_000, 160_000, 8_000]);
    expect(worstTriangles("HIGH")).toBeLessThanOrEqual(HIGH_RIVER_KRATHONG_ZONE_MAX_TRIANGLES);
    expect(worstTriangles("MEDIUM")).toBeLessThanOrEqual(HIGH_RIVER_KRATHONG_ZONE_MAX_TRIANGLES);
  });

  it("WSTG4 five full zones draw in 3 calls ≤ maxDrawCalls", () => {
    const zones = [1, 2, 3, 4, 5];
    const plan = collectSkyStars(SKY, zones, Object.fromEntries(zones.map((z) => [z, zoneOf(z, SLOTS.length)])));
    expect(newYearStarDrawCalls(plan)).toBe(3);
    for (const t of QUALITY_TIERS) expect(newYearStarDrawCalls(plan)).toBeLessThanOrEqual(NEW_YEAR_STAR_RENDER_BUDGETS[t].maxDrawCalls);
  });
});
