// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NEW_YEAR_SHOOTING_STAR_COPY } from "../../src/config/events/newYear.copy";
import {
  NEW_YEAR_SHOOTING_STAR_MOTION,
  NEW_YEAR_SHOOTING_STAR_NAME,
  NEW_YEAR_SHOOTING_STAR_TIMING,
} from "../../src/config/events/newYear.shootingStar.config";
import { GIFT_WISH } from "../../src/config/giftWish.config";
import { INSPECT_POPUP_COPY } from "../../src/config/inspect.config";
import * as E2E from "../e2e/fixtures/newYearShootingStarFixtures";

describe("new year shooting star e2e fixtures (MFW-176)", () => {
  it("SE1 the literals equal their app values", () => {
    expect(E2E.E2E_SHOOTING_STAR_NAME).toBe(NEW_YEAR_SHOOTING_STAR_NAME);
    expect(E2E.E2E_SHOOTING_STAR_BUTTON_NAME).toBe(NEW_YEAR_SHOOTING_STAR_COPY.button);
    expect(E2E.E2E_SHOOTING_STAR_EMPTY).toBe(NEW_YEAR_SHOOTING_STAR_COPY.empty);
    expect(E2E.E2E_SHOOTING_STAR_FIRST_MAX_MS).toBe(NEW_YEAR_SHOOTING_STAR_TIMING.firstMs.max);
    expect(E2E.E2E_SHOOTING_STAR_GAP_MS).toEqual(NEW_YEAR_SHOOTING_STAR_TIMING.gapMs);
    expect(E2E.E2E_SHOOTING_STAR_CROSS_MS).toBe(NEW_YEAR_SHOOTING_STAR_MOTION.crossMs);
    expect(E2E.E2E_SHOOTING_STAR_MAX_LOADS).toBe(GIFT_WISH.maxZoneLoads);
    expect(E2E.E2E_SHOOTING_STAR_REPORT_LABEL).toBe(INSPECT_POPUP_COPY.report);
  });
});
