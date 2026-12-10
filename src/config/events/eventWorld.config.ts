import type { FestivalEventId } from "./types";
import type { ZoneTopology } from "@/core/world/riverStretches";
import type { FireworkStyle } from "../gimmicks.config";

/*
 * MFW-100: one per-event table picks the world scene kind and the zone topology, so FlowRoot and the zone pagination never
 * compare event ids. Type imports only (no three, no runtime dependency).
 */

/** "RIVER": the Loy Krathong endless river scene; "TREE": the Christmas growing tree scene; "SKY": the New Year night sky (MFW-140). */
export type EventSceneKind = "RIVER" | "TREE" | "SKY";

export interface EventWorldSpec {
  readonly scene: EventSceneKind;
  readonly zoneTopology: ZoneTopology;
  /** MFW-140: the world has no day light (New Year, N6): FlowRoot hides the day / night switch. */
  readonly nightOnly: boolean;
  /** MFW-137: false = the camera has no orbit, so FlowRoot hides the rotate button (New Year's sky pans only). */
  readonly cameraOrbit: boolean;
  /**
   * MFW-164 (owner 2026-12-10): true = the world has both fireworks and sky lanterns, so FlowRoot shows the sky launch switch (Loy
   * Krathong). false = fireworks only, no switch (Christmas, New Year).
   */
  readonly skyLaunchChoice: boolean;
  /** MFW-164: the firework look — "classic" (Loy Krathong), "snow" (Christmas), "stars" (New Year). */
  readonly fireworkStyle: FireworkStyle;
}

const RIVER_WORLD: EventWorldSpec = Object.freeze({
  scene: "RIVER",
  zoneTopology: "ring",
  nightOnly: false,
  cameraOrbit: true,
  skyLaunchChoice: true,
  fireworkStyle: "classic",
});
const TREE_WORLD: EventWorldSpec = Object.freeze({
  scene: "TREE",
  zoneTopology: "linear",
  nightOnly: false,
  cameraOrbit: true,
  skyLaunchChoice: false,
  fireworkStyle: "snow",
});
const SKY_WORLD: EventWorldSpec = Object.freeze({
  scene: "SKY",
  zoneTopology: "linear",
  nightOnly: true,
  cameraOrbit: false,
  skyLaunchChoice: false,
  fireworkStyle: "stars",
});

/** Scene kind and zone topology of every event. Frozen. */
export const EVENT_WORLDS: Readonly<Record<FestivalEventId, EventWorldSpec>> = Object.freeze({
  loy_krathong: RIVER_WORLD,
  christmas: TREE_WORLD,
  new_year: SKY_WORLD,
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
