import type { ChristmasBandBody } from "./christmasFixtures";
import { makeChristmasFullBandBody } from "./christmasOrnamentFixtures";

/*
 * MFW-112 ornament bubble / own popup e2e literals. No src/ imports (like christmasFixtures.ts);
 * tests/unit/christmas-inspect-e2e-fixtures.test.ts pins each mirrored literal to its app constant.
 */

/** = MY_CREATIONS_STORAGE_KEY */
export const CHRISTMAS_E2E_MY_CREATIONS_STORAGE_KEY = "mfw:myCreations:v1";
/** = DEVICE_OWNER_TOKEN_STORAGE_KEY */
export const CHRISTMAS_E2E_OWNER_TOKEN_STORAGE_KEY = "mfw:deviceOwnerToken:v1";
/** = OWNER_WISH_REVEAL_PATH */
export const CHRISTMAS_E2E_PRIVATE_WISH_PATH = "/api/private-wish";
/** = ORNAMENT_IDS_USERDATA_KEY */
export const CHRISTMAS_E2E_ORNAMENT_IDS_KEY = "ornamentIds";
/** = CHRISTMAS_COPY.inspect.dialogTitle */
export const CHRISTMAS_E2E_INSPECT_DIALOG_TITLE = "ของประดับบนต้นคริสต์มาส";
/** = CHRISTMAS_COPY.ownerWish.reveal */
export const CHRISTMAS_E2E_REVEAL_LABEL = "อ่านคำอธิษฐานส่วนตัว";
/** = DISPLAY_NAME_FALLBACK */
export const CHRISTMAS_E2E_DISPLAY_NAME_FALLBACK = "ไม่ระบุชื่อ";
/** = TREE_ORNAMENT_HIT_RADIUS × 2 × the default framing zoom, rounded (about 51 px at 390 px, MFW-112 spec): the tap separation. */
export const CHRISTMAS_E2E_ORNAMENT_TAP_SEPARATION_PX = 51;

/** The private wish the mocked POST /api/private-wish returns (test data only). */
export const E2E_PRIVATE_WISH = "คำอธิษฐานลับ e2e";

/** Lowercase uuid of item `index` of `band` (MY_CREATION_ID_PATTERN; unique over bands < 65536 and indexes < 2^32). */
export function christmasInspectItemId(band: number, index: number): string {
  return `e2e0c0de-0000-4000-8000-${band.toString(16).padStart(4, "0")}${index.toString(16).padStart(8, "0")}`;
}

/** The public wish of item `index`. */
export const christmasInspectWish = (index: number): string => `ขอให้สุขสันต์ ${index}`;

/**
 * A full band (makeChristmasFullBandBody) with uuid ids and an open wish on every item, except the ids in `closedIds`
 * (served with a closed wish: the owner's reveal shows only while the wish is closed).
 */
export function makeChristmasInspectBandBody(band: number, closedIds: ReadonlySet<string> = new Set()): ChristmasBandBody {
  const body = makeChristmasFullBandBody(band);
  const items = body.items.map((item, i) => {
    const id = christmasInspectItemId(band, i);
    return { ...(item as Record<string, unknown>), id, publicWishText: closedIds.has(id) ? null : christmasInspectWish(i) };
  });
  return { ...body, items };
}
