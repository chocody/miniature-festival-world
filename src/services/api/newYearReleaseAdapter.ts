import { SKY_SEND_DEFAULT_SPOT } from "@/config/events/newYear.send.config";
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
  spreadFreeSkySlot,
  type ConstellationSkyConfig,
} from "@/core/world/constellationSky";
import type { AppearanceJson } from "./creationTypes";
import type { ReleaseEventAdapter, ReleaseLandingContext } from "./releaseAdapter";

/** The star coords of the loaded zone. */
function occupiedSlots(ctx: ReleaseLandingContext): readonly PlanarZoneCoord[] {
  const { zoneItems, zone } = ctx.readZone();
  if (zone === null) return [];
  return zoneItems.flatMap((item) => (item.coord.mode === "PLANAR_ZONE" ? [item.coord] : []));
}

/** New Year: a wish star lands on a slot of the sky (parametric, invariant A). Inert until the event is enabled (17.2/17.7). */
export function createNewYearReleaseAdapter(
  sky: ConstellationSkyConfig = NEW_YEAR_SKY,
  random: () => number = Math.random,
): ReleaseEventAdapter {
  return {
    eventId: "new_year",
    rejectHint: "FLICK_TO_SKY",
    acceptsOrigin: (origin) => origin.kind === "pier" || origin.kind === "send",
    // MFW-178: a send without a scene (no ghost) takes a spread-out free slot, so those stars do not gather in one place.
    defaultCandidate: (ctx) =>
      spreadFreeSkySlot(sky, occupiedSlots(ctx), random(), SKY_SEND_DEFAULT_SPOT.spread) ?? skySlots(sky)[0],
    async resolveLanding(candidate, ctx) {
      try {
        if (!isSkySlot(candidate)) return { landing: candidate, collided: false };
        const snapped = nearestFreeSkySlot(sky, candidate, []);
        if (snapped === null) return { landing: candidate, collided: false };
        const free = nearestFreeSkySlot(sky, candidate, occupiedSlots(ctx));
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
