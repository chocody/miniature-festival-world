import { ZONE_ID_MIN } from "@/config/world.config";
import { linearZoneCount } from "@/core/world/riverStretches";

export interface BandGaugeMark {
  readonly band: number;
  readonly fraction: number;
}
export interface BandGaugeModel {
  readonly bandCount: number;
  readonly band: number;
  /** 0 = top (band 1, the star), 1 = bottom (band bandCount, the newest). */
  readonly thumbFraction: number;
  /** Ascending band, unique. */
  readonly marks: readonly BandGaugeMark[];
}

const isBand = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= ZONE_ID_MIN;

/** MFW-110: pure model of the vertical band gauge. Null (never throws) when there is nothing to show (fewer than two bands, bad input). */
export function describeBandGauge(
  zoneCount: number | null,
  currentZoneId: number | null,
  ownedBands: readonly number[],
): BandGaugeModel | null {
  if (!isBand(currentZoneId)) return null;
  if (zoneCount !== null && !isBand(zoneCount)) return null;
  const bandCount = linearZoneCount(zoneCount, currentZoneId);
  if (bandCount < 2) return null;
  const fraction = (b: number) => (b - ZONE_ID_MIN) / (bandCount - ZONE_ID_MIN);
  const unique = [...new Set(ownedBands.filter((b) => isBand(b) && b <= bandCount))].sort((a, b) => a - b);
  const marks = Object.freeze(unique.map((band) => Object.freeze({ band, fraction: fraction(band) })));
  return Object.freeze({ bandCount, band: currentZoneId, thumbFraction: fraction(currentZoneId), marks });
}
