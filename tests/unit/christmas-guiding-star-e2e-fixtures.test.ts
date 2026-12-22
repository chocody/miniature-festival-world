// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_GUIDING_STAR_NAME, CHRISTMAS_GUIDING_STAR_PATH } from "../../src/config/events/christmas.guidingStar.config";
import { CHRISTMAS_E2E_GUIDING_STAR_FRAME_MS, CHRISTMAS_E2E_GUIDING_STAR_NAME } from "../e2e/fixtures/christmasGuidingStarFixtures";

describe("christmas guiding star e2e fixtures (MFW-170)", () => {
  it("SE1 the literals equal their app values", () => {
    expect(CHRISTMAS_E2E_GUIDING_STAR_NAME).toBe(CHRISTMAS_GUIDING_STAR_NAME);
    expect(CHRISTMAS_E2E_GUIDING_STAR_FRAME_MS).toBe(CHRISTMAS_GUIDING_STAR_PATH.frameCapMs);
  });
});
