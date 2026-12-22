import { ZONE_ID_MIN } from "@/config/world.config";

/*
 * MFW-175 (backlog 16.51): picks one public wish at random from the zones of a world. Pure: no event, no store, no request of its own; the
 * caller passes the loaded zones, a loader and the random source. The Christmas gift uses it with bands; 17.36 can use it with sky zones.
 */

/** What the pick reads of a public creation. */
export interface WishSource {
  readonly id: string;
  readonly publicWishText: string | null;
}

/** All that leaves the pick (invariant C): where the wish hangs, never its text. */
export interface PickedWish {
  readonly id: string;
  readonly zoneId: number;
}

export interface RandomWishQuery<T extends WishSource> {
  /** Zones are ZONE_ID_MIN..zoneCount. */
  readonly zoneCount: number;
  readonly loaded: Readonly<Record<number, readonly T[]>>;
  /** Asks for a zone that is not loaded; null when that failed. */
  readonly loadZone: (zoneId: number) => Promise<readonly T[] | null>;
  readonly maxLoads: number;
  /** Own, reported or not drawable: never picked. A creation without a public wish never gets here. */
  readonly isExcluded: (item: T, zoneId: number, zoneItems: readonly T[]) => boolean;
  /** The last picks, oldest first: only picked again when nothing else was found. */
  readonly recent: readonly string[];
  /** 0 ≤ value < 1, as Math.random. */
  readonly random: () => number;
}

export type RandomWishResult<T> =
  /** `items` are the wish's zone as the pick read it: the caller can show a zone it just asked for without asking again. */
  | { readonly kind: "picked"; readonly wish: PickedWish; readonly items: readonly T[] }
  | { readonly kind: "empty" }
  | { readonly kind: "failed" };

interface Candidate<T> {
  readonly id: string;
  readonly zoneId: number;
  readonly items: readonly T[];
}

const randomIndex = (length: number, random: () => number) => Math.min(length - 1, Math.floor(random() * length));

function shuffledZones(zoneCount: number, random: () => number): number[] {
  const zones = Array.from({ length: Math.max(0, zoneCount - ZONE_ID_MIN + 1) }, (_, i) => ZONE_ID_MIN + i);
  for (let i = zones.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1, random);
    [zones[i], zones[j]] = [zones[j], zones[i]];
  }
  return zones;
}

/**
 * With every zone loaded, each wish is equally likely and nothing is requested. Otherwise the zones are tried in random order, so each
 * zone is equally likely, and then each wish in it; a loaded zone is free, any other costs one of `maxLoads`. After a failed load only
 * loaded zones are still tried. "failed": a load failed and nothing was found.
 */
export async function findRandomWish<T extends WishSource>(query: RandomWishQuery<T>): Promise<RandomWishResult<T>> {
  const { loaded, recent, random } = query;
  const zones = shuffledZones(query.zoneCount, random);
  const groups = zones.every((z) => loaded[z] !== undefined) ? [zones] : zones.map((z) => [z]);
  const seenBefore: Candidate<T>[] = [];
  let loadsLeft = query.maxLoads;
  let failed = false;

  const pick = ({ id, zoneId, items }: Candidate<T>): RandomWishResult<T> => ({ kind: "picked", wish: { id, zoneId }, items });
  for (const group of groups) {
    const fresh: Candidate<T>[] = [];
    for (const zoneId of group) {
      let items: readonly T[] | null | undefined = loaded[zoneId];
      if (items === undefined) {
        if (loadsLeft <= 0) continue;
        loadsLeft -= 1;
        items = await query.loadZone(zoneId);
        if (items === null) {
          failed = true;
          loadsLeft = 0;
          continue;
        }
      }
      for (const item of items) {
        if (item.publicWishText === null || item.publicWishText.trim() === "" || query.isExcluded(item, zoneId, items)) continue;
        (recent.includes(item.id) ? seenBefore : fresh).push({ id: item.id, zoneId, items });
      }
    }
    if (fresh.length > 0) return pick(fresh[randomIndex(fresh.length, random)]);
  }
  if (seenBefore.length > 0) return pick(seenBefore.reduce((a, b) => (recent.indexOf(b.id) < recent.indexOf(a.id) ? b : a)));
  return { kind: failed ? "failed" : "empty" };
}

/** The last `size` picks, oldest first; in memory only. */
export interface RecentWishes {
  readonly ids: readonly string[];
  add(id: string): void;
}

export function createRecentWishes(size: number): RecentWishes {
  let ids: readonly string[] = [];
  return {
    get ids() {
      return ids;
    },
    add(id) {
      ids = [...ids.filter((x) => x !== id), id].slice(-size);
    },
  };
}
