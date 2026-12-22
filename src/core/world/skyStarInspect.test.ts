import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY, SKY_STAR_HIT_RADIUS } from "@/config/events/newYear.sky.config";
import type { PublicCreation } from "@/services/api/creationTypes";
import { STAR_DESIGN_IDS } from "@/config/starDesigns.config";
import { skyCoordToWorld, skySlots } from "./constellationSky";
import { resolveSkyStarTap, skyStarTapRect } from "./skyStarInspect";
import { collectSkyStars } from "./skyStars";

const SKY = NEW_YEAR_SKY;
const SLOTS = skySlots(SKY);
const R = SKY_STAR_HIT_RADIUS;
/** The highest slot, and the one nearest slot 27. */
const TOP = SLOTS.reduce((best, s, i) => (s.v > SLOTS[best].v ? i : best), 0);
const apart = (i: number) => Math.hypot((SLOTS[i].u - SLOTS[27].u) * SKY.zoneWidth, (SLOTS[i].v - SLOTS[27].v) * SKY.zoneHeight);
const NEAR = SLOTS.reduce((best, _, i) => (i !== 27 && apart(i) < apart(best) ? i : best), 0);

function star(id: string, zone: number, slot: number): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId: zone,
    appearance: { design: STAR_DESIGN_IDS[slot % 3] },
    coord: { ...SLOTS[slot] },
    publicWishText: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
  };
}
const fullZone = (z: number) => SLOTS.map((_, i) => star(`z${z}-${i}`, z, i));
const streamed = { 4: fullZone(4), 5: fullZone(5), 6: fullZone(6) };
const plan = collectSkyStars(SKY, [6, 5, 4], streamed);

describe("resolveSkyStarTap (MFW-145)", () => {
  it("RS1 a tap at the derived position of each of the 168 stars returns its id", () => {
    let n = 0;
    for (const zone of [6, 5, 4]) {
      for (let i = 0; i < SLOTS.length; i++) {
        const w = skyCoordToWorld(SKY, SLOTS[i], zone, 6);
        expect(resolveSkyStarTap(SKY, 6, plan, { x: w.x, y: w.y }, R)).toBe(`z${zone}-${i}`);
        n += 1;
      }
    }
    expect(n).toBe(168);
  });

  it("RS2 the hit radius is inclusive just inside and exclusive just outside", () => {
    const w = skyCoordToWorld(SKY, SLOTS[16], 6, 6);
    expect(resolveSkyStarTap(SKY, 6, plan, { x: w.x - 0.99 * R, y: w.y }, R)).toBe("z6-16");
    expect(resolveSkyStarTap(SKY, 6, plan, { x: w.x - 1.01 * R, y: w.y }, R)).toBeNull();
  });

  it("RS3 the nearest star wins between two neighbours", () => {
    const a = skyCoordToWorld(SKY, SLOTS[27], 6, 6);
    const b = skyCoordToWorld(SKY, SLOTS[NEAR], 6, 6);
    const p = { x: a.x + 0.4 * (b.x - a.x), y: a.y + 0.4 * (b.y - a.y) };
    expect(resolveSkyStarTap(SKY, 6, plan, p, 10)).toBe("z6-27");
  });

  it("RS4 a non-finite point or an empty plan gives null and never throws", () => {
    expect(resolveSkyStarTap(SKY, 6, plan, { x: Number.NaN, y: 0 }, R)).toBeNull();
    expect(resolveSkyStarTap(SKY, 6, plan, { x: 0, y: Number.POSITIVE_INFINITY }, R)).toBeNull();
    const w = skyCoordToWorld(SKY, SLOTS[3], 6, 6);
    expect(resolveSkyStarTap(SKY, 6, collectSkyStars(SKY, [6], {}), { x: w.x, y: w.y }, R)).toBeNull();
  });

  it("RS5 N 6 → 7 moves the zone-6 stars up one row pitch", () => {
    const top = collectSkyStars(SKY, [6], { 6: fullZone(6) });
    const old = skyCoordToWorld(SKY, SLOTS[TOP], 6, 6);
    expect(resolveSkyStarTap(SKY, 7, top, { x: old.x, y: old.y + SKY.rowPitch }, R)).toBe(`z6-${TOP}`);
    expect(resolveSkyStarTap(SKY, 7, top, { x: old.x, y: old.y }, R)).toBeNull();
  });

  it("RS6 the tap rectangle of zones 6, 5, 4 and its errors", () => {
    const r = skyStarTapRect(SKY, 6, [6, 5, 4], R)!;
    expect(r.x).toBeCloseTo(0, 6);
    expect(r.y).toBeCloseTo(9.0625, 6);
    expect(r.z).toBeCloseTo(-4, 6);
    expect(r.width).toBeCloseTo(13.625, 6);
    expect(r.height).toBeCloseTo(17.5, 6);
    expect(skyStarTapRect(SKY, 6, [], R)).toBeNull();
    expect(() => skyStarTapRect(SKY, 6, [7], R)).toThrow(RangeError);
    expect(() => skyStarTapRect(SKY, 6, [0], R)).toThrow(RangeError);
  });
});
