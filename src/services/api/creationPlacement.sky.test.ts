// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import type { PlanarZoneCoord } from "@/core/coordinates/PlanarGridCoord";
import type { PersistableCoord } from "@/core/coordinates/types";
import { nearestFreeSkySlot, skySlots, skyZoneCapacity } from "@/core/world/constellationSky";
import { createSkyPlacementStrategy, getCreationPlacementStrategy, type PlacementSource } from "./creationPlacement";
import type { ZoneItemCount, ZoneOccupant } from "./creationTypes";

const T0 = Date.parse("2026-12-28T12:00:00+07:00");
const SLOTS = skySlots(NEW_YEAR_SKY);
const FULL = skyZoneCapacity(NEW_YEAR_SKY);
const strategy = createSkyPlacementStrategy(NEW_YEAR_SKY);
const TREE_COORD: PersistableCoord = { mode: "CYLINDRICAL_SURFACE", tierId: 0, angleDeg: 45, heightRatio: 0.375 };
const stars = (slots: readonly PersistableCoord[]): ZoneOccupant[] => slots.map((coord, i) => ({ id: `s${i}`, coord, createdAtMs: T0 }));

function fakeSource(counts: ZoneItemCount[], zones: Record<number, ZoneOccupant[]> = {}) {
  const reads: number[] = [];
  const source: PlacementSource = {
    zoneItemCounts: async () => counts,
    listZoneOccupants: async (zoneId) => {
      reads.push(zoneId);
      return zones[zoneId] ?? [];
    },
  };
  return { source, reads };
}

describe("sky placement strategy (MFW-132)", () => {
  it("SP1 only PLANAR_ZONE; registered for new_year", async () => {
    expect(strategy.acceptsCoord(SLOTS[0])).toBe(true);
    expect(strategy.acceptsCoord(TREE_COORD)).toBe(false);
    await expect(strategy.place(TREE_COORD, T0, fakeSource([]).source)).rejects.toBeInstanceOf(RangeError);
    expect(getCreationPlacementStrategy("new_year")!.acceptsCoord(SLOTS[0])).toBe(true);
  });

  it("SP2 an empty sky keeps the chosen slot, as a fresh object", async () => {
    const { source, reads } = fakeSource([]);
    const r = (await strategy.place(SLOTS[9], T0, source))!;
    expect(r).toEqual({ zoneId: 1, coord: SLOTS[9], expectedOccupantIds: [] });
    expect(Object.isFrozen(r.coord)).toBe(false);
    expect(reads).toEqual([]);
  });

  it("SP3 a zone full by count is not read; a gap comes before a new zone", async () => {
    const { source, reads } = fakeSource([
      { zoneId: 1, itemCount: FULL },
      { zoneId: 3, itemCount: 2 },
    ]);
    expect((await strategy.place(SLOTS[9], T0, source))!.zoneId).toBe(2);
    expect(reads).toEqual([]);
  });

  it("SP4 the last free slot of a zone, then the next zone", async () => {
    const some = stars(SLOTS.slice(0, FULL - 1));
    const last = await strategy.place(SLOTS[0], T0, fakeSource([{ zoneId: 1, itemCount: some.length }], { 1: some }).source);
    expect(last).toEqual({ zoneId: 1, coord: SLOTS[FULL - 1], expectedOccupantIds: some.map((o) => o.id) });
    // Hidden rows are in the count and the list; here one more arrived between the two reads.
    const all = stars(SLOTS);
    const next = await strategy.place(SLOTS[0], T0, fakeSource([{ zoneId: 1, itemCount: FULL - 1 }], { 1: all }).source);
    expect(next).toEqual({ zoneId: 2, coord: SLOTS[0], expectedOccupantIds: [] });
  });

  it("SP5 a star of an older table keeps its room", async () => {
    const between: PlanarZoneCoord = { mode: "PLANAR_ZONE", u: SLOTS[9].u + 0.002, v: SLOTS[9].v };
    const r = (await strategy.place(SLOTS[9], T0, fakeSource([{ zoneId: 1, itemCount: 1 }], { 1: stars([between]) }).source))!;
    expect(r.coord).toEqual(nearestFreeSkySlot(NEW_YEAR_SKY, SLOTS[9], [between]));
    expect(r.coord).not.toEqual(SLOTS[9]);
  });

  it("SP6 null when the last zone the sky may have is full", async () => {
    const small = createSkyPlacementStrategy({ ...NEW_YEAR_SKY, maxZones: 2 });
    const counts = [1, 2].map((zoneId) => ({ zoneId, itemCount: FULL }));
    expect(await small.place(SLOTS[0], T0, fakeSource(counts).source)).toBeNull();
    expect((await small.place(SLOTS[0], T0, fakeSource(counts.slice(0, 1)).source))!.zoneId).toBe(2);
  });
});
