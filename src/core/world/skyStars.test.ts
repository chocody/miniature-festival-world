// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { STAR_SIZE_RANGE, STAR_TWINKLE, STAR_TWINKLE_PHASE_STEP } from "@/config/events/newYear.stars.config";
import { STAR_DESIGN_IDS, type StarDesignId } from "@/config/starDesigns.config";
import { planarSurfaceNormal } from "@/core/coordinates/PlanarGridCoord";
import type { PersistableCoord } from "@/core/coordinates/types";
import type { PublicCreation } from "@/services/api/creationTypes";
import { skyCoordToWorld, skySlots, skyWorldToCoord, skyZoneRect } from "./constellationSky";
import {
  collectSkyStars,
  skyStarSize,
  skyStarTwinklePhase,
  skyStarZones,
  twinkleScale,
  writeSkyStarMatrix,
  zoneStarPlacements,
} from "./skyStars";

const SKY = NEW_YEAR_SKY;
const SLOTS = skySlots(SKY);
const frac = (x: number) => x - Math.floor(x);

function star(id: string, zoneId: number, coord: unknown, appearance: unknown = { design: "star_classic_01" }): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId,
    appearance: appearance as PublicCreation["appearance"],
    coord: coord as PersistableCoord,
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
}
const slotItem = (zone: number, i: number, design: StarDesignId = STAR_DESIGN_IDS[i % 3]) =>
  star(`z${zone}-${i}`, zone, { ...SLOTS[i % SLOTS.length] }, { design });
const fullZone = (zone: number) => SLOTS.map((_, i) => slotItem(zone, i));

describe("skyStars (MFW-138)", () => {
  it("WSTK1 skyStarZones follows the ornamentBands rule and order", () => {
    expect(skyStarZones({ zoneCount: 6, zone: 6 }, 5)).toEqual([6, 5, 4]);
    expect(skyStarZones({ zoneCount: 6, zone: 3 }, 5)).toEqual([3, 2, 4, 1, 5]);
    expect(skyStarZones({ zoneCount: 6, zone: 6 }, 1)).toEqual([6]);
    expect(skyStarZones({ zoneCount: 6, zone: 3 }, 3)).toEqual([3, 2, 4]);
    expect(skyStarZones({ zoneCount: 1, zone: 1 }, 5)).toEqual([1]);
    expect(() => skyStarZones({ zoneCount: 6, zone: 6 }, 0)).toThrow(RangeError);
    expect(() => skyStarZones({ zoneCount: 6, zone: 6 }, 1.5)).toThrow(RangeError);
  });

  it("WSTK2 zoneStarPlacements keeps valid stars, drops bad items, caps at 80 and memoizes per items array and zone", () => {
    const good = slotItem(2, 0);
    const bad = [
      star("spline", 2, { mode: "SPLINE_PATH", laneId: 0, spawnProgress: 0.1, speedFactor: 1, lateralOffset: 0 }),
      star("cyl", 2, { mode: "CYLINDRICAL_SURFACE", tierId: 1, angleDeg: 10, heightRatio: 0.5 }),
      star("design", 2, { ...SLOTS[1] }, { design: "star_unknown_01" }),
      star("extra", 2, { ...SLOTS[2] }, { design: "star_classic_01", color: "red" }),
      star("u", 2, { mode: "PLANAR_ZONE", u: 1.5, v: 0.5 }),
      star("zone", 3, { ...SLOTS[3] }),
    ];
    const items = [good, ...bad];
    const kept = zoneStarPlacements(SKY, 2, items);
    expect(kept.map((p) => p.id)).toEqual([good.id]);
    expect(kept[0]).toMatchObject({ design: "star_classic_01", zoneId: 2, coord: { mode: "PLANAR_ZONE", u: SLOTS[0].u, v: SLOTS[0].v } });
    expect(Object.isFrozen(kept)).toBe(true);

    const hundred = Array.from({ length: 100 }, (_, i) => slotItem(2, i));
    expect(zoneStarPlacements(SKY, 2, hundred)).toHaveLength(80);

    expect(zoneStarPlacements(SKY, 2, items)).toBe(kept);
    const other = zoneStarPlacements(SKY, 3, items);
    expect(other).not.toBe(kept);
    expect(other.map((p) => p.id)).toEqual(["zone"]);
  });

  it("WSTK3 the twinkle phase follows the zone and slot index; a coord near a slot gets its phase", () => {
    expect(Math.abs(skyStarTwinklePhase(SKY, 6, SLOTS[0]) - frac(6 * 56 * STAR_TWINKLE_PHASE_STEP))).toBeLessThan(1e-12);
    expect(skyStarTwinklePhase(SKY, 6, SLOTS[0])).not.toBe(skyStarTwinklePhase(SKY, 6, SLOTS[1]));
    for (const zone of [1, 2, 6, 300]) {
      for (const s of SLOTS) {
        const p = skyStarTwinklePhase(SKY, zone, s);
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThan(1);
      }
    }
    const near = { mode: "PLANAR_ZONE" as const, u: SLOTS[5].u + 0.001, v: SLOTS[5].v };
    expect(skyStarTwinklePhase(SKY, 6, near)).toBe(skyStarTwinklePhase(SKY, 6, SLOTS[5]));
  });

  it("WSTK8 the size of a star (MFW-178): in STAR_SIZE_RANGE, spread over it, fixed by the zone and the stored coord", () => {
    const sizes = [1, 2, 6].flatMap((zone) => SLOTS.map((s) => skyStarSize(SKY, zone, s)));
    for (const s of sizes) {
      expect(s).toBeGreaterThanOrEqual(STAR_SIZE_RANGE.min);
      expect(s).toBeLessThanOrEqual(STAR_SIZE_RANGE.max);
    }
    const third = (STAR_SIZE_RANGE.max - STAR_SIZE_RANGE.min) / 3;
    for (let k = 0; k < 3; k++) {
      const from = STAR_SIZE_RANGE.min + k * third;
      expect(sizes.filter((s) => s >= from && s < from + third).length).toBeGreaterThan(sizes.length / 5);
    }
    const [placed] = zoneStarPlacements(SKY, 2, [slotItem(2, 7)]);
    expect(placed.size).toBe(skyStarSize(SKY, 2, { ...SLOTS[7] }));
    expect(skyStarSize(SKY, 3, SLOTS[7])).not.toBe(placed.size);
  });

  it("WSTK4 collectSkyStars groups by design, zone order first; a missing zone adds nothing", () => {
    const plan = collectSkyStars(SKY, [6, 5, 4], { 6: fullZone(6), 5: fullZone(5) });
    expect(plan.total).toBe(112);
    expect(plan.zones).toEqual([6, 5, 4]);
    for (const d of STAR_DESIGN_IDS) {
      const list = plan.byDesign[d];
      const firstFive = list.findIndex((p) => p.zoneId === 5);
      expect(firstFive).toBeGreaterThan(0);
      expect(list.slice(0, firstFive).every((p) => p.zoneId === 6)).toBe(true);
      expect(list.slice(firstFive).every((p) => p.zoneId === 5)).toBe(true);
      expect(list.every((p) => p.design === d)).toBe(true);
      expect(Object.isFrozen(list)).toBe(true);
    }
    expect(Object.isFrozen(plan)).toBe(true);
    expect(Object.isFrozen(plan.zones)).toBe(true);
    expect(Object.isFrozen(plan.byDesign)).toBe(true);
    const empty = collectSkyStars(SKY, [6], {});
    expect(empty.total).toBe(0);
    expect(STAR_DESIGN_IDS.map((d) => empty.byDesign[d].length)).toEqual([0, 0, 0]);
  });

  it("WSTK5 twinkleScale: 1 at the start, 0.55 half a period later, bounded, periodic, phase-shifted", () => {
    expect(twinkleScale(0, 0, STAR_TWINKLE)).toBe(1);
    expect(Math.abs(twinkleScale(1150, 0, STAR_TWINKLE) - 0.55)).toBeLessThan(1e-12);
    for (let k = 0; k < 1000; k++) {
      const now = k < 500 ? k * 37.3 : 1.8e12 + k * 911.7;
      const s = twinkleScale(now, (k * 0.137) % 1, STAR_TWINKLE);
      expect(s).toBeGreaterThanOrEqual(0.55 - 1e-12);
      expect(s).toBeLessThanOrEqual(1 + 1e-12);
    }
    for (const t of [0, 123, 999, 4567]) {
      expect(twinkleScale(t, 0.3, STAR_TWINKLE)).toBeCloseTo(twinkleScale(t + 2300, 0.3, STAR_TWINKLE), 12);
    }
    expect(twinkleScale(0, 0.5, STAR_TWINKLE)).toBeCloseTo(twinkleScale(1150, 0, STAR_TWINKLE), 12);
  });

  it("WSTK6 writeSkyStarMatrix writes the 16 floats at the offset only", () => {
    const a = new Float32Array(48).fill(7);
    writeSkyStarMatrix(a, 16, 1.5, -2.25, -4, 0.3125);
    expect([...a.slice(0, 16)]).toEqual(Array(16).fill(7));
    expect([...a.slice(32)]).toEqual(Array(16).fill(7));
    expect([...a.slice(16, 32)]).toEqual([0.3125, 0, 0, 0, 0, 0.3125, 0, 0, 0, 0, 0.3125, 0, 1.5, -2.25, -4, 1]);
  });

  it("WSTK7 (invariant B) every slot round-trips through skyCoordToWorld / skyWorldToCoord; the sky normal is +z", () => {
    for (const n of [1, 2, 6, 7]) {
      for (const zone of new Set([1, n])) {
        for (const slot of SLOTS) {
          const back = skyWorldToCoord(SKY, skyCoordToWorld(SKY, slot, zone, n), zone, n);
          expect(back).not.toBeNull();
          expect(Math.abs(back!.u - slot.u)).toBeLessThan(1e-9);
          expect(Math.abs(back!.v - slot.v)).toBeLessThan(1e-9);
        }
        const normal = planarSurfaceNormal(skyZoneRect(SKY, zone, n));
        expect(normal.x).toBeCloseTo(0, 12);
        expect(normal.y).toBeCloseTo(0, 12);
        expect(normal.z).toBeCloseTo(1, 12);
      }
    }
  });
});
