"use client";

import { useEffect, useState } from "react";
import { newYearShowReplayConfig } from "@/config/events/newYear.config";
import { countdownState, type CountdownTimings } from "@/core/events/countdown";
import { showReplayOffset } from "@/core/events/showReplay";
import { startSecondTicker } from "./useCountdownNow";

export interface ShowReplay {
  /** The replay's "now", on the scale of the real target; null = no replay. */
  readonly nowMs: number | null;
  /** Replay "now" − device clock; null = no replay. */
  readonly offsetMs: number | null;
  readonly start: () => void;
  readonly stop: () => void;
}

export interface UseShowReplayOptions {
  readonly targetAtMs: number;
  /** showReplayTimings: the replay ends by itself when its greeting is over. */
  readonly timings: CountdownTimings;
  /** isShowReplayAllowed: a running replay stops at once when this turns false, and does not come back. */
  readonly allowed: boolean;
  /** Device clock; default Date.now (the scene's effect clock). */
  readonly now?: () => number;
}

/** MFW-177: the local clock of a replay. It ticks only while a replay runs and never touches the real countdown or the server clock. */
export function useShowReplay({ targetAtMs, timings, allowed, now }: UseShowReplayOptions): ShowReplay {
  const [run, setRun] = useState<{ readonly offsetMs: number; readonly nowMs: number } | null>(null);
  if (run !== null && !allowed) setRun(null);
  const current = allowed ? run : null;
  const offsetMs = current?.offsetMs ?? null;

  useEffect(() => {
    if (offsetMs === null) return;
    return startSecondTicker(
      () => (now ?? Date.now)() + offsetMs,
      (nowMs) => setRun(countdownState(nowMs, targetAtMs, timings).phase === "after" ? null : { offsetMs, nowMs }),
    );
    // As in useCountdownNow: a new `now` or timings object does not restart the ticker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offsetMs, targetAtMs]);

  const start = () => {
    if (!allowed) return;
    const offset = showReplayOffset((now ?? Date.now)(), targetAtMs, newYearShowReplayConfig);
    setRun({ offsetMs: offset, nowMs: targetAtMs - newYearShowReplayConfig.leadMs });
  };
  const stop = () => setRun(null);
  return { nowMs: current?.nowMs ?? null, offsetMs, start, stop };
}
