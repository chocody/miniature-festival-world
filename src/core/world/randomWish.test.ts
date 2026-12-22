import { describe, expect, it, vi } from "vitest";
import { createRecentWishes, findRandomWish, type RandomWishQuery, type WishSource } from "./randomWish";

const wish = (id: string, publicWishText: string | null = "ขอให้มีความสุข"): WishSource => ({ id, publicWishText });
/** Zone z holds z-0 .. z-(n-1). */
const zone = (z: number, n = 4) => Array.from({ length: n }, (_, i) => wish(`${z}-${i}`));

/** A small seeded generator, so every run draws the same. */
function seeded(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (s * 48_271) % 2_147_483_647;
    return s / 2_147_483_647;
  };
}
const NOTHING = async () => [];
function query(over: Partial<RandomWishQuery<WishSource>>): RandomWishQuery<WishSource> {
  return { zoneCount: 1, loaded: {}, loadZone: NOTHING, maxLoads: 3, isExcluded: () => false, recent: [], random: seeded(), ...over };
}
async function draw(times: number, over: Partial<RandomWishQuery<WishSource>>): Promise<Map<string, number>> {
  const q = query(over);
  const counts = new Map<string, number>();
  for (let i = 0; i < times; i++) {
    const r = await findRandomWish(q);
    if (r.kind !== "picked") throw new Error(r.kind);
    counts.set(r.wish.id, (counts.get(r.wish.id) ?? 0) + 1);
  }
  return counts;
}

describe("findRandomWish (MFW-175)", () => {
  it("RW1 every zone loaded: no request, and each wish is equally likely however full its zone is", async () => {
    const loadZone = vi.fn(NOTHING);
    const counts = await draw(5_000, { zoneCount: 2, loaded: { 1: zone(1, 9), 2: zone(2, 1) }, loadZone });
    expect(loadZone).not.toHaveBeenCalled();
    expect(counts.size).toBe(10);
    for (const n of counts.values()) expect(Math.abs(n - 500)).toBeLessThan(100);
  });

  it("RW2 a tall tree: loaded or not, each zone is equally likely", async () => {
    const loadZone = vi.fn(async (z: number) => zone(z));
    const counts = await draw(4_000, { zoneCount: 20, loaded: { 18: zone(18), 19: zone(19), 20: zone(20) }, loadZone });
    const perZone = new Map<string, number>();
    for (const [id, n] of counts) perZone.set(id.split("-")[0], (perZone.get(id.split("-")[0]) ?? 0) + n);
    expect(perZone.size).toBe(20);
    for (const n of perZone.values()) expect(Math.abs(n - 200)).toBeLessThan(70);
    expect(loadZone.mock.calls.length).toBeLessThan(4_000);
  });

  it("RW3 asks for at most maxLoads zones, each once, then settles for a loaded one", async () => {
    for (let seed = 1; seed <= 30; seed++) {
      const loadZone = vi.fn(NOTHING);
      const r = await findRandomWish(query({ zoneCount: 50, loaded: { 50: zone(50) }, loadZone, random: seeded(seed) }));
      expect(r).toMatchObject({ kind: "picked", wish: { zoneId: 50 } });
      expect(loadZone.mock.calls.length).toBeLessThanOrEqual(3);
      expect(new Set(loadZone.mock.calls.map((c) => (c as unknown[])[0])).size).toBe(loadZone.mock.calls.length);
    }
    const loadZone = vi.fn(NOTHING);
    expect(await findRandomWish(query({ zoneCount: 50, loadZone }))).toEqual({ kind: "empty" });
    expect(loadZone).toHaveBeenCalledTimes(3);
  });

  it("RW4 never a creation without a public wish, nor an excluded one", async () => {
    const items = [wish("closed", null), wish("blank", "  "), wish("own"), wish("reported"), wish("ok")];
    const isExcluded = vi.fn(({ id }: WishSource) => id === "own" || id === "reported");
    expect([...(await draw(200, { loaded: { 1: items }, isExcluded })).keys()]).toEqual(["ok"]);
    expect(isExcluded).toHaveBeenCalledWith(items[2], 1, items);
    expect(await findRandomWish(query({ loaded: { 1: items.slice(0, 4) }, isExcluded }))).toEqual({ kind: "empty" });
  });

  it("RW5 no repeat while others remain, also in another zone; then the oldest comes back", async () => {
    const loaded = { 1: zone(1, 2) };
    expect([...(await draw(50, { loaded, recent: ["1-0"] })).keys()]).toEqual(["1-1"]);
    expect([...(await draw(50, { zoneCount: 2, loaded, loadZone: async () => zone(2, 1), recent: ["1-1", "1-0"] })).keys()]).toEqual(["2-0"]);
    expect([...(await draw(50, { loaded, recent: ["1-1", "gone", "1-0"] })).keys()]).toEqual(["1-1"]);
  });

  it("RW6 a failed load asks no more, still opens a loaded wish, and is reported when nothing is found", async () => {
    const loadZone = vi.fn(async () => null);
    expect(await findRandomWish(query({ zoneCount: 9, loadZone }))).toEqual({ kind: "failed" });
    expect(loadZone).toHaveBeenCalledTimes(1);
    for (let seed = 1; seed <= 20; seed++) {
      const r = await findRandomWish(query({ zoneCount: 9, loaded: { 4: zone(4) }, loadZone, random: seeded(seed) }));
      expect(r).toMatchObject({ kind: "picked", wish: { zoneId: 4 } });
    }
  });

  it("RW7 the picked wish is an id and a zone, nothing else (invariant C)", async () => {
    const item = { ...wish("a", "ข้อความ"), owner_token_hash: "SECRET-1", private_wish_text: "SECRET-2", ownerToken: "SECRET-3" };
    const r = await findRandomWish(query({ loaded: { 1: [item] } }));
    if (r.kind !== "picked") throw new Error(r.kind);
    expect(r.wish).toStrictEqual({ id: "a", zoneId: 1 });
    expect(r.items).toHaveLength(1);
  });

  it("RW8 a random source at its ends stays inside the lists", async () => {
    for (const value of [0, 1 - Number.EPSILON, 1]) {
      expect(await findRandomWish(query({ zoneCount: 3, loadZone: async (z) => zone(z), random: () => value }))).toMatchObject({ kind: "picked" });
    }
  });
});

describe("createRecentWishes (MFW-175)", () => {
  it("RW9 keeps the last ones, oldest first; a repeat moves to the end", () => {
    const recent = createRecentWishes(3);
    for (const id of ["a", "b", "c", "a", "d"]) recent.add(id);
    expect(recent.ids).toEqual(["c", "a", "d"]);
  });
});
