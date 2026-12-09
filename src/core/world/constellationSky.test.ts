// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ZONE_ITEM_CAP } from "@/config/world.config";
import { NEW_YEAR_SKY, SKY_MAX_ZONES, SKY_ROW_PITCH, SKY_ZONE_HEIGHT } from "@/config/events/newYear.sky.config";
import { planarCoordToWorld, type PlanarZoneCoord } from "@/core/coordinates/PlanarGridCoord";
import {
  isSkyZoneId,
  nearestFreeSkySlot,
  skyCoordToWorld,
  skySlotKey,
  skySlots,
  skySlotTableFingerprint,
  skyWorldToCoord,
  skyZoneCapacity,
  skyZoneRect,
  snapToSkySlot,
  type ConstellationSkyConfig,
} from "./constellationSky";

const TINY: ConstellationSkyConfig = {
  slotTableVersion: "t1",
  slotUvDenominator: 4,
  slotTable: [
    [1, 1],
    [3, 1],
    [1, 3],
    [3, 3],
  ],
  zoneWidth: 4,
  zoneHeight: 2,
  rowPitch: 2,
  baseY: 1,
  centerX: 0,
  planeZ: -1,
  maxZones: 3,
};
const p = (u: number, v: number): PlanarZoneCoord => ({ mode: "PLANAR_ZONE", u, v });

describe("constellation sky model (MFW-129)", () => {
  it("SK1 zone rect: newest lowest, older rise one rowPitch", () => {
    expect(skyZoneRect(TINY, 2, 2)).toEqual({
      origin: { x: -2, y: 1, z: -1 },
      uAxis: { x: 4, y: 0, z: 0 },
      vAxis: { x: 0, y: 2, z: 0 },
    });
    expect(skyZoneRect(TINY, 1, 2).origin.y).toBe(3);
    expect(skyZoneRect(TINY, 1, 3).origin.y).toBe(5);
    expect(skyZoneRect(NEW_YEAR_SKY, 7, 7).origin).toEqual({ x: -3.1, y: 0.625, z: -4 });
    expect(skyZoneRect(NEW_YEAR_SKY, 1, 7).origin.y).toBe(34.375);
  });

  it("SK2 skyZoneRect throws RangeError for an out-of-range N or n", () => {
    for (const n of [0, 4, 1.5, Number.NaN]) {
      expect(() => skyZoneRect(TINY, 1, n), `N=${n}`).toThrow(RangeError);
    }
    for (const z of [0, 3, 1.5]) {
      expect(() => skyZoneRect(TINY, z, 2), `n=${z}`).toThrow(RangeError);
    }
  });

  it("SK3 isSkyZoneId", () => {
    expect(isSkyZoneId(TINY, 1)).toBe(true);
    expect(isSkyZoneId(TINY, 3)).toBe(true);
    for (const n of [0, 4, 1.5, Number.NaN]) expect(isSkyZoneId(TINY, n), `n=${n}`).toBe(false);
    expect(isSkyZoneId(NEW_YEAR_SKY, 300)).toBe(true);
    expect(isSkyZoneId(NEW_YEAR_SKY, 301)).toBe(false);
  });

  it("SK4 slots are built in table order, frozen and memoized", () => {
    const slots = skySlots(TINY);
    expect(slots).toEqual([p(0.25, 0.25), p(0.75, 0.25), p(0.25, 0.75), p(0.75, 0.75)]);
    expect(Object.isFrozen(slots)).toBe(true);
    for (const s of slots) expect(Object.isFrozen(s)).toBe(true);
    expect(skySlots(TINY)).toBe(slots);
  });

  it("SK5 capacity ≤ ZONE_ITEM_CAP, unique keys, u and v inside (0, 1)", () => {
    expect(skyZoneCapacity(NEW_YEAR_SKY)).toBe(64);
    expect(skyZoneCapacity(NEW_YEAR_SKY)).toBeLessThanOrEqual(ZONE_ITEM_CAP);
    const slots = skySlots(NEW_YEAR_SKY);
    expect(new Set(slots.map(skySlotKey)).size).toBe(64);
    for (const s of slots) {
      expect(s.u, skySlotKey(s)).toBeGreaterThan(0);
      expect(s.u, skySlotKey(s)).toBeLessThan(1);
      expect(s.v, skySlotKey(s)).toBeGreaterThan(0);
      expect(s.v, skySlotKey(s)).toBeLessThan(1);
    }
  });

  it("SK6 snapToSkySlot", () => {
    expect(snapToSkySlot(TINY, p(0.3, 0.2))).toEqual(p(0.25, 0.25));
    expect(snapToSkySlot(TINY, p(0.5, 0.5))).toEqual(p(0.25, 0.25)); // four-way tie → index 0
    expect(snapToSkySlot(TINY, p(0.6, 0.3))).toEqual(p(0.75, 0.25));
    expect(snapToSkySlot(TINY, p(1, 0.2))).toEqual(p(0.75, 0.25));
    expect(snapToSkySlot(TINY, p(1.2, 0.5))).toBeNull();
    expect(snapToSkySlot(TINY, p(0.5, -0.01))).toBeNull();
    expect(snapToSkySlot(TINY, p(Number.NaN, 0.5))).toBeNull();
    for (const s of skySlots(NEW_YEAR_SKY)) expect(snapToSkySlot(NEW_YEAR_SKY, s), skySlotKey(s)).toBe(s);
  });

  it("SK7 nearestFreeSkySlot", () => {
    const tinySlots = skySlots(TINY);
    expect(nearestFreeSkySlot(TINY, p(0.3, 0.2), [])).toEqual(p(0.25, 0.25));
    // World-unit metric: a plain uv metric would pick p(.75,.25).
    expect(nearestFreeSkySlot(TINY, p(0.3, 0.2), [p(0.25, 0.25)])).toEqual(p(0.25, 0.75));
    expect(nearestFreeSkySlot(TINY, p(0.3, 0.2), [p(0.26, 0.24)])).toEqual(p(0.25, 0.75));
    expect(nearestFreeSkySlot(TINY, p(0.3, 0.2), [p(2, 0.5)])).toEqual(p(0.25, 0.25));
    expect(nearestFreeSkySlot(TINY, p(-0.5, 0.2), [])).toEqual(p(0.25, 0.25));
    expect(nearestFreeSkySlot(TINY, p(0.3, 0.2), tinySlots)).toBeNull();
    expect(() => nearestFreeSkySlot(TINY, p(Number.NaN, 0.5), [])).toThrow(RangeError);

    const slots = skySlots(NEW_YEAR_SKY);
    expect(nearestFreeSkySlot(NEW_YEAR_SKY, p(0.5, 0.5), slots)).toBeNull();
    expect(
      nearestFreeSkySlot(
        NEW_YEAR_SKY,
        p(0.5, 0.5),
        slots.filter((_, i) => i !== 37),
      ),
    ).toBe(slots[37]);
  });

  it("SK8 slot coord → world(N) → coord round-trip for N ∈ {1, 2, 7} (invariant B)", () => {
    for (const N of [1, 2, 7]) {
      for (let n = 1; n <= N; n++) {
        const rect = skyZoneRect(NEW_YEAR_SKY, n, N);
        for (const s of skySlots(NEW_YEAR_SKY)) {
          const label = `N=${N} n=${n} slot ${skySlotKey(s)}`;
          const world = skyCoordToWorld(NEW_YEAR_SKY, s, n, N);
          expect(world, label).toEqual(planarCoordToWorld(s, rect));
          expect(world.y, label).toBeGreaterThanOrEqual(rect.origin.y);
          expect(world.y, label).toBeLessThanOrEqual(rect.origin.y + SKY_ZONE_HEIGHT);
          const back = skyWorldToCoord(NEW_YEAR_SKY, world, n, N);
          expect(back, label).not.toBeNull();
          expect(Math.abs(back!.u - s.u), label).toBeLessThanOrEqual(1e-9);
          expect(Math.abs(back!.v - s.v), label).toBeLessThanOrEqual(1e-9);
        }
      }
    }
  });

  it("SK9 world(c, N+1) − world(c, N) = (0, rowPitch, 0) exactly", () => {
    for (const N of [1, 2, 3, 7, 100, SKY_MAX_ZONES - 1]) {
      const zones = N <= 7 ? Array.from({ length: N }, (_, i) => i + 1) : [1, N];
      for (const n of zones) {
        for (const s of skySlots(NEW_YEAR_SKY)) {
          const label = `N=${N} n=${n} slot ${skySlotKey(s)}`;
          const a = skyCoordToWorld(NEW_YEAR_SKY, s, n, N);
          const b = skyCoordToWorld(NEW_YEAR_SKY, s, n, N + 1);
          expect(b.x - a.x, label).toBe(0);
          expect(b.z - a.z, label).toBe(0);
          expect(b.y - a.y, label).toBe(SKY_ROW_PITCH);
        }
      }
    }
  });

  it("SK10 inverse edges", () => {
    expect(skyWorldToCoord(TINY, { x: 0, y: 2, z: -1 }, 2, 2)).toEqual(p(0.5, 0.5));
    expect(skyWorldToCoord(TINY, { x: 0, y: 3.5, z: -1 }, 2, 2)).toBeNull(); // lies in zone 1
    expect(skyWorldToCoord(TINY, { x: 0, y: 2, z: -0.5 }, 2, 2)).toBeNull(); // off the plane
    expect(skyWorldToCoord(TINY, { x: 2.1, y: 2, z: -1 }, 2, 2, 0.2)).toEqual(p(1, 0.5));
  });

  it("SK11 skySlotKey", () => {
    expect(skySlotKey(p(0.25, 0.75))).toBe("0.25|0.75");
  });

  it("SK12 fingerprint pinned", () => {
    // Frozen 27 Dec: stored coords depend on this table; a change needs a new version.
    expect(skySlotTableFingerprint(NEW_YEAR_SKY)).toBe(
      "sky-slots-v1:4096:" +
        "[[153,253],[642,290],[1126,286],[1678,214],[2210,228],[2725,254],[3224,298],[3754,224]," +
        "[407,757],[870,749],[1436,795],[1878,761],[2450,786],[2936,783],[3459,777],[3977,732]," +
        "[102,1307],[600,1301],[1112,1249],[1673,1227],[2182,1325],[2718,1316],[3241,1250],[3724,1298]," +
        "[406,1784],[911,1813],[1421,1820],[1889,1770],[2448,1834],[2954,1804],[3462,1789],[3970,1784]," +
        "[88,2277],[645,2253],[1164,2331],[1643,2328],[2166,2338],[2651,2320],[3191,2297],[3679,2312]," +
        "[358,2853],[871,2836],[1402,2809],[1926,2777],[2390,2826],[2903,2827],[3455,2840],[3952,2775]," +
        "[100,3340],[670,3362],[1176,3289],[1695,3341],[2164,3320],[2660,3310],[3206,3299],[3769,3342]," +
        "[346,3795],[879,3896],[1399,3859],[1924,3799],[2434,3862],[2945,3896],[3510,3866],[3963,3867]]",
    );
    const base = skySlotTableFingerprint(TINY);
    expect(skySlotTableFingerprint({ ...TINY, slotTable: [[1, 2], ...TINY.slotTable.slice(1)] })).not.toBe(base);
    expect(skySlotTableFingerprint({ ...TINY, slotUvDenominator: 8 })).not.toBe(base);
    for (const change of [
      { zoneWidth: 5 },
      { zoneHeight: 3 },
      { rowPitch: 3 },
      { baseY: 2 },
      { planeZ: -2 },
      { maxZones: 4 },
    ]) {
      expect(skySlotTableFingerprint({ ...TINY, ...change }), JSON.stringify(change)).toBe(base);
    }
  });
});
