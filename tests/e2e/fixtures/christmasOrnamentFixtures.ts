import { CHRISTMAS_E2E_BAND_LIMIT, CHRISTMAS_E2E_EVENT_ID, CHRISTMAS_E2E_FIRST_BAND, type ChristmasBandBody } from "./christmasFixtures";

/*
 * MFW-104 ornaments-on-the-tree e2e literals. No src/ imports (like christmasFixtures.ts);
 * tests/unit/christmas-ornament-e2e-fixtures.test.ts pins each literal to its app constant.
 */

/** = ORNAMENT_DESIGN_IDS */
export const CHRISTMAS_E2E_ORNAMENT_DESIGNS = ["ball_01", "star_01", "bow_01", "bell_01", "stocking_01", "gift_01"] as const;

export interface ChristmasE2eSlotRow {
  readonly heightRatio: number;
  readonly count: number;
  readonly angleOffsetDeg: number;
}

/** = CHRISTMAS_TREE.crownTiers[t].rows, top-down (band 1). */
export const CHRISTMAS_E2E_CROWN_ROWS: readonly (readonly ChristmasE2eSlotRow[])[] = [
  [{ heightRatio: 0.375, count: 4, angleOffsetDeg: 45 }],
  [{ heightRatio: 0.3125, count: 7, angleOffsetDeg: 0 }],
  [
    { heightRatio: 0.6875, count: 7, angleOffsetDeg: 25 },
    { heightRatio: 0.25, count: 9, angleOffsetDeg: 0 },
  ],
  [
    { heightRatio: 0.6875, count: 10, angleOffsetDeg: 18 },
    { heightRatio: 0.25, count: 12, angleOffsetDeg: 0 },
  ],
  [
    { heightRatio: 0.625, count: 12, angleOffsetDeg: 15 },
    { heightRatio: 0.1875, count: 14, angleOffsetDeg: 0 },
  ],
];
/** = CHRISTMAS_TREE.skirtTier.rows */
export const CHRISTMAS_E2E_SKIRT_ROWS: readonly ChristmasE2eSlotRow[] = [
  { heightRatio: 0.625, count: 12, angleOffsetDeg: 15 },
  { heightRatio: 0.1875, count: 14, angleOffsetDeg: 0 },
];
/** = CHRISTMAS_TREE.skirtTiersPerBand */
export const CHRISTMAS_E2E_SKIRT_TIERS_PER_BAND = 3;

/** = DROP_TO_LOW_FPS_THRESHOLD */
export const CHRISTMAS_E2E_DROP_TO_LOW_FPS = 20;
/** = FPS_WARMUP_MS */
export const CHRISTMAS_E2E_FPS_WARMUP_MS = 2_000;
/** = FPS_SUSTAIN_MS */
export const CHRISTMAS_E2E_FPS_SAMPLE_MS = 5_000;

/** = CHRISTMAS_ORNAMENTS_GROUP_NAME */
export const CHRISTMAS_E2E_ORNAMENTS_GROUP_NAME = "christmas-ornaments";
/** = christmasOrnamentBatchName(d) without the design id */
export const CHRISTMAS_E2E_ORNAMENT_BATCH_PREFIX = "christmas-ornaments-";
/** = ORNAMENT_SOURCE_USERDATA_KEY */
export const CHRISTMAS_E2E_ORNAMENT_SOURCE_KEY = "ornamentSource";
/** = ORNAMENT_LOD_USERDATA_KEY */
export const CHRISTMAS_E2E_ORNAMENT_LOD_KEY = "ornamentLod";
/** = ORNAMENT_BANDS_USERDATA_KEY */
export const CHRISTMAS_E2E_ORNAMENT_BANDS_KEY = "ornamentBands";

/** = CHRISTMAS_COPY.zoneNav.upstream */
export const CHRISTMAS_E2E_UPSTREAM_LABEL = "ชั้นก่อนหน้า";
/** = KRATHONG_MODELS_READY_TIMEOUT_MS in tests/e2e/helpers/sceneProbe.ts (the krathong-models wait). */
export const CHRISTMAS_E2E_ORNAMENTS_READY_TIMEOUT_MS = 20_000;

export interface ChristmasE2eSlot {
  readonly mode: "CYLINDRICAL_SURFACE";
  readonly tierId: number;
  readonly angleDeg: number;
  readonly heightRatio: number;
}

/** The slot lattice of a band, in slotsOfBand order: tiers ascending, rows in order, k = 0..count−1. */
export function christmasE2eBandSlots(band: number): ChristmasE2eSlot[] {
  if (!Number.isSafeInteger(band) || band < CHRISTMAS_E2E_FIRST_BAND) throw new RangeError(`band must be >= 1, got ${band}`);
  const tiers: { tierId: number; rows: readonly ChristmasE2eSlotRow[] }[] =
    band === CHRISTMAS_E2E_FIRST_BAND
      ? CHRISTMAS_E2E_CROWN_ROWS.map((rows, tierId) => ({ tierId, rows }))
      : Array.from({ length: CHRISTMAS_E2E_SKIRT_TIERS_PER_BAND }, (_, i) => ({
          tierId: CHRISTMAS_E2E_CROWN_ROWS.length + (band - CHRISTMAS_E2E_FIRST_BAND - 1) * CHRISTMAS_E2E_SKIRT_TIERS_PER_BAND + i,
          rows: CHRISTMAS_E2E_SKIRT_ROWS,
        }));
  const out: ChristmasE2eSlot[] = [];
  for (const { tierId, rows } of tiers) {
    for (const { heightRatio, count, angleOffsetDeg } of rows) {
      for (let k = 0; k < count; k++) {
        // Exact expression of slotsOfBand (identical doubles).
        const angleDeg = angleOffsetDeg + (k * 360) / count;
        out.push({ mode: "CYLINDRICAL_SURFACE", tierId, angleDeg, heightRatio });
      }
    }
  }
  return out;
}

/** A full band: one public ornament per slot, the six designs cycling. */
export function makeChristmasFullBandBody(band: number): ChristmasBandBody {
  const items = christmasE2eBandSlots(band).map((coord, i) => ({
    id: `e2e-ornament-${band}-${i}`,
    eventId: CHRISTMAS_E2E_EVENT_ID,
    zoneId: band,
    appearance: { design: CHRISTMAS_E2E_ORNAMENT_DESIGNS[i % CHRISTMAS_E2E_ORNAMENT_DESIGNS.length] },
    coord,
    publicWishText: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    expiresAt: "2027-01-20T00:00:00.000Z",
    displayName: null,
  }));
  return { eventId: CHRISTMAS_E2E_EVENT_ID, zoneId: band, limit: CHRISTMAS_E2E_BAND_LIMIT, items };
}

/** GitHub Actions sets this to "true" (the local / loop verify sets only CI=1). */
export const CHRISTMAS_E2E_RECORD_FPS_ENV = "GITHUB_ACTIONS";

/**
 * CE1 FPS policy (owner decision 2026-12-02, "record in CI, assert locally"): on GitHub Actions, whose SwiftShader runner is
 * noisy and about 2× slower, the FPS is recorded (annotation + attachment) and not asserted. Everywhere else, including the
 * local / loop full verify with CI=1 that runs before every merge, both readings must be > CHRISTMAS_E2E_DROP_TO_LOW_FPS.
 * Exactly GITHUB_ACTIONS === "true"; nothing else switches it.
 */
export function recordsFpsOnly(env: Readonly<Record<string, string | undefined>>): boolean {
  return env[CHRISTMAS_E2E_RECORD_FPS_ENV] === "true";
}
