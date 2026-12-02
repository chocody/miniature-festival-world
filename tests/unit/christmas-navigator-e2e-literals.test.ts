// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_COPY } from "@/config/events/christmas.copy";
import { MIN_TOUCH_TARGET_PX } from "@/config/customizer.config";
import { MY_CREATION_ID_PATTERN } from "@/config/myCreations.config";
import {
  CHRISTMAS_E2E_NAV_DOWN,
  CHRISTMAS_E2E_NAV_MIN_TARGET_PX,
  CHRISTMAS_E2E_NAV_UP,
  seededCreationId,
} from "../e2e/helpers/christmasNavigator";

describe("christmas navigator e2e literals (MFW-110)", () => {
  it("EL1 the literals equal the app constants", () => {
    expect(CHRISTMAS_E2E_NAV_UP).toBe(CHRISTMAS_COPY.zoneNav.vertical!.up);
    expect(CHRISTMAS_E2E_NAV_DOWN).toBe(CHRISTMAS_COPY.zoneNav.vertical!.down);
    expect(CHRISTMAS_E2E_NAV_MIN_TARGET_PX).toBe(MIN_TOUCH_TARGET_PX);
    for (const band of [1, 3, 12, 80]) expect(seededCreationId(band)).toMatch(MY_CREATION_ID_PATTERN);
  });
});
