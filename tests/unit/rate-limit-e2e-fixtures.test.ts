// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHRISTMAS_COPY } from "@/config/events/christmas.copy";
import { INSPECT_POPUP_COPY } from "@/config/inspect.config";
import { RITUAL_COPY } from "@/config/ritual.config";
import * as F from "../e2e/fixtures/rateLimitFixtures";

describe("rate-limit e2e fixtures (MFW-121)", () => {
  it("FX1 every literal equals its source", () => {
    expect(F.E2E_LOY_RATE_LIMITED_RELEASE).toBe(RITUAL_COPY.errors.rate_limited);
    expect(F.E2E_CHRISTMAS_RATE_LIMITED_RELEASE).toBe(CHRISTMAS_COPY.ritual.errors.rate_limited);
    expect(F.E2E_RATE_LIMITED_REPORT).toBe(INSPECT_POPUP_COPY.reportRateLimited);
    expect(F.E2E_REPORT_RETRY).toBe(INSPECT_POPUP_COPY.reportRetry);
    expect(F.E2E_CHRISTMAS_HANG_BUTTON).toBe(CHRISTMAS_COPY.ritual.releaseButton);
    expect(F.E2E_CHRISTMAS_WISH_TEXT_LABEL).toBe(CHRISTMAS_COPY.wish.textLabel);
    expect(F.E2E_CHRISTMAS_NEXT).toBe(CHRISTMAS_COPY.customizer.done);
    expect(F.E2E_CHRISTMAS_NEXT).toBe(CHRISTMAS_COPY.wish.submit);
  });
});
