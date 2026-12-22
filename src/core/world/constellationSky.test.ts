// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ZONE_ITEM_CAP } from "@/config/world.config";
import { NEW_YEAR_SKY, SKY_MAX_ZONES, SKY_ROW_PITCH, SKY_STAR_CLEARANCE, SKY_ZONE_HEIGHT } from "@/config/events/newYear.sky.config";
import { planarCoordToWorld, type PlanarZoneCoord } from "@/core/coordinates/PlanarGridCoord";
import { SKY_SLOT_TABLE_V1 } from "../../../tests/unit/fixtures/skySlotsV1";
import {
  isSkyZoneId,
  freeSkySlots,
  nearestFreeSkySlot,
  skyCoordToWorld,
  skySlotKey,
  skySlots,
  skySlotTableFingerprint,
  skyWorldToCoord,
  skyZoneCapacity,
  skyZoneRect,
  snapToSkySlot,
  spreadFreeSkySlot,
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
  starClearance: 0.5,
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
    expect(skyZoneRect(NEW_YEAR_SKY, 7, 7).origin).toEqual({ x: -6.5, y: 0.625, z: -4 });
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
    expect(skyZoneCapacity(NEW_YEAR_SKY)).toBe(56);
    expect(skyZoneCapacity(NEW_YEAR_SKY)).toBeLessThanOrEqual(ZONE_ITEM_CAP);
    const slots = skySlots(NEW_YEAR_SKY);
    expect(new Set(slots.map(skySlotKey)).size).toBe(56);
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
      "sky-slots-v2:4096:" +
        "[[3908,2221],[890,1860],[1476,1942],[3250,2663],[3560,2725],[842,2720],[2513,1274],[535,2542]," +
        "[2144,2675],[647,1099],[1576,897],[2944,1865],[1718,2123],[2468,2974],[3143,3583],[1049,803]," +
        "[2411,2123],[2512,462],[1839,2974],[2270,864],[2842,486],[545,3668],[3423,3246],[340,2105]," +
        "[308,3411],[2650,3581],[1207,3855],[2003,2058],[1353,2777],[1716,3654],[3638,561],[313,1223]," +
        "[3295,1695],[3871,952],[1745,1430],[2775,1282],[191,696],[1135,1400],[1274,535],[2112,3647]," +
        "[3377,576],[3770,3412],[504,593],[1038,3167],[3697,1747],[1979,1027],[2216,1615],[2803,2585]," +
        "[1117,2520],[1428,3561],[794,3844],[147,2688],[2654,1893],[529,1699],[3083,699],[2989,2981]]",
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
      { starClearance: 1 },
    ]) {
      expect(skySlotTableFingerprint({ ...TINY, ...change }), JSON.stringify(change)).toBe(base);
    }
  });

  const V1 = SKY_SLOT_TABLE_V1.map(([uq, vq]) => p(uq / 4096, vq / 4096));
  const gap = (a: PlanarZoneCoord, zoneA: number, b: PlanarZoneCoord, zoneB: number) => {
    const [wa, wb] = [skyCoordToWorld(NEW_YEAR_SKY, a, zoneA, 3), skyCoordToWorld(NEW_YEAR_SKY, b, zoneB, 3)];
    return Math.hypot(wa.x - wb.x, wa.y - wb.y);
  };

  it("SK13 a star of the old table takes every slot it would touch; none of the free ones overlaps it (MFW-178)", () => {
    for (const old of V1) {
      const free = freeSkySlots(NEW_YEAR_SKY, [old]);
      expect(free.length, skySlotKey(old)).toBeGreaterThanOrEqual(56 - 3);
      expect(free, skySlotKey(old)).not.toContain(snapToSkySlot(NEW_YEAR_SKY, old));
      for (const s of free) expect(gap(old, 2, s, 2), `${skySlotKey(old)} ${skySlotKey(s)}`).toBeGreaterThanOrEqual(SKY_STAR_CLEARANCE);
    }
  });

  it("SK14 a zone filled with new stars around old ones: no two overlap, and a full zone gives null, never a taken slot", () => {
    const zone: PlanarZoneCoord[] = V1.filter((_, i) => i % 3 === 0);
    for (let guard = 0; guard < 80; guard++) {
      const next = nearestFreeSkySlot(NEW_YEAR_SKY, p(0.5, 0.5), zone);
      if (next === null) break;
      for (const o of zone) expect(gap(o, 2, next, 2)).toBeGreaterThanOrEqual(SKY_STAR_CLEARANCE);
      zone.push(next);
    }
    expect(nearestFreeSkySlot(NEW_YEAR_SKY, p(0.5, 0.5), zone)).toBeNull();
  });

  it("SK15 old stars of the zones above and below never overlap a new slot", () => {
    for (const s of skySlots(NEW_YEAR_SKY)) {
      for (const old of V1) {
        for (const zone of [1, 3]) expect(gap(old, zone, s, 2)).toBeGreaterThanOrEqual(SKY_STAR_CLEARANCE);
      }
    }
  });

  it("SK16 spreadFreeSkySlot: a roomy free slot, the same for the same roll, others for others; null when none qualifies", () => {
    const slots = skySlots(NEW_YEAR_SKY);
    const occupied = [slots[0], slots[1], slots[2]];
    const room = (s: PlanarZoneCoord) => Math.min(...occupied.map((o) => gap(o, 2, s, 2)));
    const best = Math.max(...slots.map(room));
    const picks = Array.from({ length: 40 }, (_, i) => spreadFreeSkySlot(NEW_YEAR_SKY, occupied, i / 40, 0.7)!);
    for (const s of picks) expect(room(s)).toBeGreaterThanOrEqual(0.7 * best);
    expect(new Set(picks).size).toBeGreaterThan(5);
    expect(spreadFreeSkySlot(NEW_YEAR_SKY, occupied, 0.4, 0.7)).toBe(picks[16]);
    for (const roll of [0, 0.999999, 1]) expect(slots).toContain(spreadFreeSkySlot(NEW_YEAR_SKY, [], roll, 0.7));
    expect(spreadFreeSkySlot(NEW_YEAR_SKY, slots, 0.5, 0.7)).toBeNull();
    expect(spreadFreeSkySlot(NEW_YEAR_SKY, [], 0.5, 0.7, () => false)).toBeNull();
    expect(spreadFreeSkySlot(NEW_YEAR_SKY, [], 0.5, 0.7, (s) => s === slots[9])).toBe(slots[9]);
  });

  it("SK17 a zone that fills with default spots never clumps: after 10 stars every pair is far apart", () => {
    let seed = 1;
    const roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let run = 0; run < 20; run++) {
      const zone: PlanarZoneCoord[] = [];
      for (let i = 0; i < 10; i++) zone.push(spreadFreeSkySlot(NEW_YEAR_SKY, zone, roll(), 0.7)!);
      const gaps = zone.flatMap((a, i) => zone.slice(i + 1).map((b) => gap(a, 2, b, 2)));
      expect(Math.min(...gaps), `run ${run}`).toBeGreaterThan(1.3);
      const xs = zone.map((c) => c.u);
      expect(Math.max(...xs) - Math.min(...xs), `run ${run}`).toBeGreaterThan(0.6);
    }
  });
});
