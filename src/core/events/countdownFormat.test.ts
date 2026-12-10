import { describe, expect, it } from "vitest";
import { newYearCountdownConfig } from "@/config/events/newYear.config";
import { NEW_YEAR_COPY } from "@/config/events/newYear.copy";
import { countdownParts, countdownState } from "./countdown";
import {
  countdownAnnouncement,
  countdownChipLines,
  countdownHudView,
  fillCountdownTemplate,
  formatCountdownClock,
  msUntilNextSecond,
} from "./countdownFormat";

const TARGET = Date.parse(newYearCountdownConfig.countdownTargetAt);
const COPY = NEW_YEAR_COPY.countdown!;

describe("countdown HUD formatting (MFW-147)", () => {
  it("CF1 msUntilNextSecond lands on the next whole second (1..1000)", () => {
    expect(msUntilNextSecond(TARGET)).toBe(1000);
    expect(msUntilNextSecond(TARGET + 1)).toBe(999);
    expect(msUntilNextSecond(TARGET - 1)).toBe(1);
    expect(msUntilNextSecond(TARGET + 999)).toBe(1);
  });

  it("CF2 the clock is hh:mm:ss, zero-padded", () => {
    expect(formatCountdownClock(countdownParts(3_723_000))).toBe("01:02:03");
    expect(formatCountdownClock(countdownParts(0))).toBe("00:00:00");
  });

  it("CF3 templates fill known keys and leave unknown ones", () => {
    expect(fillCountdownTemplate("อีก {days} วัน {x}", { days: 3 })).toBe("อีก 3 วัน {x}");
  });

  it("CF4 the chip splits around {time}: lead with days, the clock, the tail", () => {
    const parts = countdownParts((2 * 86_400 + 3 * 3600 + 4 * 60 + 5) * 1000);
    expect(countdownChipLines(COPY.chip, parts)).toEqual({ lead: "อีก 2 วัน", time: "03:04:05", tail: "สู่ปี 2027" });
  });

  it("CF5 each phase has one view: chip, numerals, banner (show and greeting), nothing after", () => {
    expect(countdownHudView("before")).toBe("chip");
    expect(countdownHudView("final_minute")).toBe("numerals");
    expect(countdownHudView("show")).toBe("banner");
    expect(countdownHudView("greeting")).toBe("banner");
    expect(countdownHudView("after")).toBeNull();
  });

  it("CF6 the screen-reader text changes only on a minute boundary", () => {
    const at = (msBefore: number) =>
      countdownAnnouncement(COPY, countdownState(TARGET - msBefore, TARGET, newYearCountdownConfig), newYearCountdownConfig.finalMinuteMs);
    // 1 h 0 m 1 s .. 1 h 1 m 0 s left all read "01:01".
    expect(at(3_601_000)).toBe("อีก 0 วัน 01:01 สู่ปี 2027");
    expect(at(3_660_000)).toBe("อีก 0 วัน 01:01 สู่ปี 2027");
    expect(at(3_600_000)).toBe("อีก 0 วัน 01:00 สู่ปี 2027");
    expect(at(2 * 86_400_000 + 61_000)).toBe("อีก 2 วัน 00:02 สู่ปี 2027");
    // The whole final minute reads once.
    expect(at(60_000)).toBe("อีก 60 วินาทีสู่ปี 2027");
    expect(at(1_000)).toBe("อีก 60 วินาทีสู่ปี 2027");
    expect(at(0)).toBe("สวัสดีปีใหม่ 2027");
    expect(at(-newYearCountdownConfig.greetingEndMs)).toBeNull();
  });
});
