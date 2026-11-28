import type { FestivalEventId } from "./types";
import type { ZoneTopology } from "@/core/world/riverStretches";

/*
 * MFW-100: one per-event table picks the world scene kind and the zone topology, so FlowRoot and the zone pagination never
 * compare event ids. Type imports only (no three, no runtime dependency).
 */

/** "RIVER": the Loy Krathong endless river scene; "TREE": the Christmas growing tree scene. */
export type EventSceneKind = "RIVER" | "TREE";

export interface EventWorldSpec {
  readonly scene: EventSceneKind;
  readonly zoneTopology: ZoneTopology;
}

const RIVER_WORLD: EventWorldSpec = Object.freeze({ scene: "RIVER", zoneTopology: "ring" });
const TREE_WORLD: EventWorldSpec = Object.freeze({ scene: "TREE", zoneTopology: "linear" });

/** Scene kind and zone topology of every event. Frozen. */
export const EVENT_WORLDS: Readonly<Record<FestivalEventId, EventWorldSpec>> = Object.freeze({
  loy_krathong: RIVER_WORLD,
  christmas: TREE_WORLD,
  new_year: RIVER_WORLD,
  chinese_new_year: RIVER_WORLD,
  valentines: RIVER_WORLD,
  songkran: RIVER_WORLD,
  mid_autumn: RIVER_WORLD,
  halloween: RIVER_WORLD,
});

/** Zone topology of an event's world (the zone pagination resolves it per world session). */
export function eventZoneTopology(eventId: FestivalEventId): ZoneTopology {
  return EVENT_WORLDS[eventId].zoneTopology;
}
