/** Literals mirror app constants (no src/ imports, like zoneFixtures.ts); new-year-e2e-fixtures.test.ts pins each one. */

/** = newYearConfig.id */
export const NEW_YEAR_E2E_EVENT_ID = "new_year" as const;
/** The 6-zone sky directory of the L17 e2e cards (the AC's "6-zone sky directory"). */
export const NEW_YEAR_E2E_ZONE_COUNT = 6;
/** = ZONE_ID_MIN */
export const NEW_YEAR_E2E_FIRST_ZONE = 1;
/** = ZONE_ITEM_CAP */
export const NEW_YEAR_E2E_ZONE_LIMIT = 80;
/** = ZONES_API_PATH */
export const NEW_YEAR_E2E_ZONES_PATH = "/api/zones";
/** = CREATIONS_API_PATH */
export const NEW_YEAR_E2E_CREATIONS_PATH = "/api/creations";
/** The server clock route; no app constant until 17.21 (MFW-146). */
export const NEW_YEAR_E2E_TIME_PATH = "/api/time";
/** = SKY_SLOT_UV_DENOMINATOR */
export const NEW_YEAR_E2E_SLOT_UV_DENOMINATOR = 4096;
/** = SKY_SLOT_TABLE (integer [uq, vq] pairs over the denominator; slot index = position) */
export const NEW_YEAR_E2E_SLOT_TABLE: readonly (readonly [number, number])[] = Object.freeze([
  [153, 253], [642, 290], [1126, 286], [1678, 214], [2210, 228], [2725, 254], [3224, 298], [3754, 224],
  [407, 757], [870, 749], [1436, 795], [1878, 761], [2450, 786], [2936, 783], [3459, 777], [3977, 732],
  [102, 1307], [600, 1301], [1112, 1249], [1673, 1227], [2182, 1325], [2718, 1316], [3241, 1250], [3724, 1298],
  [406, 1784], [911, 1813], [1421, 1820], [1889, 1770], [2448, 1834], [2954, 1804], [3462, 1789], [3970, 1784],
  [88, 2277], [645, 2253], [1164, 2331], [1643, 2328], [2166, 2338], [2651, 2320], [3191, 2297], [3679, 2312],
  [358, 2853], [871, 2836], [1402, 2809], [1926, 2777], [2390, 2826], [2903, 2827], [3455, 2840], [3952, 2775],
  [100, 3340], [670, 3362], [1176, 3289], [1695, 3341], [2164, 3320], [2660, 3310], [3206, 3299], [3769, 3342],
  [346, 3795], [879, 3896], [1399, 3859], [1924, 3799], [2434, 3862], [2945, 3896], [3510, 3866], [3963, 3867],
]);
/** = skyZoneCapacity(NEW_YEAR_SKY) */
export const NEW_YEAR_E2E_ZONE_CAPACITY = NEW_YEAR_E2E_SLOT_TABLE.length;
/** The newest zone of the directory; the full zone by default. */
export const NEW_YEAR_E2E_FULL_ZONE_ID = NEW_YEAR_E2E_ZONE_COUNT;
/** = STAR_DESIGN_IDS */
export const NEW_YEAR_E2E_STAR_DESIGNS = Object.freeze(["star_classic_01", "star_sparkle_01", "star_comet_01"] as const);
/** Inside newYearConfig.dateWindows[0]. */
export const NEW_YEAR_E2E_CREATED_AT = "2026-12-28T00:00:00.000Z";
/** Far-future value, same as zoneFixtures.ts. */
export const NEW_YEAR_E2E_EXPIRES_AT = "2099-01-01T00:00:00.000Z";
/** 23:59:00 on 31 Dec, Thai time: 60 s before the plan B.2 countdown target. */
export const NEW_YEAR_E2E_SERVER_NOW = "2026-12-31T16:59:00.000Z";

/** Shape of ZoneDirectoryResponse. */
export interface NewYearDirectoryBody {
  eventId: typeof NEW_YEAR_E2E_EVENT_ID;
  zoneCount: number;
}

/** Shape of PublicCreation for a star. */
export interface NewYearStarItem {
  id: string;
  eventId: typeof NEW_YEAR_E2E_EVENT_ID;
  zoneId: number;
  appearance: { design: (typeof NEW_YEAR_E2E_STAR_DESIGNS)[number] };
  coord: { mode: "PLANAR_ZONE"; u: number; v: number };
  publicWishText: null;
  createdAt: string;
  expiresAt: string;
  displayName: null;
}

/** Shape of PublicZoneResponse. */
export interface NewYearZoneBody {
  eventId: typeof NEW_YEAR_E2E_EVENT_ID;
  zoneId: number;
  limit: number;
  items: NewYearStarItem[];
}

/** Shape of the GET /api/time body (17.21). */
export interface NewYearTimeBody {
  now: string;
}

const ITEM_ID_ZONE_STRIDE = 1000;
const ITEM_ID_PAD = 12;

function assertZone(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < NEW_YEAR_E2E_FIRST_ZONE) {
    throw new RangeError(`${label} must be a safe integer >= ${NEW_YEAR_E2E_FIRST_ZONE}, got ${String(value)}`);
  }
}

function assertIntegerIn(value: number, min: number, max: number, label: string): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} must be an integer in [${min}, ${max}], got ${String(value)}`);
  }
}

export function makeNewYearDirectoryBody(zoneCount: number = NEW_YEAR_E2E_ZONE_COUNT): NewYearDirectoryBody {
  assertZone(zoneCount, "zoneCount");
  return { eventId: NEW_YEAR_E2E_EVENT_ID, zoneCount };
}

/** The 6-zone directory fixture. */
export const NEW_YEAR_E2E_DIRECTORY = Object.freeze(makeNewYearDirectoryBody());

/** Variant nibble 9 keeps these ids apart from the Loy fixture ids (8). */
export function newYearE2eItemId(zoneId: number, slotIndex: number): string {
  return `00000000-0000-4000-9000-${String(zoneId * ITEM_ID_ZONE_STRIDE + slotIndex).padStart(ITEM_ID_PAD, "0")}`;
}

export function makeNewYearStarItem(zoneId: number, slotIndex: number): NewYearStarItem {
  assertZone(zoneId, "zoneId");
  assertIntegerIn(slotIndex, 0, NEW_YEAR_E2E_ZONE_CAPACITY - 1, "slotIndex");
  const [uq, vq] = NEW_YEAR_E2E_SLOT_TABLE[slotIndex];
  return {
    id: newYearE2eItemId(zoneId, slotIndex),
    eventId: NEW_YEAR_E2E_EVENT_ID,
    zoneId,
    appearance: { design: NEW_YEAR_E2E_STAR_DESIGNS[slotIndex % NEW_YEAR_E2E_STAR_DESIGNS.length] },
    coord: { mode: "PLANAR_ZONE", u: uq / NEW_YEAR_E2E_SLOT_UV_DENOMINATOR, v: vq / NEW_YEAR_E2E_SLOT_UV_DENOMINATOR },
    publicWishText: null,
    createdAt: NEW_YEAR_E2E_CREATED_AT,
    expiresAt: NEW_YEAR_E2E_EXPIRES_AT,
    displayName: null,
  };
}

/** A zone body with the first `count` slots occupied (empty by default). */
export function makeNewYearZoneBody(zoneId: number, count = 0): NewYearZoneBody {
  assertZone(zoneId, "zoneId");
  assertIntegerIn(count, 0, NEW_YEAR_E2E_ZONE_CAPACITY, "count");
  const items: NewYearStarItem[] = [];
  for (let i = 0; i < count; i += 1) items.push(makeNewYearStarItem(zoneId, i));
  return { eventId: NEW_YEAR_E2E_EVENT_ID, zoneId, limit: NEW_YEAR_E2E_ZONE_LIMIT, items };
}

/** Every star slot occupied. */
export function makeNewYearFullZoneBody(zoneId: number = NEW_YEAR_E2E_FULL_ZONE_ID): NewYearZoneBody {
  return makeNewYearZoneBody(zoneId, NEW_YEAR_E2E_ZONE_CAPACITY);
}

export function makeNewYearTimeBody(now: string = NEW_YEAR_E2E_SERVER_NOW): NewYearTimeBody {
  if (Number.isNaN(Date.parse(now)) || new Date(now).toISOString() !== now) {
    throw new RangeError(`now must be a canonical UTC ISO string with milliseconds, got ${String(now)}`);
  }
  return { now };
}
