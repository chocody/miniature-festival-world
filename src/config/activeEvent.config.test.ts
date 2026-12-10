import { describe, expect, it } from "vitest";
import { ACTIVE_EVENT_OVERRIDE } from "./activeEvent.config";
import { isEventEnabled } from "./featureFlags.config";

describe("active event override", () => {
  it("no code override since MFW-159: the date and nearby rule pick the default", () => {
    expect(ACTIVE_EVENT_OVERRIDE).toBeNull();
  });

  it("the override is null or a built (flag-enabled) event", () => {
    expect(ACTIVE_EVENT_OVERRIDE === null || isEventEnabled(ACTIVE_EVENT_OVERRIDE)).toBe(true);
  });
});
