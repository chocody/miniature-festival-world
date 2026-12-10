import { NEW_YEAR_SKY } from "@/config/events/newYear.sky.config";
import type { PlanarZoneCoord } from "@/core/coordinates/PlanarGridCoord";
import { parsePersistableCoord } from "@/core/coordinates/validateCoord";
import { DEFAULT_STAR_APPEARANCE, parseStarAppearance } from "@/core/customization/starAppearance";
import { isSkySlot } from "@/core/ritual";
import {
  nearestFreeSkySlot,
  skySlotKey,
  skySlots,
  snapToSkySlot,
  type ConstellationSkyConfig,
} from "@/core/world/constellationSky";
import type { AppearanceJson } from "./creationTypes";
import type { ReleaseEventAdapter } from "./releaseAdapter";

/** New Year: a wish star lands on a slot of the sky (parametric, invariant A). Inert until the event is enabled (17.2/17.7). */
export function createNewYearReleaseAdapter(sky: ConstellationSkyConfig = NEW_YEAR_SKY): ReleaseEventAdapter {
  return {
    eventId: "new_year",
    rejectHint: "FLICK_TO_SKY",
    acceptsOrigin: (origin) => origin.kind === "pier" || origin.kind === "send",
    defaultCandidate: () => skySlots(sky)[0],
    async resolveLanding(candidate, ctx) {
      try {
        if (!isSkySlot(candidate)) return { landing: candidate, collided: false };
        const snapped = nearestFreeSkySlot(sky, candidate, []);
        if (snapped === null) return { landing: candidate, collided: false };
        const { zoneItems, zone } = ctx.readZone();
        const occupied: PlanarZoneCoord[] = [];
        if (zone !== null) {
          for (const item of zoneItems) {
            if (item.coord.mode === "PLANAR_ZONE") occupied.push(item.coord);
          }
        }
        const free = nearestFreeSkySlot(sky, candidate, occupied);
        // Zone full: the server opens the next zone.
        if (free === null) return { landing: snapped, collided: false };
        return { landing: free, collided: skySlotKey(free) !== skySlotKey(snapped) };
      } catch {
        return { landing: candidate, collided: false };
      }
    },
    buildCoord(landing) {
      if (!isSkySlot(landing)) throw new RangeError("new_year sends to a sky slot");
      // Fresh copy: slots are frozen cache entries. The server snaps (17.7).
      const coord = { mode: "PLANAR_ZONE" as const, u: landing.u, v: landing.v };
      const parsed = parsePersistableCoord(coord);
      if (!parsed.ok) throw new RangeError(parsed.reason);
      return coord;
    },
    didServerMove({ sent, final, finalZoneId, sentZoneId }) {
      if (sent.mode !== "PLANAR_ZONE" || final.mode !== "PLANAR_ZONE") return true;
      const s = snapToSkySlot(sky, sent) ?? sent;
      const f = snapToSkySlot(sky, final) ?? final;
      if (skySlotKey(s) !== skySlotKey(f)) return true;
      return sentZoneId != null && sentZoneId !== finalZoneId;
    },
    serializeAppearance(b) {
      const parsed = parseStarAppearance(b.starAppearance ?? DEFAULT_STAR_APPEARANCE);
      if (!parsed.ok) throw new RangeError(parsed.reason);
      return parsed.appearance as unknown as AppearanceJson;
    },
  };
}
