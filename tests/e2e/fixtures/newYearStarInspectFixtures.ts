import { makeNewYearFullZoneBody, type NewYearZoneBody } from "./newYearFixtures";

/*
 * MFW-145 star bubble / own popup / visit e2e literals. No src/ imports (like newYearFixtures.ts);
 * tests/unit/new-year-star-inspect-e2e-fixtures.test.ts pins each mirrored literal to its app constant.
 */

/** = STAR_IDS_USERDATA_KEY */
export const NEW_YEAR_E2E_STAR_IDS_KEY = "starIds";
/** = NEW_YEAR_COPY.create.visit */
export const NEW_YEAR_E2E_VISIT_LABEL = "ดูท้องฟ้า";
/** = NEW_YEAR_COPY.inspect.dialogTitle */
export const NEW_YEAR_E2E_INSPECT_DIALOG_TITLE = "ดาวบนท้องฟ้า";
/** = NEW_YEAR_COPY.ownerWish.reveal */
export const NEW_YEAR_E2E_REVEAL_LABEL = "อ่านคำอธิษฐานส่วนตัว";
/** = NEW_YEAR_COPY.myCreations.found */
export const NEW_YEAR_E2E_FIND_MY_FOUND_TEXT = "พบดาวของคุณแล้ว";

/** Test choices: the own star of the visit e2e sits in zone 2, in the central slot (x ≈ −0.14 world units, in view without a pan). */
export const NEW_YEAR_E2E_FIND_MY_ZONE = 2;
export const NEW_YEAR_E2E_FIND_MY_SLOT = 27;
/** The inspect e2e taps stars at or above this v: the lower ones are nearest the sculpture proxy. */
export const NEW_YEAR_E2E_INSPECT_MIN_V = 0.43;

/** The public wish of the star in slot `i`. */
export const newYearInspectWish = (i: number): string => `สวัสดีปีใหม่ ${i}`;

/** The full zone body with an open wish on every star, except the ids in `closedIds` (the owner's reveal shows only while the wish is closed). */
export function makeNewYearInspectZoneBody(zone: number, closedIds: ReadonlySet<string> = new Set()): NewYearZoneBody {
  const body = makeNewYearFullZoneBody(zone);
  const items = body.items.map((item, i) => ({
    ...item,
    publicWishText: closedIds.has(item.id) ? null : newYearInspectWish(i),
  }));
  // The fixture type pins publicWishText to null; the served body carries the open wishes.
  return { ...body, items } as unknown as NewYearZoneBody;
}
