// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CONSTELLATION_LINE_SEGMENT_CAPACITY, NEW_YEAR_CONSTELLATION_TIERS } from "@/config/events/newYear.constellations.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { NEW_YEAR_STAR_TIERS } from "@/config/events/newYear.stars.config";
import { NEW_YEAR_CONSTELLATION_RENDER_BUDGETS, type RenderTier } from "@/config/performance.config";
import { ZONE_ITEM_CAP } from "@/config/world.config";
import { skySlots } from "@/core/world/constellationSky";
import { skyConstellationEdges } from "@/core/world/skyConstellations";
import { skyStarZones } from "@/core/world/skyStars";
import type { PublicCreation } from "@/services/api/creationTypes";

const TIER_IDS: readonly RenderTier[] = ["HIGH", "MEDIUM", "LOW"];

function fullZone(zoneId: number): PublicCreation[] {
  const coords = [
    ...skySlots(NEW_YEAR_SKY).map((s) => [s.u, s.v] as const),
    ...Array.from({ length: ZONE_ITEM_CAP }, (_, k) => [(k + 1) / (ZONE_ITEM_CAP + 1), ((k * 13) % ZONE_ITEM_CAP + 1) / (ZONE_ITEM_CAP + 1)] as const),
  ].slice(0, ZONE_ITEM_CAP);
  return coords.map(([u, v], i) => ({
    id: `z${zoneId}-${i}`,
    eventId: "new_year",
    zoneId,
    appearance: { design: "star_classic_01" },
    coord: { mode: "PLANAR_ZONE", u, v },
    publicWishText: null,
    createdAt: new Date(Date.parse("2026-12-28T00:00:00.000Z") + i * 1000).toISOString(),
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  }));
}

describe("NEW_YEAR_CONSTELLATION_RENDER_BUDGETS", () => {
  it("NCB1: pinned literal, frozen, derived from the tiers", () => {
    expect(NEW_YEAR_CONSTELLATION_RENDER_BUDGETS).toEqual({
      HIGH: { maxDrawCalls: 5, maxSegments: 395 },
      MEDIUM: { maxDrawCalls: 5, maxSegments: 395 },
      LOW: { maxDrawCalls: 0, maxSegments: 0 },
    });
    expect(Object.isFrozen(NEW_YEAR_CONSTELLATION_RENDER_BUDGETS)).toBe(true);
    for (const t of TIER_IDS) {
      const b = NEW_YEAR_CONSTELLATION_RENDER_BUDGETS[t];
      expect(Object.isFrozen(b)).toBe(true);
      expect(b.maxDrawCalls).toBe(NEW_YEAR_CONSTELLATION_TIERS[t].lines ? NEW_YEAR_STAR_TIERS[t].renderedZoneMax : 0);
      expect(b.maxSegments).toBe(b.maxDrawCalls * CONSTELLATION_LINE_SEGMENT_CAPACITY);
    }
  });

  it("NCB2: five full zones stay inside the budget on HIGH and MEDIUM", () => {
    for (const t of ["HIGH", "MEDIUM"] as const) {
      const zones = skyStarZones({ zoneCount: 6, zone: 3 }, NEW_YEAR_STAR_TIERS[t].renderedZoneMax);
      expect(zones).toHaveLength(5);
      const total = zones.reduce((n, z) => n + skyConstellationEdges(NEW_YEAR_SKY, z, fullZone(z)).length, 0);
      expect(total).toBeLessThanOrEqual(NEW_YEAR_CONSTELLATION_RENDER_BUDGETS[t].maxSegments);
      expect(zones.length).toBeLessThanOrEqual(NEW_YEAR_CONSTELLATION_RENDER_BUDGETS[t].maxDrawCalls);
    }
  });
});
