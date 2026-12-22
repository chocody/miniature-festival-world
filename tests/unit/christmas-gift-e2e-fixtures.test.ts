// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_GIFT_COPY } from "../../src/config/events/christmas.copy";
import { GIFT_WISH } from "../../src/config/giftWish.config";
import { INSPECT_POPUP_COPY } from "../../src/config/inspect.config";
import {
  CHRISTMAS_E2E_GIFT_BUTTON_NAME,
  CHRISTMAS_E2E_GIFT_EMPTY,
  CHRISTMAS_E2E_GIFT_FAILED,
  CHRISTMAS_E2E_GIFT_MAX_LOADS,
  CHRISTMAS_E2E_REPORT_LABEL,
} from "../e2e/fixtures/christmasGiftFixtures";

describe("christmas gift e2e fixtures (MFW-175)", () => {
  it("GE1 the literals equal their app values", () => {
    expect({ button: CHRISTMAS_E2E_GIFT_BUTTON_NAME, empty: CHRISTMAS_E2E_GIFT_EMPTY, failed: CHRISTMAS_E2E_GIFT_FAILED }).toEqual(CHRISTMAS_GIFT_COPY);
    expect(CHRISTMAS_E2E_GIFT_MAX_LOADS).toBe(GIFT_WISH.maxZoneLoads);
    expect(CHRISTMAS_E2E_REPORT_LABEL).toBe(INSPECT_POPUP_COPY.report);
  });
});
