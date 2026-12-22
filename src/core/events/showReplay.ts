import type { CountdownPhase, CountdownTimings } from "./countdown";

/*
 * MFW-177 (backlog 17.37): the midnight show again, on this device only. A replay is the same countdown read from a local clock (the
 * device clock plus an offset) that starts shortly before midnight. Pure: no Date, no timers; the real countdown is never changed.
 */

export interface ShowReplayConfig {
  /** The replay starts this long before its midnight. */
  readonly leadMs: number;
  /** The greeting and the lit sign stay this long after the firework show. */
  readonly greetingTailMs: number;
}

/** The replay's phases: its lead, the real show's full length, a short greeting. */
export function showReplayTimings(real: CountdownTimings, replay: ShowReplayConfig): CountdownTimings {
  return { finalMinuteMs: replay.leadMs, showMs: real.showMs, greetingEndMs: real.showMs + replay.greetingTailMs };
}

/** What to add to the device clock so that the replay starts now, `leadMs` before the target. */
export function showReplayOffset(deviceNowMs: number, targetAtMs: number, replay: ShowReplayConfig): number {
  return targetAtMs - replay.leadMs - deviceNowMs;
}

/** A replay may start and run: the real greeting is over, the event is still open and the visitor is exploring the world. */
export function isShowReplayAllowed(realPhase: CountdownPhase, serverNowMs: number, eventClosesAtMs: number, exploring: boolean): boolean {
  return realPhase === "after" && serverNowMs < eventClosesAtMs && exploring;
}
