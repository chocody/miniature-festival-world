import type { FestivalEventConfig } from "./types";
import type { CountdownConfig } from "@/core/events/countdown";
import type { ShowReplayConfig } from "@/core/events/showReplay";

export const newYearConfig = {
  id: "new_year",
  name: "New Year",
  nameTh: "ปีใหม่ 2027",
  /** Date windows (Asia/Bangkok, end exclusive; MFW-53) — owner decision 2026-11-27, open question 77 (docs/spec/01-roadmap.md §1.1.3); supersedes the §1 table's 31 Dec – 1 Jan. */
  dateWindows: [
    { startsAt: "2026-12-28T00:00:00+07:00", endsAt: "2027-01-06T00:00:00+07:00" },
  ],
} as const satisfies FestivalEventConfig;

/**
 * Countdown target and phase lengths (MFW-146). The target is the owner decision of open question 79;
 * `finalMinuteMs` / `greetingEndMs` are the DRAFT default of open question 90 and `showMs` the DRAFT default of
 * open question 91 (owner to review, plan L17 §B.2). A separate export: `newYearConfig` satisfies
 * `FestivalEventConfig`, which rejects extra keys.
 */
export const newYearCountdownConfig = {
  countdownTargetAt: "2027-01-01T00:00:00+07:00",
  finalMinuteMs: 60_000,
  showMs: 60_000,
  greetingEndMs: 600_000,
} as const satisfies CountdownConfig;

/** MFW-177 (story 17.37): the midnight show again: ten seconds of digits, the whole show, then a short greeting (DRAFT, owner to review). */
export const newYearShowReplayConfig = {
  leadMs: 10_000,
  greetingTailMs: 8_000,
} as const satisfies ShowReplayConfig;
