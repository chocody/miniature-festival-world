// @vitest-environment node
import { describe, expect, it } from "vitest";
import { newYearConfig, newYearCountdownConfig, newYearShowReplayConfig } from "@/config/events/newYear.config";
import { countdownState, type CountdownPhase } from "./countdown";
import { isShowReplayAllowed, showReplayOffset, showReplayTimings } from "./showReplay";

const T = Date.parse(newYearCountdownConfig.countdownTargetAt);
const CLOSES = Date.parse(newYearConfig.dateWindows[0].endsAt);

describe("show replay (MFW-177)", () => {
  it("SR1 plays the last ten seconds, the whole real show and a short greeting, whatever the device clock says", () => {
    const timings = showReplayTimings(newYearCountdownConfig, newYearShowReplayConfig);
    expect(timings.showMs).toBe(newYearCountdownConfig.showMs);
    for (const deviceNow of [T + 700_000, T + 3 * 86_400_000 + 123, 5_000]) {
      const offset = showReplayOffset(deviceNow, T, newYearShowReplayConfig);
      const at = (ms: number) => countdownState(deviceNow + ms + offset, T, timings);
      expect(at(0)).toMatchObject({ phase: "final_minute", parts: { totalSeconds: 10 } });
      expect(at(9_999).phase).toBe("final_minute");
      expect(at(10_000).phase).toBe("show");
      expect(at(10_000 + timings.showMs - 1).phase).toBe("show");
      expect(at(10_000 + timings.showMs).phase).toBe("greeting");
      expect(at(10_000 + timings.showMs + newYearShowReplayConfig.greetingTailMs).phase).toBe("after");
    }
  });

  it("SR2 allowed only after the real greeting, before the event closes, while exploring", () => {
    for (const phase of ["before", "final_minute", "show", "greeting"] satisfies CountdownPhase[]) {
      expect(isShowReplayAllowed(phase, T, CLOSES, true), phase).toBe(false);
    }
    expect(isShowReplayAllowed("after", CLOSES - 1, CLOSES, true)).toBe(true);
    expect(isShowReplayAllowed("after", CLOSES, CLOSES, true)).toBe(false);
    expect(isShowReplayAllowed("after", CLOSES - 1, CLOSES, false)).toBe(false);
  });
});
