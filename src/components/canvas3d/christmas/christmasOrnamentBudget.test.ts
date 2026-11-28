// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  ORNAMENT_BATCH_CAPACITY,
  ORNAMENT_TIERS,
  TREE_ORNAMENT_LOW_MAX_TRIANGLES,
  TREE_RENDERED_BAND_MAX,
} from "@/config/events/christmas.ornaments.config";
import { CHRISTMAS_TREE } from "@/config/events/christmas.tree.config";
import { ORNAMENT_DESIGN_IDS, type OrnamentDesignId } from "@/config/ornamentDesigns.config";
import { HIGH_RIVER_KRATHONG_ZONE_MAX_TRIANGLES, QUALITY_TIERS, type QualityTier } from "@/config/performance.config";
import { ZONE_ITEM_CAP } from "@/config/world.config";
import { bandCapacity, slotsOfBand } from "@/core/world/growingTree";
import { bandOrnamentPlacements, collectOrnamentInstances, ornamentBands } from "@/core/world/treeOrnaments";
import { createOrnamentAssets } from "@/components/models/christmas/ornamentAssets";
import type { PublicCreation } from "@/services/api/creationTypes";
import { readOrnamentGlb } from "../../../../tests/unit/fixtures/ornamentGlbLoader";
import { christmasOrnamentDrawCalls } from "./christmasOrnamentBatches";

/* MFW-104 budgets (invariant E, AC 1): ≤ 80 per band, ≤ TREE_RENDERED_BAND_MAX bands, triangle guards, ≤ 6 draw calls. */
const TREE = CHRISTMAS_TREE;

function item(id: string, band: number, slot: number, design: OrnamentDesignId): PublicCreation {
  const slots = slotsOfBand(TREE, band);
  return {
    id,
    eventId: "christmas",
    zoneId: band,
    appearance: { design },
    coord: { ...slots[slot % slots.length] },
    publicWishText: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    expiresAt: "2027-01-20T00:00:00.000Z",
    displayName: null,
  };
}
const fullBand = (b: number) => slotsOfBand(TREE, b).map((_, i) => item(`b${b}-${i}`, b, i, ORNAMENT_DESIGN_IDS[i % 6]));

function fallbackTriangles(): number {
  const assets = createOrnamentAssets({ loadDesign: () => new Promise(() => {}) });
  const index = assets.fallbackGeometry.getIndex();
  const n = (index ? index.count : assets.fallbackGeometry.getAttribute("position").count) / 3;
  assets.dispose();
  return n;
}

/** Worst mounted ornament triangles on a tier: every slot of every ornament band filled with the heaviest drawn geometry. */
function worstTriangles(tier: QualityTier): number {
  const lod = ORNAMENT_TIERS[tier].lod;
  const perOrnament = Math.max(...ORNAMENT_DESIGN_IDS.map((d) => readOrnamentGlb(d, lod).indices.length / 3), fallbackTriangles());
  return TREE_RENDERED_BAND_MAX[tier] * ZONE_ITEM_CAP * perOrnament;
}

describe("christmas ornament budgets (MFW-104)", () => {
  it("OB1 at most ZONE_ITEM_CAP ornaments per band", () => {
    const items = Array.from({ length: 100 }, (_, i) => item(`i${i}`, 2, i, "ball_01"));
    expect(bandOrnamentPlacements(TREE, 2, items)).toHaveLength(ZONE_ITEM_CAP);
    expect(ZONE_ITEM_CAP).toBe(80);
    for (let b = 1; b <= 12; b++) expect(bandCapacity(TREE, b)).toBeLessThanOrEqual(ZONE_ITEM_CAP);
  });

  it("OB2 ornament bands ≤ TREE_RENDERED_BAND_MAX (worst 5 / 5 / 3); the batch capacity holds every slot", () => {
    const worst: Record<QualityTier, number> = { HIGH: 0, MEDIUM: 0, LOW: 0 };
    for (const n of [...Array.from({ length: 12 }, (_, i) => i + 1), 50, 250]) {
      for (const b of new Set([1, Math.ceil(n / 2), n])) {
        for (const t of QUALITY_TIERS) {
          const len = ornamentBands({ bandCount: n, band: b }, TREE_RENDERED_BAND_MAX[t]).length;
          expect(len).toBeLessThanOrEqual(TREE_RENDERED_BAND_MAX[t]);
          worst[t] = Math.max(worst[t], len);
        }
      }
    }
    expect(worst).toEqual({ HIGH: 5, MEDIUM: 5, LOW: 3 });
    expect(ORNAMENT_BATCH_CAPACITY).toBeGreaterThanOrEqual(Math.max(...QUALITY_TIERS.map((t) => TREE_RENDERED_BAND_MAX[t])) * ZONE_ITEM_CAP);
  });

  it("OB3 worst mounted ornament triangles: HIGH / MEDIUM ≤ the HIGH zone guard, LOW ≤ the LOW guard (no shadow pass)", () => {
    expect(fallbackTriangles()).toBe(80);
    const high = worstTriangles("HIGH");
    const medium = worstTriangles("MEDIUM");
    const low = worstTriangles("LOW");
    expect(high).toBeLessThanOrEqual(HIGH_RIVER_KRATHONG_ZONE_MAX_TRIANGLES);
    expect(medium).toBeLessThanOrEqual(HIGH_RIVER_KRATHONG_ZONE_MAX_TRIANGLES);
    expect(low).toBeLessThanOrEqual(TREE_ORNAMENT_LOW_MAX_TRIANGLES);
    expect([high, medium, low]).toEqual([160_000, 160_000, 24_000]);
  });

  it("OB4 ornament draw calls ≤ 6: six for five full bands, one for one design, zero when empty", () => {
    const bands = [12, 11, 10, 9, 8];
    const five = collectOrnamentInstances(TREE, bands, Object.fromEntries(bands.map((b) => [b, fullBand(b)])));
    expect(christmasOrnamentDrawCalls(five)).toBe(6);
    const one = collectOrnamentInstances(TREE, [12], { 12: [item("a", 12, 0, "bell_01"), item("b", 12, 1, "bell_01")] });
    expect(christmasOrnamentDrawCalls(one)).toBe(1);
    expect(christmasOrnamentDrawCalls(collectOrnamentInstances(TREE, bands, {}))).toBe(0);
  });
});
