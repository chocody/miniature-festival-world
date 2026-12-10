// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY_BACKDROP } from "@/config/events/newYear.scene.config";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import { skyZoneRect } from "./constellationSky";
import { backgroundStarUvs, skyBackdropLayout, skyBackdropStarPoints, skyRenderZoneCount } from "./skyBackdrop";

const layoutOf = (n: number, focus: number, r = 2) => skyBackdropLayout(NEW_YEAR_SKY, NEW_YEAR_SKY_BACKDROP, n, focus, r);

describe("sky backdrop (MFW-135)", () => {
  it("SB1 render zone count", () => {
    for (const x of [null, Number.NaN, 0, -3]) expect(skyRenderZoneCount(NEW_YEAR_SKY, x), String(x)).toBe(1);
    expect(skyRenderZoneCount(NEW_YEAR_SKY, Number.POSITIVE_INFINITY)).toBe(1);
    expect(skyRenderZoneCount(NEW_YEAR_SKY, 6.7)).toBe(6);
    expect(skyRenderZoneCount(NEW_YEAR_SKY, 301)).toBe(300);
  });

  it("SB2 zone windows with radius 2", () => {
    const cases: [number, number, number, number][] = [
      [1, 1, 1, 1],
      [6, 6, 4, 6],
      [6, 3, 1, 5],
      [300, 300, 298, 300],
    ];
    for (const [n, focus, first, last] of cases) {
      const l = layoutOf(n, focus);
      expect([l.firstZone, l.lastZone], `N${n} focus ${focus}`).toEqual([first, last]);
      expect(l.zoneCount).toBe(n);
    }
  });

  it("SB3 N 6, focus 6: the rectangle and depths", () => {
    const l = layoutOf(6, 6);
    expect(l.topY).toBe(23.125);
    expect(l.gradientZ).toBe(-5.25); // MFW-163: room for the sky "2027" between the stars and the gradient
    expect(l.starZ).toBe(-4.25);
    expect(l.bottomY).toBe(0);
    expect([l.left, l.right]).toEqual([-12, 12]);
    expect(Object.isFrozen(l)).toBe(true);
  });

  it("SB4 a bad focus, radius or zone count throws RangeError", () => {
    expect(() => layoutOf(6, 0)).toThrow(RangeError);
    expect(() => layoutOf(6, 7)).toThrow(RangeError);
    expect(() => layoutOf(6, 6, -1)).toThrow(RangeError);
    expect(() => layoutOf(6, 6, 1.5)).toThrow(RangeError);
    expect(() => layoutOf(0, 1)).toThrow(RangeError);
  });

  it("SB5 background star uvs are seeded, prefix-stable and in [0, 1)", () => {
    const [first] = backgroundStarUvs(2028, 1);
    expect(Math.abs(first[0] - 0.05042056925594807)).toBeLessThan(1e-15);
    expect(Math.abs(first[1] - 0.8569685874972492)).toBeLessThan(1e-15);
    const small = backgroundStarUvs(2028, 12);
    const big = backgroundStarUvs(2028, 36);
    expect(big.slice(0, 12)).toEqual(small);
    for (const [u, v] of big) {
      expect(u >= 0 && u < 1 && v >= 0 && v < 1).toBe(true);
    }
    expect(Object.isFrozen(big)).toBe(true);
    expect(Object.isFrozen(big[0])).toBe(true);
    expect(() => backgroundStarUvs(1, -1)).toThrow(RangeError);
    expect(() => backgroundStarUvs(1, 1.5)).toThrow(RangeError);
  });

  it("SB6 N 6, focus 6, 12 per zone: 108 numbers, each star inside its zone at starZ; zones 5 and 6 differ", () => {
    const l = layoutOf(6, 6);
    const pts = skyBackdropStarPoints(NEW_YEAR_SKY, l, NEW_YEAR_SKY_BACKDROP.starSeed, 12);
    expect(pts).toHaveLength(108);
    for (let z = 0; z < 3; z++) {
      const rect = skyZoneRect(NEW_YEAR_SKY, l.firstZone + z, 6);
      for (let i = 0; i < 12; i++) {
        const k = (z * 12 + i) * 3;
        expect(pts[k]).toBeGreaterThanOrEqual(rect.origin.x);
        expect(pts[k]).toBeLessThanOrEqual(rect.origin.x + NEW_YEAR_SKY.zoneWidth);
        expect(pts[k + 1]).toBeGreaterThanOrEqual(rect.origin.y);
        expect(pts[k + 1]).toBeLessThanOrEqual(rect.origin.y + NEW_YEAR_SKY.zoneHeight);
        expect(pts[k + 2]).toBe(l.starZ);
      }
    }
    // Zone 5 is the second zone of the window, zone 6 the third: compare their patterns relative to the zone origin.
    const local = (z: number) => {
      const rect = skyZoneRect(NEW_YEAR_SKY, l.firstZone + z, 6);
      return Array.from({ length: 12 }, (_, i) => [pts[(z * 12 + i) * 3] - rect.origin.x, pts[(z * 12 + i) * 3 + 1] - rect.origin.y]);
    };
    expect(local(1)).not.toEqual(local(2));
  });
});
