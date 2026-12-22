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
/** = TIME_API_PATH */
export const NEW_YEAR_E2E_TIME_PATH = "/api/time";
/** = SKY_SLOT_UV_DENOMINATOR */
export const NEW_YEAR_E2E_SLOT_UV_DENOMINATOR = 4096;
/** = SKY_SLOT_TABLE (integer [uq, vq] pairs over the denominator; slot index = position) */
export const NEW_YEAR_E2E_SLOT_TABLE: readonly (readonly [number, number])[] = Object.freeze([
  [3908, 2221], [890, 1860], [1476, 1942], [3250, 2663], [3560, 2725], [842, 2720], [2513, 1274], [535, 2542],
  [2144, 2675], [647, 1099], [1576, 897], [2944, 1865], [1718, 2123], [2468, 2974], [3143, 3583], [1049, 803],
  [2411, 2123], [2512, 462], [1839, 2974], [2270, 864], [2842, 486], [545, 3668], [3423, 3246], [340, 2105],
  [308, 3411], [2650, 3581], [1207, 3855], [2003, 2058], [1353, 2777], [1716, 3654], [3638, 561], [313, 1223],
  [3295, 1695], [3871, 952], [1745, 1430], [2775, 1282], [191, 696], [1135, 1400], [1274, 535], [2112, 3647],
  [3377, 576], [3770, 3412], [504, 593], [1038, 3167], [3697, 1747], [1979, 1027], [2216, 1615], [2803, 2585],
  [1117, 2520], [1428, 3561], [794, 3844], [147, 2688], [2654, 1893], [529, 1699], [3083, 699], [2989, 2981],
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
