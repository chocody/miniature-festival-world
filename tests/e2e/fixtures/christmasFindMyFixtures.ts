import type { ChristmasBandBody } from "./christmasFixtures";
import { makeChristmasFullBandBody } from "./christmasOrnamentFixtures";
import { seededCreationId } from "../helpers/christmasNavigator";

/*
 * MFW-111 (backlog 16.25) Find My on the tree. No src/ imports: tests/unit/christmas-find-my-e2e-fixtures.test.ts pins the literals
 * to the app constants.
 */

/** The band of this device's ornament (the 12-band fixture opens at band 12). */
export const CHRISTMAS_E2E_FIND_MY_BAND = 2;
/** Slot index of the own ornament in band 2: angle 15 + 6 × 30 = 195° (from yaw 0 the shorter way is −165°). */
export const CHRISTMAS_E2E_FIND_MY_SLOT_INDEX = 6;
/** = ORNAMENT_IDS_USERDATA_KEY (each ornament batch's creation ids). */
export const CHRISTMAS_E2E_ORNAMENT_IDS_KEY = "ornamentIds";
/** Same design as the own ornament (slot 0 and slot 6 both cycle to the first design): the unmarked size reference. */
export const CHRISTMAS_E2E_FIND_MY_SIBLING_ID = "e2e-ornament-2-0";
/** = christmas.copy.ts myCreations status "found". */
export const CHRISTMAS_E2E_FIND_MY_FOUND_TEXT = "พบของประดับของคุณแล้ว";

/** A full band; in band 2 the ornament at CHRISTMAS_E2E_FIND_MY_SLOT_INDEX is this device's (seededCreationId(2)). */
export function makeChristmasFindMyBandBody(band: number): ChristmasBandBody {
  const body = makeChristmasFullBandBody(band);
  if (band !== CHRISTMAS_E2E_FIND_MY_BAND) return body;
  const items = body.items.map((item, i) =>
    i === CHRISTMAS_E2E_FIND_MY_SLOT_INDEX ? { ...item, id: seededCreationId(CHRISTMAS_E2E_FIND_MY_BAND) } : item,
  );
  return { ...body, items };
}
