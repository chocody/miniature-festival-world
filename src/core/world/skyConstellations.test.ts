// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import type { PublicCreation } from "@/services/api/creationTypes";
import { skySlots } from "./constellationSky";
import { compareSkyStarAge, skyConstellationEdges } from "./skyConstellations";

const T0 = Date.parse("2026-12-28T00:00:00.000Z");

function star(id: string, u: number, v: number, atMs: number, over: Partial<PublicCreation> = {}): PublicCreation {
  return {
    id,
    eventId: "new_year",
    zoneId: 1,
    appearance: { design: "star_classic_01" },
    coord: { mode: "PLANAR_ZONE", u, v },
    publicWishText: null,
    createdAt: new Date(atMs).toISOString(),
    expiresAt: "2099-01-01T00:00:00.000Z",
    displayName: null,
    ...over,
  };
}
const pairs = (items: readonly PublicCreation[], sky = NEW_YEAR_SKY) =>
  skyConstellationEdges(sky, 1, items).map((e) => [e.from.id, e.to.id]);

const SC2 = [star("A", 0.1, 0.1, T0), star("B", 0.9, 0.1, T0 + 1000), star("C", 0.8, 0.2, T0 + 2000)];

describe("skyConstellationEdges", () => {
  it("SC1: no stars or one star give no edges", () => {
    expect(skyConstellationEdges(NEW_YEAR_SKY, 1, [])).toEqual([]);
    expect(skyConstellationEdges(NEW_YEAR_SKY, 1, [star("A", 0.1, 0.1, T0)])).toEqual([]);
  });

  it("SC2: each star links to its nearest earlier star", () => {
    expect(pairs(SC2)).toEqual([
      ["B", "A"],
      ["C", "B"],
    ]);
  });

  it("SC3: createdAt order wins over array order", () => {
    expect(pairs([...SC2].reverse())).toEqual(pairs(SC2));
  });

  it("SC4: equal createdAt is broken by id (code units)", () => {
    const items = [star("a", 0.1, 0.5, T0), star("b", 0.2, 0.5, T0), star("c", 0.3, 0.5, T0)];
    const shuffled = [items[2], items[0], items[1]];
    const ids = { a: items[0], b: items[1], c: items[2] };
    expect(ids.c.id).toBe("c");
    expect(pairs(shuffled)).toEqual([
      ["b", "a"],
      ["c", "b"],
    ]);
    expect(compareSkyStarAge({ createdAtMs: 0, id: "B" }, { createdAtMs: 0, id: "a" })).toBeLessThan(0);
  });

  it("SC5: a distance tie keeps the earlier star", () => {
    const edges = pairs([star("A", 0.4, 0.5, T0), star("B", 0.6, 0.5, T0 + 1000), star("C", 0.5, 0.5, T0 + 2000)]);
    expect(edges).toEqual([
      ["B", "A"],
      ["C", "A"],
    ]);
  });

  it("SC6: a full zone is deterministic under any array order", () => {
    // The sky has 64 slots; 16 more valid coords fill the ZONE_ITEM_CAP (80) the zone can hold in the store.
    const coords = [
      ...skySlots(NEW_YEAR_SKY).map((s) => [s.u, s.v] as const),
      ...Array.from({ length: 16 }, (_, k) => [((k * 7) % 16 + 0.5) / 16, ((k * 11) % 16 + 0.5) / 16] as const),
    ];
    const items = coords.map(([u, v], i) => star(`s${i}`, u, v, T0 + ((i * 37) % 80) * 1000));
    const rotated = [...items.slice(29), ...items.slice(0, 29)];
    const a = pairs(items);
    expect(a).toHaveLength(79);
    expect(pairs([...items].reverse())).toEqual(a);
    expect(pairs(rotated)).toEqual(a);
    expect(pairs(items)).toEqual(a);
    const byId = new Map(items.map((i) => [i.id, i]));
    const key = (id: string) => ({ createdAtMs: Date.parse(byId.get(id)!.createdAt), id });
    for (const [from, to] of a) expect(compareSkyStarAge(key(to), key(from))).toBeLessThan(0);
  });

  it("SC7: distance is in world units, and unusable items are dropped", () => {
    const sky = { ...NEW_YEAR_SKY, zoneWidth: 10, zoneHeight: 1 };
    const base = [star("A", 0.5, 0.2, T0), star("B", 0.55, 0.5, T0 + 1000), star("C", 0.5, 0.5, T0 + 2000)];
    expect(pairs(base, sky)).toEqual([
      ["B", "A"],
      ["C", "A"],
    ]);
    const junk = [
      star("X1", 0.5, 0.5, T0 + 500, { zoneId: 2 }),
      star("X2", 0.5, 0.5, T0 + 500, { coord: { mode: "CYLINDRICAL_SURFACE", tierId: "t", angleDeg: 0, heightRatio: 0 } as never }),
      star("X3", 0.5, 0.5, T0 + 500, { createdAt: "nope" }),
    ];
    expect(pairs([...base, ...junk], sky)).toEqual(pairs(base, sky));
  });

  it("throws RangeError for an invalid zone id", () => {
    expect(() => skyConstellationEdges(NEW_YEAR_SKY, 0, [])).toThrow(RangeError);
  });
});
