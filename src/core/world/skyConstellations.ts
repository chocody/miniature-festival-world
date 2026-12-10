import type { PublicCreation } from "@/services/api/creationTypes";
import { skyCoordToWorld, skyZoneRect, type ConstellationSkyConfig } from "./constellationSky";
import { zoneStarPlacements, type SkyStarPlacement } from "./skyStars";

/*
 * MFW-150 (backlog 17-25): the constellation links of one sky zone. Each star links to its nearest earlier star. Pure and three-free;
 * derived from public coords and createdAt only, never persisted (invariants A, B, C). Not exported from the `@/core/world` barrel.
 */

export interface SkyStarAgeKey {
  readonly createdAtMs: number;
  readonly id: string;
}

/** Age order: createdAtMs ascending, then id ascending by plain `<` (UTF-16 code units, not localeCompare). */
export function compareSkyStarAge(a: SkyStarAgeKey, b: SkyStarAgeKey): number {
  if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs < b.createdAtMs ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

export interface SkyConstellationEdge {
  /** The later star. */
  readonly from: SkyStarPlacement;
  /** Its nearest earlier star. */
  readonly to: SkyStarPlacement;
}

interface AgedStar {
  readonly star: SkyStarPlacement;
  readonly createdAtMs: number;
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

/**
 * The zone's links, ordered by the age of `from`. Distances are measured in world units. On equal distances the earlier star wins.
 * A star whose createdAt does not parse gets no link and is never a target. Throws the RangeError of skyZoneRect for a bad zoneId.
 */
export function skyConstellationEdges(
  sky: ConstellationSkyConfig,
  zoneId: number,
  items: readonly PublicCreation[],
): readonly SkyConstellationEdge[] {
  skyZoneRect(sky, zoneId, zoneId); // RangeError for an invalid zone id
  const stars = zoneStarPlacements(sky, zoneId, items);
  const createdAt = new Map<string, number>();
  for (const item of items) {
    if (item.zoneId !== zoneId || createdAt.has(item.id)) continue;
    createdAt.set(item.id, Date.parse(item.createdAt));
  }
  const aged: AgedStar[] = [];
  for (const star of stars) {
    const createdAtMs = createdAt.get(star.id);
    if (createdAtMs === undefined || !Number.isFinite(createdAtMs)) continue;
    const p = skyCoordToWorld(sky, star.coord, zoneId, zoneId);
    aged.push({ star, createdAtMs, id: star.id, x: p.x, y: p.y });
  }
  aged.sort(compareSkyStarAge);
  const edges: SkyConstellationEdge[] = [];
  for (let k = 1; k < aged.length; k++) {
    let best = 0;
    let bestD = Infinity;
    for (let j = 0; j < k; j++) {
      const dx = aged[k].x - aged[j].x;
      const dy = aged[k].y - aged[j].y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    }
    edges.push(Object.freeze({ from: aged[k].star, to: aged[best].star }));
  }
  return Object.freeze(edges);
}
