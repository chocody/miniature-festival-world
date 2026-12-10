import { describe, expect, it } from "vitest";
import { newYearConfig, newYearCountdownConfig as c } from "./newYear.config";

describe("newYearCountdownConfig", () => {
  it("NC1 target is Thai midnight", () => {
    expect(Date.parse(c.countdownTargetAt)).toBe(1_798_736_400_000);
    expect(c.countdownTargetAt.endsWith("+07:00")).toBe(true);
  });
  it("NC2 phase lengths are ordered integers", () => {
    expect(c.finalMinuteMs).toBeGreaterThan(0);
    expect(c.showMs).toBeGreaterThan(0);
    expect(c.showMs).toBeLessThan(c.greetingEndMs);
    for (const v of [c.finalMinuteMs, c.showMs, c.greetingEndMs]) expect(Number.isInteger(v)).toBe(true);
  });
  it("NC3 target lies inside the event window", () => {
    const w = newYearConfig.dateWindows[0];
    const t = Date.parse(c.countdownTargetAt);
    expect(t).toBeGreaterThanOrEqual(Date.parse(w.startsAt));
    expect(t).toBeLessThan(Date.parse(w.endsAt));
  });
});
