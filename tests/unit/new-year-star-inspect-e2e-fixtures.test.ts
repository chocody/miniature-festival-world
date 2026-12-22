// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_COPY } from "../../src/config/events/newYear.copy";
import { NEW_YEAR_SKY } from "../../src/config/events/newYear.sky.config";
import { STAR_IDS_USERDATA_KEY } from "../../src/components/canvas3d/newYear/newYearStarBatches";
import { toClientPublicCreation } from "../../src/services/api/zoneClient";
import { NEW_YEAR_E2E_SLOT_TABLE, NEW_YEAR_E2E_ZONE_CAPACITY } from "../e2e/fixtures/newYearFixtures";
import {
  NEW_YEAR_E2E_FIND_MY_FOUND_TEXT,
  NEW_YEAR_E2E_FIND_MY_SLOT,
  NEW_YEAR_E2E_FIND_MY_ZONE,
  NEW_YEAR_E2E_INSPECT_DIALOG_TITLE,
  NEW_YEAR_E2E_INSPECT_MIN_V,
  NEW_YEAR_E2E_REVEAL_LABEL,
  NEW_YEAR_E2E_STAR_IDS_KEY,
  NEW_YEAR_E2E_VISIT_LABEL,
  makeNewYearInspectZoneBody,
  newYearInspectWish,
} from "../e2e/fixtures/newYearStarInspectFixtures";

describe("new year star inspect e2e fixtures (MFW-145)", () => {
  it("NSF1 each mirrored literal equals its app constant", () => {
    expect(NEW_YEAR_E2E_STAR_IDS_KEY).toBe(STAR_IDS_USERDATA_KEY);
    expect(NEW_YEAR_E2E_VISIT_LABEL).toBe(NEW_YEAR_COPY.create.visit);
    expect(NEW_YEAR_E2E_INSPECT_DIALOG_TITLE).toBe(NEW_YEAR_COPY.inspect.dialogTitle);
    expect(NEW_YEAR_E2E_REVEAL_LABEL).toBe(NEW_YEAR_COPY.ownerWish.reveal);
    expect(NEW_YEAR_E2E_FIND_MY_FOUND_TEXT).toBe(NEW_YEAR_COPY.myCreations.found);
  });

  it("NSF2 the Find My slot is central; every served item passes the client allowlist; wishes follow the slot", () => {
    const [uq] = NEW_YEAR_E2E_SLOT_TABLE[NEW_YEAR_E2E_FIND_MY_SLOT];
    const u = uq / 4096;
    expect(Math.abs(u * NEW_YEAR_SKY.zoneWidth - NEW_YEAR_SKY.zoneWidth / 2)).toBeLessThanOrEqual(0.5);
    // As the first two rows of the old table were left out: half of the zone or more remains.
    expect(NEW_YEAR_E2E_SLOT_TABLE.filter(([, vq]) => vq / 4096 >= NEW_YEAR_E2E_INSPECT_MIN_V).length).toBeGreaterThanOrEqual(NEW_YEAR_E2E_ZONE_CAPACITY / 2);

    const closed = new Set<string>();
    const open = makeNewYearInspectZoneBody(NEW_YEAR_E2E_FIND_MY_ZONE, closed);
    closed.add(open.items[3].id);
    const body = makeNewYearInspectZoneBody(NEW_YEAR_E2E_FIND_MY_ZONE, closed);
    expect(body.items).toHaveLength(NEW_YEAR_E2E_ZONE_CAPACITY);
    body.items.forEach((item, i) => {
      expect(toClientPublicCreation(item, "new_year", NEW_YEAR_E2E_FIND_MY_ZONE)).not.toBeNull();
      expect(item.publicWishText).toBe(i === 3 ? null : newYearInspectWish(i));
    });
  });
});
