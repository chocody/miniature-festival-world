// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_SNOWFALL_NAME } from "../../src/config/events/christmas.snow.config";
import { CHRISTMAS_E2E_SNOWFALL_NAME } from "../e2e/fixtures/christmasSnowFixtures";

describe("christmas snow e2e fixtures (MFW-123)", () => {
  it("SE1 the literal equals its app value", () => {
    expect(CHRISTMAS_E2E_SNOWFALL_NAME).toBe(CHRISTMAS_SNOWFALL_NAME);
  });
});
